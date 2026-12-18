import AVFoundation
import Speech

typealias VoiceCallback = @convention(c) (UInt32, UnsafePointer<CChar>, UnsafePointer<CChar>) -> Void

@_cdecl("kitchen_voice_available")
func kitchenVoiceAvailable() -> Bool {
    if #available(macOS 26, *) { return true }
    return false
}

// TCC may deactivate the game. Request access before creating a session:
// closing the listener on blur must never cancel the system prompt.
@_cdecl("kitchen_request_microphone")
func kitchenRequestMicrophone(_ reply: @escaping @convention(c) (Bool) -> Void) {
    DispatchQueue.main.async {
        switch AVCaptureDevice.authorizationStatus(for: .audio) {
        case .authorized: reply(true)
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .audio) { granted in reply(granted) }
        default: reply(false)
        }
    }
}

@_cdecl("kitchen_voice")
func kitchenVoice(_ id: UInt32, _ callback: VoiceCallback?) {
    DispatchQueue.main.async {
        guard #available(macOS 26, *) else {
            callback?(id, "error", "语音需要 macOS 26 或更高版本")
            return
        }
        VoiceSession.current?.stop()
        guard let callback else { return }
        let session = VoiceSession { kind, text in callback(id, kind, text) }
        VoiceSession.current = session
        session.start()
    }
}

@available(macOS 26, *)
@MainActor
final class VoiceSession {
    static var current: VoiceSession?
    private let send: (String, String) -> Void
    private var task: Task<Void, Never>?
    private var engine: AVAudioEngine?
    private var worker: Process?
    private var writer: Task<Void, Never>?
    private var analyzer: SpeechAnalyzer?
    private var input: AsyncStream<AnalyzerInput>.Continuation?

    init(send: @escaping (String, String) -> Void) {
        self.send = send
    }

    func stop() {
        task?.cancel()
        engine?.stop()
        engine?.inputNode.removeTap(onBus: 0)
        engine = nil
        stopWorker()
        input?.finish()
        if let analyzer { Task { await analyzer.cancelAndFinishNow() } }
        Self.current = nil
    }

    private func fail(_ message: String) {
        guard Self.current === self else { return }
        send("error", message)
        stop()
    }

    func start() {
        task = Task {
            do {
                try Task.checkCancellation()
                guard AVCaptureDevice.authorizationStatus(for: .audio) == .authorized else {
                    return fail("请在系统设置 → 隐私与安全性 → 麦克风中允许餐厅使用")
                }
                let folder = try FileManager.default.url(for: .applicationSupportDirectory,
                    in: .userDomainMask, appropriateFor: nil, create: false)
                    .appendingPathComponent("com.cabbage74.yierbuburestaurant/voice/mandarin")
                if FileManager.default.isExecutableFile(atPath: folder.appendingPathComponent("recognize").path) {
                    do {
                        try await localRecognition(folder)
                        if engine != nil { return fail("语音已中断，请重新开启") }
                    } catch {
                        if engine != nil { throw error }
                    }
                    stopWorker()
                }
                try Task.checkCancellation()
                let locales = await DictationTranscriber.installedLocales
                guard let locale = locales.first(where: { $0.identifier == "zh_CN" || $0.identifier == "zh-CN" }) else {
                    return fail("请安装本地语音包，或在系统设置 → 键盘 → 听写中添加普通话")
                }
                try await recognize(locale)
                fail("听写已结束，请重新开启语音")
            } catch {
                fail("语音中断，请检查麦克风后重新开启")
            }
        }
    }

    private func stopWorker() {
        writer?.cancel()
        writer = nil
        if let worker, worker.isRunning { worker.terminate() }
        worker = nil
    }

    // Keep inference and pipe I/O off the real-time tap and the game window.
    // A session owns one child. Closing the game or the input pipe ends it.
    private func localRecognition(_ folder: URL) async throws {
        let child = Process()
        child.executableURL = folder.appendingPathComponent("recognize")
        child.currentDirectoryURL = folder
        let pcm = Pipe(), output = Pipe()
        child.standardInput = pcm
        child.standardOutput = output
        child.standardError = FileHandle.nullDevice
        try child.run()
        worker = child
        let (chunks, sink) = AsyncStream<Data>.makeStream(bufferingPolicy: .bufferingNewest(24))
        defer { sink.finish() }
        writer = Task.detached {
            let file = pcm.fileHandleForWriting
            defer { try? file.close() }
            for await data in chunks {
                do { try file.write(contentsOf: data) }
                catch { break }
            }
        }
        for try await line in output.fileHandleForReading.bytes.lines {
            try Task.checkCancellation()
            if line == "ready" {
                let engine = AVAudioEngine()
                let node = engine.inputNode
                let source = node.outputFormat(forBus: 0)
                guard source.channelCount > 0, source.sampleRate > 0,
                      let convert = mandarinTap(source, sink) else {
                    return fail("未找到可用的麦克风")
                }
                node.installTap(onBus: 0, bufferSize: 1024, format: source, block: convert)
                self.engine = engine
                try engine.start()
                send("ready", "Paraformer")
            } else if line.hasPrefix("P ") {
                send("partial", String(line.dropFirst(2)))
            } else if line.hasPrefix("N ") {
                send("phonetics", String(line.dropFirst(2)))
            } else if line.hasPrefix("D ") {
                send("draft", String(line.dropFirst(2)))
            } else if line.hasPrefix("F ") {
                send("utterance", String(line.dropFirst(2)))
            } else if line == "empty" {
                send("empty", "")
            } else if line == "long" {
                send("retry", "这句话有点长，请分开说")
            }
        }
    }

    private func recognize(_ locale: Locale) async throws {
        var preset = DictationTranscriber.Preset.longDictation
        preset.reportingOptions.formUnion([.frequentFinalization, .volatileResults, .alternativeTranscriptions])
        let transcriber = DictationTranscriber(locale: locale, preset: preset)
        let analyzer = SpeechAnalyzer(modules: [transcriber])
        self.analyzer = analyzer
        let context = AnalysisContext()
        let calls = ["一二", "布布"].flatMap { name in
            ["切菜", "煮汤", "送汤", "不准动", "先别动", "站住", "继续", "你去干活"].map { name + $0 }
        }
        context.contextualStrings[.general] = ["一二", "布布", "番茄汤", "蘑菇汤", "南瓜汤", "双鲜汤"] + calls
        try await analyzer.setContext(context)
        guard let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [transcriber]) else {
            return fail("本机中文听写暂不可用")
        }
        try await analyzer.prepareToAnalyze(in: format)
        try Task.checkCancellation()
        let (stream, continuation) = AsyncStream<AnalyzerInput>.makeStream(bufferingPolicy: .bufferingNewest(24))
        input = continuation
        try await analyzer.start(inputSequence: stream)
        try Task.checkCancellation()
        let engine = AVAudioEngine()
        let node = engine.inputNode
        let source = node.outputFormat(forBus: 0)
        guard source.channelCount > 0, source.sampleRate > 0,
              let convert = audioTap(source, format, continuation, analyzer) else {
            return fail("未找到可用的麦克风")
        }
        node.installTap(onBus: 0, bufferSize: 1024, format: source, block: convert)
        self.engine = engine
        try engine.start()
        send("ready", "")
        for try await result in transcriber.results {
            try Task.checkCancellation()
            if result.isFinal {
                let choices = result.alternatives.prefix(4).map { String($0.characters) }
                let data = try JSONEncoder().encode(choices)
                send("segment", String(decoding: data, as: UTF8.self))
            } else {
                send("partial", String(result.text.characters))
            }
        }
    }
}

// Track speech in short windows. Adapt the threshold to steady room noise.
// Keep the pause after a short name inside the same utterance if possible.
private struct Endpoint {
    var floor: Float = 0.001
    var age = 0.0
    var quiet = 0.0

    mutating func ended(_ buffer: AVAudioPCMBuffer) -> Bool {
        guard let samples = buffer.floatChannelData?[0] else { return false }
        let frames = Int(buffer.frameLength)
        let rate = buffer.format.sampleRate
        let window = max(1, Int(rate / 100))
        for start in stride(from: 0, to: frames, by: window) {
            let end = min(frames, start + window)
            let seconds = Double(end - start) / rate
            var power: Float = 0
            for i in start..<end { power += samples[i] * samples[i] }
            let level = sqrt(power / Float(end - start))
            floor += (level - floor) * (level < floor ? 0.1 : 0.002)
            if level > max(0.002, floor * 2.8) {
                age += seconds
                quiet = 0
            } else if age > 0 {
                age += seconds
                quiet += seconds
            }
        }
        guard (age >= 0.85 && quiet >= 0.25) || quiet >= 0.46 else { return false }
        age = 0
        quiet = 0
        return true
    }
}

// The tap runs on an audio thread. Yield a fresh, owned buffer for each chunk.
@available(macOS 26, *)
func audioTap(_ source: AVAudioFormat, _ format: AVAudioFormat,
              _ input: AsyncStream<AnalyzerInput>.Continuation,
              _ analyzer: SpeechAnalyzer) -> AVAudioNodeTapBlock? {
    guard let converter = AVAudioConverter(from: source, to: format) else { return nil }
    converter.primeMethod = .none
    var endpoint = Endpoint()
    return { buffer, _ in
        let count = ceil(Double(buffer.frameLength) * format.sampleRate / source.sampleRate)
        guard let output = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(count)) else { return }
        var supplied = false
        let status = converter.convert(to: output, error: nil) { _, flag in
            flag.pointee = supplied ? .noDataNow : .haveData
            if supplied { return nil }
            supplied = true
            return buffer
        }
        if status == .error { input.finish() }
        else if output.frameLength > 0 {
            input.yield(AnalyzerInput(buffer: output))
            if endpoint.ended(buffer) {
                Task { try? await analyzer.finalize(through: nil) }
            }
        }
    }
}

// The engine may provide stereo and a device-specific sample rate. Only
// copy the resampled mono PCM into the bounded stream. Never retain the tap.
func mandarinTap(_ source: AVAudioFormat, _ sink: AsyncStream<Data>.Continuation) -> AVAudioNodeTapBlock? {
    guard let format = AVAudioFormat(standardFormatWithSampleRate: 16000, channels: 1),
          let converter = AVAudioConverter(from: source, to: format) else { return nil }
    converter.primeMethod = .none
    return { buffer, _ in
        let count = ceil(Double(buffer.frameLength) * format.sampleRate / source.sampleRate)
        guard let output = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(count)) else { return }
        var supplied = false
        let status = converter.convert(to: output, error: nil) { _, flag in
            flag.pointee = supplied ? .noDataNow : .haveData
            if supplied { return nil }
            supplied = true
            return buffer
        }
        if status == .error { sink.finish() }
        else if output.frameLength > 0, let data = output.floatChannelData?[0] {
            sink.yield(Data(bytes: data, count: Int(output.frameLength) * MemoryLayout<Float>.size))
        }
    }
}

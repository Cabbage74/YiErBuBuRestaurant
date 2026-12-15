import AVFoundation
import Speech

typealias VoiceCallback = @convention(c) (UInt32, UnsafePointer<CChar>, UnsafePointer<CChar>) -> Void

@_cdecl("kitchen_voice_available")
func kitchenVoiceAvailable() -> Bool {
    if #available(macOS 26, *) { return true }
    return false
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
                let locales = await DictationTranscriber.installedLocales
                guard let locale = locales.first(where: { $0.identifier == "zh_CN" || $0.identifier == "zh-CN" }) else {
                    return fail("请先在系统设置 → 键盘 → 听写中添加普通话")
                }
                try Task.checkCancellation()
                let granted = await AVCaptureDevice.requestAccess(for: .audio)
                try Task.checkCancellation()
                guard granted else {
                    return fail("请在系统设置 → 隐私与安全性 → 麦克风中允许餐厅使用")
                }
                try await recognize(locale)
                fail("听写已结束，请重新开启语音")
            } catch {
                fail("语音中断，请检查麦克风后重新开启")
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
        context.contextualStrings[.general] = ["一二", "布布", "番茄汤", "蘑菇汤", "一二切菜", "布布切菜", "一二煮汤", "布布煮汤", "一二送汤", "布布送汤"]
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

import AVFoundation
import Accelerate
import AppKit
#if KITCHEN_DICTATION
import Speech
#endif

typealias VoiceCallback = @convention(c) (UInt32, UnsafePointer<CChar>, UnsafePointer<CChar>) -> Void

@_cdecl("kitchen_voice_available")
func kitchenVoiceAvailable(_ local: Bool) -> Bool {
    #if KITCHEN_DICTATION
    if #available(macOS 26, *) { return true }
    #endif
    if #available(macOS 14, *) { return local }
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

// LaunchServices starts the signed game itself for this opt-in step.
// Do not create an audio engine or start the recognizer here.
@_cdecl("kitchen_ask_once")
@MainActor
func kitchenAskOnce() {
    let application = NSApplication.shared
    application.setActivationPolicy(.accessory)
    application.activate(ignoringOtherApps: true)
    kitchenRequestMicrophone { allowed in
        DispatchQueue.main.async {
            print(allowed ? "authorized" : "denied")
            fflush(stdout)
            NSApplication.shared.terminate(nil)
        }
    }
    application.run()
}

@_cdecl("kitchen_voice")
func kitchenVoice(_ id: UInt32, _ callback: VoiceCallback?) {
    DispatchQueue.main.async {
        guard #available(macOS 14, *) else {
            callback?(id, "error", "语音需要 macOS 14 或更高版本")
            return
        }
        VoiceSession.current?.stop()
        guard let callback else { return }
        let session = VoiceSession { kind, text in callback(id, kind, text) }
        VoiceSession.current = session
        session.start()
    }
}

// Rust owns the IPC buffer until this call returns. Only game output comes
// in through this bridge. Microphone samples never go to the web view.
@_cdecl("kitchen_playback")
func kitchenPlayback(_ token: UInt32, _ bytes: UnsafeRawPointer, _ size: Int) {
    guard #available(macOS 14, *) else { return }
    var mix = [Float](repeating: 0, count: size / MemoryLayout<Float>.size)
    mix.withUnsafeMutableBytes { $0.copyMemory(from: UnsafeRawBufferPointer(start: bytes, count: size)) }
    DispatchQueue.main.async { [mix] in VoiceSession.current?.receive(token, mix) }
}

@available(macOS 14, *)
@MainActor
final class VoiceSession {
    static var current: VoiceSession?
    private let send: (String, String) -> Void
    private var task: Task<Void, Never>?
    private var engine: AVAudioEngine?
    private var watchdog: Task<Void, Never>?
    private var lastInput = ContinuousClock.now
    private var lastSignal = ContinuousClock.now
    private var hearing = false
    private var silent = false
    private var retried = false
    private static var token: UInt32 = 0
    private var reference: CheckedContinuation<[Float], Never>?
    private var worker: Process?
    private var writer: Task<Void, Never>?
    private var cancelDictation: (() -> Void)?
    private var input: AsyncStream<Data>.Continuation?

    init(send: @escaping (String, String) -> Void) {
        self.send = send
    }

    func stop() {
        watchdog?.cancel()
        task?.cancel()
        receive(Self.token, [])
        engine?.stop()
        engine?.inputNode.removeTap(onBus: 0)
        engine = nil
        stopWorker()
        input?.finish()
        cancelDictation?()
        cancelDictation = nil
        Self.current = nil
    }

    func receive(_ token: UInt32, _ samples: [Float]) {
        guard token == Self.token, let reference else { return }
        self.reference = nil
        reference.resume(returning: samples)
    }

    private func playback() async -> [Float] {
        guard Self.current === self else { return [] }
        Self.token &+= 1
        let token = Self.token
        return await withCheckedContinuation { continuation in
            reference = continuation
            send("reference", String(token))
            // A busy WebView must not stall recognition or replay stale audio.
            DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(28)) { [weak self] in
                self?.receive(token, [])
            }
        }
    }

    private func fail(_ message: String) {
        guard Self.current === self else { return }
        send("error", message)
        stop()
    }

    func start() {
        watchdog = Task { [weak self] in
            while !Task.isCancelled {
                do { try await Task.sleep(for: .milliseconds(500)) } catch { return }
                guard let self, Self.current === self else { return }
                let elapsed = lastInput.duration(to: .now)
                if engine == nil {
                    if elapsed > .seconds(15) { return fail("本机识别启动超时，请按 F 重试") }
                } else if elapsed > .seconds(2) {
                    // A route switch can stop callbacks without reporting an error.
                    // Restart once, with fresh decoder state and the same permission.
                    if retried { return fail("麦克风没有送来音频，请检查「系统设置 → 声音 → 输入」后按 F 重试") }
                    send("recovering", "")
                    stop()
                    let next = VoiceSession(send: send)
                    next.retried = true
                    Self.current = next
                    next.start()
                    return
                }
            }
        }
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
                #if KITCHEN_DICTATION
                if #available(macOS 26, *) {
                    try await recognize()
                    return
                }
                #endif
                fail("本地普通话识别不可用，请重新安装识别包")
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

    // Keep capture separate from the WebView's playback. Voice Processing IO
    // can attenuate other audio and changes the device's input channel layout.
    private func capture(_ makeTap: (AVAudioFormat) -> AVAudioNodeTapBlock?) throws {
        let engine = AVAudioEngine()
        let node = engine.inputNode
        let source = node.outputFormat(forBus: 0)
        guard source.channelCount > 0, source.sampleRate > 0,
              let tap = makeTap(source) else {
            return fail("未找到可用的麦克风，请检查「系统设置 → 声音 → 输入」")
        }
        node.installTap(onBus: 0, bufferSize: 1024, format: source, block: tap)
        self.engine = engine
        try engine.start()
        lastInput = .now
        lastSignal = lastInput
    }

    // Only acknowledge PCM accepted by the recognizer. A muted input can
    // continue sending zero buffers. Keep listening for its return.
    private func meter(_ level: Float?, _ name: String) {
        guard Self.current === self else { return }
        lastInput = .now
        guard let peak = level else {
            if !silent && lastSignal.duration(to: lastInput) >= .seconds(3) {
                silent = true
                hearing = false
                send("silent", "")
            } else if hearing {
                send("level", "0")
            }
            return
        }
        lastSignal = lastInput
        if !hearing {
            silent = false
            hearing = true
            send("ready", name)
        }
        let bars = [Float(0.0004), 0.002, 0.01, 0.05].prefix { peak >= $0 }.count
        send("level", String(bars))
    }

    // Both recognizers receive the same echo-reduced 16 kHz mono audio.
    // Coalesce small hardware buffers off the audio thread before asking
    // the WebView for a reference. Never write to a pipe from a tap.
    private func listen(_ name: String, consume: @escaping (Data) throws -> Void,
                        close: @escaping () -> Void) throws {
        let (chunks, sink) = AsyncStream<Data>.makeStream(bufferingPolicy: .bufferingNewest(24))
        input = sink
        writer = Task.detached { [weak self] in
            var signal = MicrophoneSignal()
            defer { close() }
            var data = Data()
            for await chunk in chunks {
                if Task.isCancelled { break }
                data.append(chunk)
                guard data.count >= 1024 * MemoryLayout<Float>.size else { continue }
                let mix = await self?.playback() ?? []
                if Task.isCancelled { break }
                let peak = signal.prepare(&data, playback: mix)
                do { try consume(data) }
                catch { break }
                data.removeAll(keepingCapacity: true)
                await self?.meter(peak, name)
            }
        }
        try capture { mandarinTap($0, sink) }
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
        for try await line in output.fileHandleForReading.bytes.lines {
            try Task.checkCancellation()
            if line == "ready" {
                let file = pcm.fileHandleForWriting
                try listen("Paraformer", consume: { try file.write(contentsOf: $0) },
                           close: { try? file.close() })
            } else if line == "begin" {
                send("onset", "")
            } else if line.hasPrefix("P ") {
                send("partial", String(line.dropFirst(2)))
            } else if line.hasPrefix("N ") {
                send("phonetics", String(line.dropFirst(2)))
            } else if line.hasPrefix("D ") {
                send("draft", String(line.dropFirst(2)))
            } else if line.hasPrefix("F ") {
                let words = String(line.dropFirst(2))
                if words.count <= 3, words.unicodeScalars.allSatisfy({ (0x3400...0x9fff).contains($0.value) }) {
                    // ICU's first call can initialize dictionaries. Keep it
                    // off the main actor and out of the real-time audio tap.
                    let reading = await Task.detached {
                        words.applyingTransform(.mandarinToLatin, reverse: false)
                    }.value
                    try Task.checkCancellation()
                    if let reading { send("spelling", reading) }
                }
                send("utterance", words)
            } else if line == "empty" {
                send("empty", "")
            } else if line == "long" {
                send("retry", "这句话有点长，请分开说")
            }
        }
    }

    #if KITCHEN_DICTATION
    @available(macOS 26, *)
    private func recognize() async throws {
        let locales = await DictationTranscriber.installedLocales
        guard let locale = locales.first(where: { $0.identifier == "zh_CN" || $0.identifier == "zh-CN" }) else {
            return fail("请安装本地语音包，或在系统设置 → 键盘 → 听写中添加普通话")
        }
        try Task.checkCancellation()
        var preset = DictationTranscriber.Preset.longDictation
        preset.reportingOptions.formUnion([.frequentFinalization, .volatileResults, .alternativeTranscriptions])
        let transcriber = DictationTranscriber(locale: locale, preset: preset)
        let analyzer = SpeechAnalyzer(modules: [transcriber])
        cancelDictation = { Task { await analyzer.cancelAndFinishNow() } }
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
        try await analyzer.start(inputSequence: stream)
        try Task.checkCancellation()
        guard let feed = dictationInput(format, continuation, analyzer) else {
            return fail("系统听写无法读取麦克风音频")
        }
        try listen("", consume: feed, close: { continuation.finish() })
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
        fail("听写已结束，请重新开启语音")
    }
    #endif
}

// Work on the private 16 kHz mono copy, never the real-time audio thread.
// Quiet speech can otherwise fall below the VAD threshold, losing the name.
// A loud new block always limits its own boost. Let gain return gradually.
struct MicrophoneSignal {
    private var envelope: Float = 0
    private var speechFrames = 0
    private let spectrum = PlaybackSpectrum()

    mutating func prepare(_ data: inout Data, playback: [Float] = []) -> Float? {
        data.withUnsafeMutableBytes { bytes in
            var samples = bytes.bindMemory(to: Float.self)
            guard !samples.isEmpty else { return nil }
            envelope *= exp(-Float(samples.count) / 10600)
            speechFrames = max(0, speechFrames - samples.count)
            let inputEnergy = vDSP.sumOfSquares(samples)
            if inputEnergy == 0 { return nil }
            let reference = playback.count >= samples.count ? vDSP.rootMeanSquare(playback) : 0
            let original = reference > 0 ? Array(samples) : []
            let paths = removePlayback(samples, playback)
            let peak = vDSP.maximumMagnitude(samples)
            let residual = vDSP.sumOfSquares(samples)
            let ratio = sqrt(residual / inputEnergy)
            let loud = reference > 0.032
            // Strong independent speech over a correlated speaker signal
            // protects the next 400 ms of trailing syllables.
            if loud, paths > 0, ratio > 0.58, residual > Float(samples.count) * 0.00031 * 0.00031 {
                speechFrames = 6400
            }
            let matched = paths >= (loud ? 3 : 1) && residual < 0.35 * inputEnergy
            if (!loud || speechFrames == 0),
               spectrum.onlyPlayback(original, playback, reference: reference, energy: inputEnergy,
                                     loud: loud, matched: matched) {
                // Advance the VAD clock with silence. Dropping the buffer
                // would join two separate requests across a musical pause.
                vDSP.clear(&samples)
                return 0
            }
            envelope = max(peak, envelope)
            var gain = max(1, min(32, 0.16 / max(0.005, envelope)))
            // Do not amplify the residual of a loud multi-path echo
            // straight back to speech level.
            if loud, speechFrames == 0, paths >= 4 {
                gain *= min(1, max(0, (ratio - 0.41) / 0.12))
            }
            if gain != 1 {
                for i in samples.indices { samples[i] *= gain }
            }
            // An echo cancelled down to zero is still a healthy input.
            return peak
        }
    }
}

// A reflected mallet or bass note is quiet but can sound like a syllable
// after automatic gain. Only run this check after finding a delayed copy
// of the game in the mic. With headphones, unrelated audio passes through.
// Use spectra as evidence only: filtering individual frequencies out of a
// real word tends to lose consonants. All scratch storage is session-local.
private final class PlaybackSpectrum {
    private static let size = 512  // 32 ms of mono at 16 kHz
    private let transform = vDSP_DFT_zop_CreateSetup(nil, vDSP_Length(size), .FORWARD)
    private let window = vDSP.window(ofType: Float.self, usingSequence: .hanningDenormalized,
                                     count: size, isHalfWindow: false)
    private let zero = [Float](repeating: 0, count: size)
    private var input = [Float](repeating: 0, count: size)
    private var real = [Float](repeating: 0, count: size)
    private var imaginary = [Float](repeating: 0, count: size)
    private var peaks = [Float](repeating: 0, count: size / 2 + 1)
    private var matchedFrames = 0
    private var speechFrames = 0
    private var returnGain: Float = 0

    deinit {
        if let transform { vDSP_DFT_DestroySetup(transform) }
    }

    func onlyPlayback(_ mic: [Float], _ mix: [Float], reference: Float, energy: Float,
                      loud: Bool, matched: Bool) -> Bool {
        guard let transform, mic.count >= Self.size else {
            matchedFrames = 0
            return false
        }
        let n = mic.count
        matchedFrames = max(0, matchedFrames - n)
        speechFrames = max(0, speechFrames - n)
        returnGain *= exp(-Float(n) / 48000)
        if matched {
            matchedFrames = 14000
            returnGain = max(returnGain, sqrt(energy / Float(n)) / reference)
        }
        guard matchedFrames > 0 else { return false }

        // The tap and the WebView run on different clocks. For each bin
        // use the loudest occurrence in the recent 300 ms of game audio.
        let scale = min(2.5, max(0.42, 3.4 * returnGain))
        vDSP.clear(&peaks)
        var excess: Float = 0
        var frames: Float = 0
        for isMic in [false, true] {
            let signal = isMic ? mic : mix
            for start in stride(from: 0, through: signal.count - Self.size, by: Self.size / 2) {
                for j in window.indices { input[j] = window[j] * signal[start + j] }
                vDSP_DFT_Execute(transform, input, zero, &real, &imaginary)
                for j in peaks.indices {
                    let magnitude = sqrt(real[j] * real[j] + imaginary[j] * imaginary[j])
                    if isMic {
                        let left = max(0, magnitude - peaks[j])
                        excess += left * left
                    } else {
                        peaks[j] = max(peaks[j], magnitude * scale)
                    }
                }
                if isMic { frames += 1 }
            }
        }
        // Convert one-sided spectral power back to RMS, accounting for
        // the mean square of the Hann window. Protect soft trailing sounds.
        let power = 2 * excess / (frames * Float(Self.size * Self.size) * 0.375)
        let threshold: Float = loud ? 0.00075 : 0.000075
        if power > threshold * threshold { speechFrames = 2400 }
        return speechFrames == 0
    }
}

// A short local echo canceller. Find delayed copies of the game mix in
// each input block, then remove just their projection. Each new reflection
// is orthogonalized against the ones already removed. Independent speech
// survives even while a bear and the player are talking at the same time.
private func removePlayback(_ mic: UnsafeMutableBufferPointer<Float>, _ mix: [Float]) -> Int {
    let n = mic.count
    guard n >= 512, mix.count >= n, let input = mic.baseAddress else { return 0 }
    let length = mix.count - n + 1
    var power = [Float](repeating: 0, count: length)
    var sum = mix.prefix(n).reduce(0.0) { $0 + Double($1 * $1) }
    for i in power.indices {
        if i > 0 {
            let x = mix[i + n - 1], y = mix[i - 1]
            sum += Double(x * x) - Double(y * y)
        }
        power[i] = Float(sum)
    }
    var dot = [Float](repeating: 0, count: length)
    var basis = [[Float]]()
    let initial = vDSP.sumOfSquares(mic)
    for pass in 0..<10 {
        let energy = vDSP.sumOfSquares(mic)
        if energy < max(1e-7, 0.0001 * initial) { break }
        // Require a strong first match. Allow weaker reflections only once
        // playback is confirmed. Correlation is independent of system volume.
        let minimum: Float = pass == 0 ? 0.55 : 0.28
        var best = minimum * minimum * energy
        var lag: Int?
        vDSP_conv(mix, 1, input, 1, &dot, 1, vDSP_Length(length), vDSP_Length(n))
        for i in power.indices where power[i] > 0.00001 {
            let score = dot[i] * dot[i] / power[i]
            if score > best { lag = i; best = score }
        }
        guard let lag else { break }
        var echo = Array(mix[lag..<(lag + n)])
        for previous in basis {
            let weight = vDSP.dot(previous, echo)
            for j in echo.indices { echo[j] -= weight * previous[j] }
        }
        let norm = sqrt(vDSP.sumOfSquares(echo))
        if norm < 0.003 { break }
        for j in echo.indices { echo[j] /= norm }
        let scale = vDSP.dot(mic, echo)
        for j in mic.indices { mic[j] -= scale * echo[j] }
        basis.append(echo)
        vDSP_conv(mix, 1, echo, 1, &dot, 1, vDSP_Length(length), vDSP_Length(n))
        for i in power.indices { power[i] -= dot[i] * dot[i] }
    }
    return basis.count
}

#if KITCHEN_DICTATION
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

// The system transcriber may require another sample format. Keep the
// converter and endpoint on the serial consumer, just like the pipe writer.
@available(macOS 26, *)
private func dictationInput(_ format: AVAudioFormat,
                            _ input: AsyncStream<AnalyzerInput>.Continuation,
                            _ analyzer: SpeechAnalyzer) -> ((Data) throws -> Void)? {
    guard let source = AVAudioFormat(standardFormatWithSampleRate: 16000, channels: 1),
          let converter = AVAudioConverter(from: source, to: format) else { return nil }
    converter.primeMethod = .none
    var endpoint = Endpoint()
    return { data in
        let frames = AVAudioFrameCount(data.count / MemoryLayout<Float>.size)
        guard let buffer = AVAudioPCMBuffer(pcmFormat: source, frameCapacity: frames),
              let destination = buffer.floatChannelData?[0] else { throw CocoaError(.fileReadCorruptFile) }
        buffer.frameLength = frames
        data.copyBytes(to: UnsafeMutableRawBufferPointer(start: destination, count: data.count))
        guard let output = convert(buffer, using: converter) else { throw CocoaError(.fileReadCorruptFile) }
        if output.frameLength > 0 {
            input.yield(AnalyzerInput(buffer: output))
            if endpoint.ended(buffer) {
                Task { try? await analyzer.finalize(through: nil) }
            }
        }
    }
}

#endif

private func convert(_ buffer: AVAudioPCMBuffer, using converter: AVAudioConverter) -> AVAudioPCMBuffer? {
    let format = converter.outputFormat
    let count = ceil(Double(buffer.frameLength) * format.sampleRate / buffer.format.sampleRate)
    guard let output = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(count)) else { return nil }
    var supplied = false
    let status = converter.convert(to: output, error: nil) { _, flag in
        flag.pointee = supplied ? .noDataNow : .haveData
        if supplied { return nil }
        supplied = true
        return buffer
    }
    return status == .error ? nil : output
}

// The engine may provide stereo and a device-specific sample rate. Only
// copy the resampled mono PCM into the bounded stream. Never retain the tap.
func mandarinTap(_ source: AVAudioFormat, _ sink: AsyncStream<Data>.Continuation) -> AVAudioNodeTapBlock? {
    guard let format = AVAudioFormat(standardFormatWithSampleRate: 16000, channels: 1),
          let converter = AVAudioConverter(from: source, to: format) else { return nil }
    converter.primeMethod = .none
    return { buffer, _ in
        guard let output = convert(buffer, using: converter) else { return sink.finish() }
        if output.frameLength > 0, let data = output.floatChannelData?[0] {
            sink.yield(Data(bytes: data, count: Int(output.frameLength) * MemoryLayout<Float>.size))
        }
    }
}

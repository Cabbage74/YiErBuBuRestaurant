import AVFoundation
import Accelerate

// No engine, audio device or permission prompt. Exercise the game tap with
// generated buffers, then the same signal processor the recognizer receives.
@main
struct VoiceInputCheck {
    static func main() async {
        // The optional smoke test streams synthetic microphone + reference
        // blocks through the same processor as a live session.
        if CommandLine.arguments.dropFirst().first == "--mix" {
            let input = FileHandle.standardInput.readDataToEndOfFile()
            let size = MemoryLayout<Float>.size
            let strideBytes = (1600 + 4800) * size
            precondition(input.count.isMultiple(of: strideBytes))
            var signal = MicrophoneSignal()
            for start in stride(from: 0, to: input.count, by: strideBytes) {
                let split = start + 1600 * size
                var mic = input.subdata(in: start..<split)
                let reference = input[split..<(start + strideBytes)].withUnsafeBytes {
                    Array($0.bindMemory(to: Float.self))
                }
                _ = signal.prepare(&mic, playback: reference)
                FileHandle.standardOutput.write(mic)
            }
            return
        }
        for (rate, channels) in [(48000, 1), (44100, 2)] {
            let source = AVAudioFormat(standardFormatWithSampleRate: Double(rate),
                                       channels: AVAudioChannelCount(channels))!
            let (stream, sink) = AsyncStream<Data>.makeStream()
            let tap = mandarinTap(source, sink)!
            let count = rate / 10
            let input = AVAudioPCMBuffer(pcmFormat: source, frameCapacity: AVAudioFrameCount(count))!
            input.frameLength = input.frameCapacity
            for ch in 0..<channels {
                for i in 0..<count {
                    input.floatChannelData![ch][i] = 0.002 * sin(2 * .pi * 300 * Float(i) / Float(rate))
                }
            }
            tap(input, AVAudioTime(sampleTime: 0, atRate: Double(rate)))
            sink.finish()
            var pcm = Data()
            for await chunk in stream { pcm.append(chunk) }
            precondition(pcm.count == 1600 * MemoryLayout<Float>.size)
            var signal = MicrophoneSignal()
            let peak = signal.prepare(&pcm)!
            precondition(peak > 0.001 && peak < 0.004)
            let boosted = pcm.withUnsafeBytes { vDSP.maximumMagnitude($0.bindMemory(to: Float.self)) }
            precondition(boosted > 0.03 && boosted < 0.13)
        }

        var seed: UInt32 = 17
        let mix = (0..<4800).map { _ -> Float in
            seed = 1664525 &* seed &+ 1013904223
            return Float(seed) / Float(UInt32.max) - 0.5
        }
        var signal = MicrophoneSignal()
        func process(_ samples: [Float]) -> (Float?, [Float]) {
            var pcm = samples.withUnsafeBytes { Data($0) }
            let peak = signal.prepare(&pcm, playback: mix)
            return (peak, pcm.withUnsafeBytes { Array($0.bindMemory(to: Float.self)) })
        }
        let echo = (0..<1600).map { i -> Float in
            let direct: Float = 0.09 * mix[i + 2600]
            return direct - 0.02 * mix[i + 2390]
        }
        let player = (0..<1600).map { i -> Float in
            0.002 * sin(2 * Float.pi * 300 * Float(i) / 16000)
        }
        precondition(process([Float](repeating: 0, count: 1600)).0 == nil)
        let (peak, residual) = process(echo)
        precondition(peak != nil && vDSP.maximumMagnitude(residual) < 0.0001)
        let (_, recovered) = process(vDSP.add(echo, player))
        let agreement = vDSP.dot(player, recovered) / sqrt(vDSP.sumOfSquares(player) * vDSP.sumOfSquares(recovered))
        precondition(agreement > 0.99 && vDSP.maximumMagnitude(recovered) > 0.03)
        // A loud syllable after a quiet one must not inherit its boost.
        let loud = vDSP.multiply(Float(430), player)
        precondition(process(loud).1 == loud)
        // A muted route can deliver seconds of zeros, then return quietly.
        for _ in 0..<40 {
            precondition(process([Float](repeating: 0, count: 1600)).0 == nil)
        }
        precondition(vDSP.maximumMagnitude(process(player).1) > 0.03)

        // The tail of a loud room reflection must not be boosted back to
        // speech level. Preserve a weak syllable after a distinct onset.
        var room = echo
        for i in room.indices {
            room[i] += 0.03 * mix[i + 2547] + 0.01 * mix[i + 1988] + 0.005 * player[i]
        }
        let quiet = vDSP.add(room, vDSP.multiply(Float(0.15), player))
        signal = MicrophoneSignal()
        let tail = vDSP.maximumMagnitude(process(quiet).1)
        precondition(tail < 0.0005)
        _ = process(vDSP.add(room, vDSP.multiply(Float(16), player)))
        precondition(vDSP.maximumMagnitude(process(quiet).1) > tail * 4)

        // The music is much quieter than a spoken reply. A residual note
        // must not receive the quiet-player boost. An unrelated onset over
        // the same music and a very quiet voice off speakers must survive.
        let melody = (0..<4800).map { i in
            Float(0.018) * sin(2 * Float.pi * 659 * Float(i) / 16000)
        }
        let reflected = (0..<1600).map { i -> Float in
            0.12 * melody[i + 2400] + 0.02 * player[i]
        }
        signal = MicrophoneSignal()
        func mixWith(_ input: [Float], _ output: [Float]) -> Float {
            var pcm = input.withUnsafeBytes { Data($0) }
            precondition(signal.prepare(&pcm, playback: output) != nil)
            return pcm.withUnsafeBytes { vDSP.maximumMagnitude($0.bindMemory(to: Float.self)) }
        }
        precondition(mixWith(reflected, melody) < 0.0001)
        precondition(mixWith(vDSP.add(reflected, player), melody) > 0.03)
        precondition(mixWith(reflected, melody) > 0.0005)
        precondition(mixWith(reflected, []) > 0.03)
    }
}

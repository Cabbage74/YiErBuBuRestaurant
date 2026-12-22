// Optional offline recognizer built by tools/install-voice.sh. Audio arrives
// on stdin (mono, float32, 16 kHz). Only ephemeral transcripts go to stdout.
#include <stdio.h>
#include <string.h>
#include <unistd.h>
#include <sherpa-onnx/c-api/c-api.h>

// Keep the full VAD utterance plus its consonant lead-in. Never act on a
// truncated tail (it may contain a correction or a negation).
enum { rate = 16000, frame = 512, history = rate * 25 };
static float recent[history];

// The general dictation model often writes 不不 or 第二. Decode the onset
// independently into initials and finals, with a small bias for the two
// names. This is evidence for the same utterance, never a wake-up command.
static const SherpaOnnxOnlineRecognizer *createPhones(void) {
    static const char calls[] =
        "y ī èr\ny í èr\ny ī ér\nb ù b ù\nb ù b u\nb ú b ù\nb ū b ū\n";
    SherpaOnnxOnlineRecognizerConfig config = {0};
    config.feat_config.sample_rate = rate;
    config.feat_config.feature_dim = 80;
    config.model_config.tokens = "kws/tokens.txt";
    config.model_config.transducer.encoder = "kws/encoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx";
    config.model_config.transducer.decoder = "kws/decoder-epoch-12-avg-2-chunk-16-left-64.onnx";
    config.model_config.transducer.joiner = "kws/joiner-epoch-12-avg-2-chunk-16-left-64.int8.onnx";
    if (access(config.model_config.tokens, R_OK) ||
        access(config.model_config.transducer.encoder, R_OK) ||
        access(config.model_config.transducer.decoder, R_OK) ||
        access(config.model_config.transducer.joiner, R_OK)) return NULL;
    config.model_config.num_threads = 1;
    config.model_config.provider = "cpu";
    config.decoding_method = "modified_beam_search";
    config.hotwords_buf = calls;
    config.hotwords_buf_size = sizeof(calls) - 1;
    config.hotwords_score = 1.8f;
    config.max_active_paths = 8;
    return SherpaOnnxCreateOnlineRecognizer(&config);
}

static void onset(const SherpaOnnxOnlineRecognizer *phones, const float *samples, int count) {
    const SherpaOnnxOnlineStream *s = SherpaOnnxCreateOnlineStream(phones);
    if (!s) return;
    static const float pad[rate * 2 / 5] = {0};
    const int limit = rate * 2;
    SherpaOnnxOnlineStreamAcceptWaveform(s, rate, samples, count < limit ? count : limit);
    SherpaOnnxOnlineStreamAcceptWaveform(s, rate, pad, sizeof(pad) / sizeof(float));
    SherpaOnnxOnlineStreamInputFinished(s);
    while (SherpaOnnxIsOnlineStreamReady(phones, s)) SherpaOnnxDecodeOnlineStream(phones, s);
    const SherpaOnnxOnlineRecognizerResult *r = SherpaOnnxGetOnlineStreamResult(phones, s);
    if (r && r->tokens_arr && r->count > 0) {
        fputs("N", stdout);
        for (int i = 0; i < r->count && i < 18; ++i) printf(" %s", r->tokens_arr[i]);
        putchar('\n');
    }
    SherpaOnnxDestroyOnlineRecognizerResult(r);
    SherpaOnnxDestroyOnlineStream(s);
}

static void decode(const SherpaOnnxOfflineRecognizer *recognizer,
                   const float *samples, int count, char event) {
    const SherpaOnnxOfflineStream *stream = SherpaOnnxCreateOfflineStream(recognizer);
    SherpaOnnxAcceptWaveformOffline(stream, rate, samples, count);
    SherpaOnnxDecodeOfflineStream(recognizer, stream);
    const SherpaOnnxOfflineRecognizerResult *result = SherpaOnnxGetOfflineStreamResult(stream);
    if (result && result->text && *result->text)
        printf("%c %.*s\n", event, (int)strcspn(result->text, "\r\n"), result->text);
    else if (event == 'F') puts("empty");
    SherpaOnnxDestroyOfflineRecognizerResult(result);
    SherpaOnnxDestroyOfflineStream(stream);
}

int main(void) {
    SherpaOnnxOfflineRecognizerConfig settings = {0};
    settings.feat_config.sample_rate = rate;
    settings.feat_config.feature_dim = 80;
    settings.model_config.tokens = "tokens.txt";
    settings.model_config.paraformer.model = "model.int8.onnx";
    settings.model_config.num_threads = 3;
    settings.model_config.provider = "cpu";
    settings.decoding_method = "greedy_search";
    const SherpaOnnxOfflineRecognizer *recognizer = SherpaOnnxCreateOfflineRecognizer(&settings);
    if (!recognizer) return 1;

    SherpaOnnxVadModelConfig config = {0};
    config.sample_rate = rate;
    config.num_threads = 1;
    config.provider = "cpu";
    config.silero_vad.model = "silero_vad.onnx";
    config.silero_vad.window_size = frame;
    config.silero_vad.threshold = 0.45f;
    config.silero_vad.min_speech_duration = 0.12f;
    config.silero_vad.min_silence_duration = 0.224f;
    config.silero_vad.max_speech_duration = 24;
    const SherpaOnnxVoiceActivityDetector *vad = SherpaOnnxCreateVoiceActivityDetector(&config, 30);
    if (!vad) return 1;
    const SherpaOnnxOnlineRecognizer *phones = createPhones();

    setvbuf(stdout, NULL, _IOLBF, 0);
    puts("ready");
    float buffer[frame];
    int size = 0, preview = 0, quiet = 0, overflow = 0, checked = 0, speaking = 0;
    int discard = 0;
    float peak = 0;
    while (fread(buffer, sizeof(float), frame, stdin) == frame) {
        SherpaOnnxVoiceActivityDetectorAcceptWaveform(vad, buffer, frame);
        // Silero can end a segment solely because it hit the time cap.
        // Do not interpret its tail as a fresh, possibly negated command.
        if (discard) {
            if (!SherpaOnnxVoiceActivityDetectorEmpty(vad))
                SherpaOnnxVoiceActivityDetectorPop(vad);
            if (SherpaOnnxVoiceActivityDetectorDetected(vad)) discard = 10;
            else if (!--discard) SherpaOnnxVoiceActivityDetectorReset(vad);
            continue;
        }
        // Keep the beginning of short names, including low energy consonants.
        if (size + frame <= history) {
            memcpy(recent + size, buffer, sizeof(buffer));
            size += frame;
        } else overflow = 1;
        if (!SherpaOnnxVoiceActivityDetectorEmpty(vad)) {
            // A truncated request could lose a negation at its end.
            if (overflow || size >= rate * 24) {
                puts("long");
                discard = 10;
            }
            else {
                // Determine the boundary with the full silence window, but
                // don't invite the decoder to fill a long tail with words.
                // Leave at least four low-energy windows plus the last frame.
                int trim = quiet > 4 ? quiet - 4 : 0;
                if (trim > 5) trim = 5;
                if (phones && !checked) onset(phones, recent, size);
                decode(recognizer, recent, size - trim * frame, 'F');
            }
            SherpaOnnxVoiceActivityDetectorPop(vad);
            preview = size = quiet = overflow = checked = speaking = 0;
            peak = 0;
        } else if (SherpaOnnxVoiceActivityDetectorDetected(vad)) {
            if (!speaking) {
                puts("begin");
                speaking = 1;
            }
            // A short dip in energy can overlap intent inference with the
            // VAD's remaining silence window. D is speculative, never final.
            float power = 0;
            for (int i = 0; i < frame; i++) power += buffer[i] * buffer[i];
            peak *= 0.975f;
            if (power > peak) peak = power;
            quiet = power < peak * 0.015f + frame * 0.000001f ? quiet + 1 : 0;
            // Run once while the player is speaking or during the VAD's
            // silence window. Do not delay every preview or transcribe twice.
            if (phones && !checked && (size >= rate * 2 || (quiet == 4 && size >= 28 * frame))) {
                onset(phones, recent, size);
                checked = 1;
            }
            // Keep the cost of long conversational phrases bounded. Early
            // drafts are only useful for short orders.
            if (!overflow && size < 6 * rate && quiet == 4 && size >= 20 * frame) {
                decode(recognizer, recent, size, 'D');
                preview = size;
            } else if (!overflow && size - preview >= (size < rate * 4 ? 14 : size < rate * 9 ? 28 : 50) * frame) {
                decode(recognizer, recent, size, 'P');
                preview = size;
            }
        } else if (size > 12 * frame) {
            size = 12 * frame;
            memmove(recent, recent + frame, size * sizeof(float));
            quiet = preview = 0;
            peak = 0;
        }
    }
    if (phones) SherpaOnnxDestroyOnlineRecognizer(phones);
    SherpaOnnxDestroyVoiceActivityDetector(vad);
    SherpaOnnxDestroyOfflineRecognizer(recognizer);
    return 0;
}

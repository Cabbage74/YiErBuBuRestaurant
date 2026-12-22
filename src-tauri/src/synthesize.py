"""Local Qwen3-TTS Base worker. The web view cannot supply a voice or file.

Input is one JSON pair (actor, words) per line. Output is little-endian,
byte-counted PCM16 mono at 24 kHz. A zero-size frame means ready / finished.
The one-byte acknowledgement per block allows interruption during generation.
"""
import json
import os
import re
import struct
import sys
import unicodedata
from pathlib import Path

RATE = 24000
ACTORS = ('yier', 'bubu')


def phrases(text):
    """Keep a sentence's intonation intact, including pauses at commas."""
    text = unicodedata.normalize('NFKC', text)
    text = re.sub(r'[^\u3400-\u9fffA-Za-z0-9\s.,!?。;:、%+\-\'·]', ' ', text)
    text = re.sub(r'\s+', ' ', text).strip()
    text = text.translate(str.maketrans(',!?;:', '，！？；：'))
    text = re.sub(r'\.{2,}', '，', text)
    text = re.sub(r'[！？。；，]{2,}', lambda m: m[0][-1], text)
    while text:
        end = len(text)
        if end > 46:
            for stops in ('。！？', '；，：、', ' '):
                end = max(text.rfind(c, 8, 46) for c in stops) + 1
                if end:
                    break
            if not end:
                end = 42
        part, text = text[:end].strip(), text[end:].strip()
        if re.search(r'[\u3400-\u9fffA-Za-z0-9]', part):
            yield part if part[-1] in '。！？.' else part.rstrip('；，：、') + '。'


def offline(event, args):
    if event in ('socket.connect', 'socket.getaddrinfo', 'socket.sendto'):
        raise OSError('offline speech')


class Cast:
    def __init__(self, voices):
        mx.set_cache_limit(160 * 1024**2)
        self.model = load_model(str(Path('model').resolve()))
        m = self.model
        if m.tokenizer is None or m.sample_rate != RATE or not m.speech_tokenizer.has_encoder:
            raise ValueError('Incomplete Qwen3-TTS installation')
        self.prompts = {}
        with np.load(voices, allow_pickle=False) as bank:
            for actor in ACTORS:
                audio = bank[actor]
                if audio.ndim != 1 or audio.dtype != np.int16 or not 3 * RATE <= audio.size <= 12 * RATE:
                    raise ValueError('Invalid cast audio')
                self.prompts[actor] = mx.array(audio.astype('f') / 32768), str(bank[actor + '_text'])

        # The two prompt encodings are cached by the pinned MLX implementation.
        # Populate both before releasing the large reference-only audio encoder.
        for actor in ACTORS:
            gen = self.stream(actor, '你好呀，主厨。')
            try:
                if not next(gen):
                    raise ValueError('No voice')
            finally:
                gen.close()
        if len(m._icl_cache) != len(ACTORS):
            raise ValueError('Missing cast prompt')
        m.speech_tokenizer.encoder_model = None
        mx.clear_cache()

    def stream(self, actor, text):
        ref, transcript = self.prompts[actor]
        for part in phrases(text):
            # Every utterance starts from its own clean decoder state and the
            # same sampling seed, independent of who spoke or was cut off last.
            mx.random.seed(17)
            chunks = self.model._generate_icl(
                text=part, ref_audio=ref, ref_text=transcript, language='chinese',
                temperature=0.65,
                top_k=40, top_p=1.0, repetition_penalty=1.5,
                max_tokens=24 + 5 * len(part), stream=True,
                streaming_interval=0.48, streaming_context_size=16,
            )
            try:
                yield from render(chunks)
            finally:
                # A generator closed during a word skips MLX's natural end.
                chunks.close()
                self.model.speech_tokenizer.decoder.reset_streaming_state()
                mx.clear_cache()


def active_span(y):
    """Locate speech without letting a single noisy sample extend it."""
    width = RATE // 100
    frames = np.pad(y, (0, -len(y) % width)).reshape(-1, width)
    power = np.mean(frames * frames, axis=1)
    # Keep a quiet initial consonant. An isolated soft click in the silence
    # after a word must not count as the end of another syllable.
    strong = np.flatnonzero(power > .016 ** 2)
    if len(strong):
        start = int(np.argmax(power > .008 ** 2)) * width
        return start, min(len(y), int(strong[-1] + 1) * width)
    return 0, 0


def render(chunks):
    """Match the prepared lines without changing pitch or restarting at a block boundary."""
    tail = np.empty(0, dtype='f')
    last = 0
    first = True
    # Start at the typical generated level. Update it gently over the first
    # few syllables, then leave natural dynamics alone for the rest of the line.
    gain = 1.23
    count, energy = 0, 0.
    for block in chunks:
        if not block.samples:
            continue
        if block.sample_rate != RATE:
            raise ValueError('Wrong sample rate')
        y = np.asarray(block.audio.astype(mx.float32))
        if not np.isfinite(y).all():
            raise ValueError('Invalid audio')
        start, end = active_span(y)
        if first:
            if not end:
                continue
            skip = max(0, start - 1440)
            y = y[skip:]
            start, end = start - skip, end - skip
        if end:
            last = len(tail) + end
        if count < 2 * RATE and end:
            x = y[start:end]
            count += len(x)
            energy += float(x @ x)
            target = np.clip(.125 * ((count + 4800) / (energy + 43)) ** .5, .80, 1.85)
            if first:
                gain = target
            y = y * np.linspace(gain, target, len(y), dtype='f')
            gain = target
        else:
            y = y * gain
        if first:
            first = False
            n = min(len(y), 120)
            y[:n] *= np.linspace(0, 1, n)
        # Retain the last 80 ms of voice and its pause until we know if this
        # is a comma or the end. A faint hiss after a long silence is never
        # sent as a separate syllable. Preserve the real pause inside a line.
        y = np.concatenate([tail, y])
        emit = max(0, last - 1920)
        if emit:
            yield pcm(y[:emit])
        last -= emit
        tail = y[emit:emit + last + RATE // 2].copy()
    if len(tail):
        tail = tail[:last + 2400]
        n = min(len(tail), 240)
        tail[-n:] *= np.linspace(1, 0, n)
        yield pcm(tail)


def pcm(y):
    # Very occasional loud peaks get a soft knee. No per-block normalization.
    hot = np.abs(y) > .82
    if np.any(hot):
        z = y[hot]
        y[hot] = np.sign(z) * (.82 + .16 * np.tanh((np.abs(z) - .82) / .16))
    return (y * 32768).round().astype('<i2').tobytes()


def serve(output):
    def frame(data=b''):
        output.write(struct.pack('<I', len(data)))
        if data:
            output.write(data)
        output.flush()

    cast = Cast(sys.argv[1])
    frame()
    source = sys.stdin.buffer
    for line in source:
        try:
            actor, text = json.loads(line)
            if actor not in ACTORS or not isinstance(text, str) or len(text) > 160:
                raise ValueError('Invalid utterance')
            audio = cast.stream(actor, text)
            try:
                for data in audio:
                    frame(data)
                    if source.read(1) != b'+':
                        break
            finally:
                audio.close()
        except BrokenPipeError:
            return
        except Exception as error:
            print('Speech failed', type(error).__name__, file=sys.stderr)
        frame()


if __name__ == '__main__':
    # Reserve stdout for the protocol before importing any native libraries.
    out = os.fdopen(os.dup(1), 'wb')
    os.dup2(2, 1)
    os.environ.update(HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1',
                      HF_HUB_DISABLE_TELEMETRY='1', TOKENIZERS_PARALLELISM='false',
                      OMP_NUM_THREADS='2', OPENBLAS_NUM_THREADS='1',
                      TQDM_DISABLE='1', HF_HOME=str(Path('.cache').resolve()))
    sys.addaudithook(offline)
    import mlx.core as mx
    import numpy as np
    from mlx_audio.tts.utils import load_model
    serve(out)

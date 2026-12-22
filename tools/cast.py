"""Rebuild the offline cast with the local speech worker, or verify every take.

Run with the voice pack's env/bin/python. No microphone, network or game save.
The input voices.npz is frozen independently of the bank being rendered.
"""
import argparse
import json
import struct
import subprocess
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'game/assets'
PACK = Path.home() / 'Library/Application Support/com.cabbage74.yierbuburestaurant/voice/qwen3-tts'
RATE = 24000


def frame(worker):
    length, = struct.unpack('<I', worker.stdout.read(4))
    data = worker.stdout.read(length)
    if len(data) != length:
        raise ValueError('Incomplete audio')
    return data


def synthesize(worker, actor, text):
    worker.stdin.write(json.dumps([actor, text]).encode() + b'\n')
    worker.stdin.flush()
    blocks = []
    while block := frame(worker):
        blocks.append(block)
        worker.stdin.write(b'+')
        worker.stdin.flush()
    if not blocks:
        raise ValueError(f'No speech for {actor}: {text}')
    return np.frombuffer(b''.join(blocks), dtype='<i2')


def build(worker, output):
    lines = json.loads((ASSETS / 'lines.json').read_text(encoding='utf8'))
    bank, rate = sf.read(ASSETS / 'cast.flac', dtype='int16')
    if rate != RATE or bank.ndim != 1 or frame(worker):
        raise ValueError('Invalid bank or worker')
    # Keep the original Yier performances through callMe, including the gaps.
    # All later takes, and the entire Bubu bank, come from the live worker.
    last = lines['yier']['callMe']
    end = round((last['start'] + last['duration'] + .068) * RATE)
    parts = [bank[:end]]
    gap = np.zeros(RATE // 10, dtype='<i2')
    count = 0
    for actor, cues in lines.items():
        frozen = actor == 'yier'
        for key, row in cues.items():
            if frozen:
                frozen = key != 'callMe'
                continue
            pcm = synthesize(worker, actor, row['text'])
            start = round(row['start'] * RATE)
            length = round(row['duration'] * RATE)
            if output is None and not np.array_equal(bank[start:start + length], pcm):
                raise ValueError(f'Voice mismatch: {actor}.{key}')
            parts.extend([pcm, gap])
            row.update(start=round(end / RATE, 6), duration=round(len(pcm) / RATE, 6))
            end += len(pcm) + len(gap)
            count += 1
    if output is None:
        print(f'{count} takes match live speech sample for sample.')
        return
    output.mkdir(exist_ok=True, parents=True)
    sf.write(output / 'cast.flac', np.concatenate(parts), RATE, subtype='PCM_16')
    groups = []
    for actor, cues in lines.items():
        body = ',\n'.join(f'    "{key}": {json.dumps(v, ensure_ascii=False)}'
                          for key, v in cues.items())
        groups.append('  "' + actor + '": {\n' + body + '\n  }')
    (output / 'lines.json').write_text('{\n' + ',\n'.join(groups) + '\n}\n', encoding='utf8')
    print(f'{count} takes rendered in {output}. Review speech and echo variants before shipping.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--render', action='store_true', help='Stage a new bank instead of checking it')
    options = parser.parse_args()
    dest = ROOT / 'src-tauri/target/cast' if options.render else None
    cmd = [PACK / 'env/bin/python', '-I', '-B', '-u',
           ROOT / 'src-tauri/src/synthesize.py', ASSETS / 'voices.npz']
    with subprocess.Popen(cmd, cwd=PACK, stdin=subprocess.PIPE, stdout=subprocess.PIPE) as engine:
        build(engine, dest)

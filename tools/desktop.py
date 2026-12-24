"""Build and exercise the actual Mac app without opening its window or the mic."""
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import shutil
import struct
import subprocess
import tempfile

from packs import ROOT, TARGET, checksum, log, run

NATIVE = ROOT / 'src-tauri'
CONFIG = json.loads((NATIVE / 'tauri.conf.json').read_text())
PACKAGE = json.loads((ROOT / 'package.json').read_text())
VOICE = Path.home() / 'Library/Application Support' / CONFIG['identifier'] / 'voice'
APP = TARGET / 'release/bundle/macos' / (CONFIG['productName'] + '.app')
BINARY = APP / 'Contents/MacOS' / PACKAGE['name']
LINK = ROOT / '启动餐厅.app'
PAGE = ROOT / (CONFIG['productName'] + '.html')
STAMP = TARGET / 'install/build.json'


def output(*args):
    try:
        return run(*args, capture_output=True, timeout=15, text=True).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return ''


def version(text):
    match = re.search(r'(\d+)\.(\d+)', text)
    return tuple(map(int, match.groups())) if match else (0, 0)


def missing_tools(arch):
    missing = []
    cpu = 'arm64' if arch == 'arm64' else 'x64'
    if (version(output('node', '--version')) < (20, 0) or not shutil.which('npm')
            or output('node', '-p', 'process.arch') != cpu):
        missing.append('node')
    host = ('aarch64' if arch == 'arm64' else 'x86_64') + '-apple-darwin'
    rust = output('rustc', '-vV')
    if (version(rust) < (1, 92) or 'host: ' + host not in rust
            or version(output('cargo', '--version')) < (1, 92)):
        missing.append('rust')
    return missing


def fingerprint(arch, sdk):
    """Only changes to inputs of the shipped game require a new ad-hoc signature."""
    digest = hashlib.sha256(f'{arch}/{sdk}'.encode())
    inputs = [ROOT / name for name in ('package.json', 'package-lock.json',
                                        'tools/build.js', 'tools/link-app.js')]
    inputs.extend(p for p in NATIVE.iterdir() if p.is_file())
    for folder in (ROOT / 'game', NATIVE / 'src', NATIVE / 'icons', NATIVE / 'assets'):
        inputs.extend(p for p in folder.rglob('*') if p.is_file())
    for path in sorted(inputs):
        if path.name != '.DS_Store' and '__pycache__' not in path.parts:
            digest.update(path.relative_to(ROOT).as_posix().encode())
            digest.update(checksum(path).encode())
    return digest.hexdigest()


def check_bundle():
    if not BINARY.is_file() or not os.access(BINARY, os.X_OK):
        raise RuntimeError('找不到餐厅可执行文件，请重新安装桌面版')
    if LINK.resolve() != APP.resolve():
        raise RuntimeError(f'启动链接异常，已保留原文件。请检查 {LINK}，真实应用在 {APP}')
    with (APP / 'Contents/Info.plist').open('rb') as stream:
        info = plistlib.load(stream)
    if (info.get('CFBundleShortVersionString') != PACKAGE['version']
            or info.get('CFBundleIdentifier') != CONFIG['identifier']):
        raise RuntimeError('打包版本或应用标识与源码不符')
    run('codesign', '--verify', '--strict', APP)
    for source, dest in CONFIG['bundle']['resources'].items():
        if checksum(NATIVE / source) != checksum(APP / 'Contents/Resources' / dest):
            raise RuntimeError(f'桌面资源不一致 {dest}')
    run('bash', 'tools/install.sh', '--web', stdout=subprocess.DEVNULL)


def current(source):
    try:
        stamp = json.loads(STAMP.read_bytes())
        if stamp != {'source': source, 'app': checksum(BINARY), 'web': checksum(PAGE)}:
            return False
        check_bundle()
        return True
    except (OSError, ValueError, RuntimeError, plistlib.InvalidFileException,
            subprocess.SubprocessError):
        return False


def build(source, sdk):
    log('安装锁定的项目依赖，构建离线页和 Mac 桌面版')
    run('npm', 'ci', '--include=dev', '--prefer-offline', '--no-fund', '--no-audit')
    run('npm', 'run', 'desktop:build', env={**os.environ, 'KITCHEN_BUILD_SDK': sdk})
    check_bundle()
    STAMP.parent.mkdir(parents=True, exist_ok=True)
    STAMP.write_text(json.dumps({'source': source, 'app': checksum(BINARY), 'web': checksum(PAGE)}))


def check_recognizer(directory):
    # The same fixed dialogue heard during play. No recordings, device or playback.
    log('用游戏已有的两句普通话验证断句、拼音和最终转写')
    bank = ROOT / 'game/assets'
    lines = json.loads((bank / 'lines.json').read_bytes())
    with tempfile.TemporaryDirectory() as folder:
        wav = Path(folder) / 'cast.wav'
        run('afconvert', '-f', 'WAVE', '-d', 'LEF32@16000', '-c', '1', bank / 'cast.flac', wav,
            timeout=60)
        data = wav.read_bytes()
    pos = 12  # RIFF header, then padded chunks.
    while pos + 8 <= len(data):
        tag, length = struct.unpack_from('<4sI', data, pos)
        pos += 8
        if tag == b'data':
            break
        pos += length + length % 2
    else:
        raise RuntimeError('找不到固定台词的 PCM 音频')
    samples = bytearray(24000)
    for line in (lines['bubu']['prep'], lines['yier']['makeP']):
        start = pos + 4 * round(line['start'] * 16000)
        samples.extend(data[start:start + 4 * round(line['duration'] * 16000)])
        samples.extend(bytes(68000))
    result = run(directory / 'recognize', cwd=directory, input=samples,
                 stdout=subprocess.PIPE, timeout=90)
    events = result.stdout.decode().splitlines()
    words = [line[2:] for line in events if line.startswith('F ')]
    if ('ready' not in events or not any(line.startswith('N ') for line in events)
            or len(words) != 2 or '切菜' not in words[0] or '南瓜汤' not in words[1]):
        raise RuntimeError(f'普通话识别没有通过，实际转写 {words!r}')


def verify(profile):
    # An old app or a missing model must never be counted as a successful test.
    result = run(BINARY, '--check-install', stdout=subprocess.PIPE, timeout=300)
    expected = {key: profile[key] for key in ('version', 'model', 'tts', 'asr')}
    actual = json.loads(result.stdout)
    if actual != expected:
        raise RuntimeError(f'安装选择与桌面包实际能力不符。预期 {expected}，检测到 {actual}')
    if profile['asr']:
        check_recognizer(VOICE / 'mandarin')


def authorize():
    # LaunchServices attributes the request to the game, not to a terminal or agent.
    log('请本人在系统弹窗中选择。此步骤只申请权限，不录音。')
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / 'consent.txt'
        run('open', '-W', '-n', '--stdout', path, APP, '--args', '--ask-microphone')
        answer = path.read_text().strip()
    if answer == 'authorized':
        print('系统已允许餐厅使用麦克风。按 F 才会开麦。')
    elif answer == 'denied':
        print('麦克风未获授权，其他功能仍可玩。可到系统设置 → 隐私与安全性 → 麦克风调整。')
    else:
        raise RuntimeError('未能确认系统授权状态，稍后可在游戏中按 F')

"""Pinned, optional downloads. The desktop app never imports this module."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parent
TARGET = ROOT / 'src-tauri' / 'target'
CACHE = Path(os.environ.get('KITCHEN_PACK_CACHE', TARGET / 'voice-packs')).resolve()
BUILD = TARGET / 'install' / 'tools'

# Only add bins to this process, never the player's shell configuration.
NODE = '22.24.0'
RUST = '1.100.1'
TOOL_HASHES = {
    'arm64': ('3c50870c74752340f1413be9b5005f1b1d71dbbe8e1a890a9425568614a75b5b',
              '217d1f3386b158fa54c14e234bf59b060abfb955d511e2603e94ace0467796f8'),
    'x86_64': ('c31d8e8e0312aa534472f9bbc08745cc00df11ec32038a29a52c34a486478741',
               'f97e49b1b02ec47930267463c8f1167971e1cef8b664ef98eabb891cdd420d40'),
}
MODELS = {
    '2B': ('f6d5376be1edb4d416d56da11e5397a961aca8ae',
           'aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223'),
    '4B': ('e87f176479d0855a907a41277aca2f8ee7a09523',
           '00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4'),
}
LLAMA = 'b13331'
TTS = ('https://huggingface.co/mlx-community/Qwen3-TTS-12Hz-0.6B-Base-8bit/'
       'resolve/50f45ef0047cde7e84c2ef04326acb8ada2436a7')
WEIGHTS = """ca10d7e9fb3ed18575dd1e277a2579c16d108e32f27439684afa0e10b1440910 vocab.json
599bab54075088774b1733fde865d5bd747cbcc7a547c5bc12610e874e26f5e3 merges.txt
dc3c31c3bdaedd5016382bb3cbe07323026775ad51f5a4fb564505992ae4a670 tokenizer_config.json
7829f1cc24f5cbd7d7a3ba888bb08c7cf52d82ba79a4f0f3756d41f8bf5e52b4 model.safetensors.index.json
ee65bb901c876664ab8707c487157aa1a6ee57c65969b28fb5ec9dc211e68167 speech_tokenizer/config.json
b404fb6f99dac6f7a81f3a03af5675b131ecf9936ac75a7c9d75e54044600044 config.json
29acd85b1992a608daab6cf532606aef3f28cf6ee836eb039b47a918eed93b37 README.md
f1b90b4513f3b34c62851049e2492d7b4c5940daf1276f89c82b8ef04127f3aa generation_config.json
fcb3805e597e786d4067706e602f6688524640f8d3396790e2e09b5942fcbdfb speech_tokenizer/preprocessor_config.json
efdde1022ea9d76928bf7a9cd53139138f5ba2e466e837f08f6105ab1af1c119 preprocessor_config.json
6bc26d64eb5024b4d1dab5a52371958b429256d6c9d59787f1f5294a54e0cebd speech_tokenizer/configuration.json
836b7b357f5ea43e889936a3709af68dfe3751881acefe4ecf0dbd30ba571258 speech_tokenizer/model.safetensors
9488e7005cc0cf44f8804eb543668d0763bb1c649ce6f1eddc663519524b3182 model.safetensors"""


def log(message):
    print(message, file=sys.stderr, flush=True)


def run(*args, **kwargs):
    return subprocess.run(args, check=True, **kwargs)


def checksum(path):
    sha = hashlib.sha256()
    with path.open('rb') as f:
        for chunk in iter(lambda: f.read(4 * 1024 * 1024), b''):
            sha.update(chunk)
    return sha.hexdigest()


def fetch(path, url, sha):
    """Keep good targets intact on failed downloads or broken partial files."""
    if path.is_file() and checksum(path) == sha:
        return
    log('下载并校验 ' + path.name)
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_name(path.name + '.part')
    resume = part.is_file() and part.stat().st_size
    curl = ['curl', '-fLSs', '--retry', '3', '--connect-timeout', '25',
            '--speed-limit', '512', '--speed-time', '90', '-o', part]
    if resume and checksum(part) != sha:
        result = subprocess.run([*curl, '-C', '-', url])
        if result.returncode not in (0, 22, 33, 36):
            result.check_returncode()
    if not resume or checksum(part) != sha:
        run(*curl, url)
    if checksum(part) != sha:
        raise RuntimeError(f'{path.name} 校验失败，原文件已保留。请检查下载源并重试')
    part.replace(path)


def use_local_tools():
    # Do not set an empty CARGO_HOME for a system toolchain.
    if (BUILD / 'cargo/bin/rustc').is_file():
        os.environ.update(CARGO_HOME=str(BUILD / 'cargo'), RUSTUP_HOME=str(BUILD / 'rustup'))
        os.environ['PATH'] = str(BUILD / 'cargo/bin') + os.pathsep + os.environ['PATH']
    if (BUILD / 'node/bin/node').is_file():
        os.environ['PATH'] = str(BUILD / 'node/bin') + os.pathsep + os.environ['PATH']


def bootstrap(arch, missing):
    node_sha, rust_sha = TOOL_HASHES[arch]
    if 'node' in missing:
        cpu = 'arm64' if arch == 'arm64' else 'x64'
        filename = f'node-v{NODE}-darwin-{cpu}.tar.gz'
        fetch(BUILD / filename, f'https://nodejs.org/dist/v{NODE}/{filename}', node_sha)
        node = BUILD / 'node'
        node.mkdir(exist_ok=True)
        run('tar', 'xzf', BUILD / filename, '-C', node, '--strip-components', '1')
    if 'rust' in missing:
        cpu = 'aarch64' if arch == 'arm64' else 'x86_64'
        url = f'https://static.rust-lang.org/rustup/archive/1.29.4/{cpu}-apple-darwin/rustup-init'
        installer = BUILD / 'rustup-init'
        fetch(installer, url, rust_sha)
        installer.chmod(0o700)
        run(installer, '-y', '--no-modify-path', '--profile', 'minimal',
            '--default-toolchain', RUST,
            env={**os.environ, 'CARGO_HOME': str(BUILD / 'cargo'),
                 'RUSTUP_HOME': str(BUILD / 'rustup'), 'RUSTUP_INIT_SKIP_PATH_CHECK': 'yes'})
    use_local_tools()


def models(voice, size):
    # The base weights are shared on disk. Chat never uses the kitchen LoRA.
    for key in dict.fromkeys(['2B', size]):
        revision, sha = MODELS[key]
        name = f'Qwen3.5-{key}-Q4_K_M.gguf'
        url = f'https://huggingface.co/unsloth/Qwen3.5-{key}-GGUF/resolve/{revision}/{name}'
        fetch(voice / name, url, sha)
    server = voice / ('llama-' + LLAMA) / 'llama-server'
    if not os.access(server, os.X_OK) or not list(server.parent.glob('libllama*.dylib')):
        name = f'llama-{LLAMA}-bin-macos-arm64.tar.gz'
        archive = CACHE / name
        fetch(archive, f'https://github.com/ggml-org/llama.cpp/releases/download/{LLAMA}/{name}',
              '70f1232461e26b002b1fe414e355fb4e5da89aac935632df3f035c683294881b')
        run('tar', 'xzf', archive, f'llama-{LLAMA}/LICENSE', f'llama-{LLAMA}/llama-server',
            f'llama-{LLAMA}/lib*.dylib', cwd=voice)


def environment_ready(python, requirements):
    if not os.access(python, os.X_OK):
        return False
    script = ('import json,sys,importlib.metadata as m; '
              'print(json.dumps([sys.version_info[:3],'
              '{n:m.version(n) for n in sys.argv[1:]}]))')
    try:
        value = run(python, '-I', '-B', '-c', script, *requirements, capture_output=True, timeout=30)
        return json.loads(value.stdout) == [[3, 11, 18], requirements]
    except (subprocess.SubprocessError, OSError, ValueError):
        return False


def speech(voice):
    dest = voice / 'qwen3-tts'
    for sha, name in (line.split() for line in WEIGHTS.splitlines()):
        path = dest / 'model' / name
        # Also accept previously verified downloads from the old installer.
        cache = CACHE / 'model' / name
        if not path.exists() and cache.is_file() and checksum(cache) == sha:
            path.parent.mkdir(parents=True, exist_ok=True)
            part = path.with_name(path.name + '.part')
            shutil.copyfile(cache, part)
            part.replace(path)
        fetch(path, f'{TTS}/{name}', sha)
    lock = TOOLS / 'tts-requirements.txt'
    required = dict(line.strip().split('==') for line in lock.read_text().splitlines()
                    if line.strip() and not line.startswith('#'))
    app = dest / 'env/bin/python'
    if environment_ready(app, required):
        log('复用已核对的配音环境')
        return
    CACHE.mkdir(parents=True, exist_ok=True)
    env = dict(os.environ, UV_PYTHON_INSTALL_DIR=str(dest / 'python'),
               UV_CACHE_DIR=str(CACHE / 'uv-cache'), UV_SYSTEM_CERTS='true')
    uv = CACHE / 'uv-local/bin/uv'
    if not os.access(uv, os.X_OK):
        run(sys.executable, '-m', 'pip', '--no-cache-dir', '--disable-pip-version-check',
            'install', '--target', CACHE / 'uv-local', 'uv==0.14.0')
    run(uv, 'python', 'install', '3.11.18', '--no-bin', env=env)
    py = dest / 'python/cpython-3.11.18-macos-aarch64-none/bin/python3.11'
    if not app.exists():
        run(uv, 'venv', '--relocatable', '--python', py, dest / 'env', env=env)
    run(py, '-m', 'pip', '--python', app, '--disable-pip-version-check',
        '--cache-dir', CACHE / 'pip-cache', 'install', '--only-binary=:all:',
        '--retries', '3', '--timeout', '60', '-r', lock)
    if not environment_ready(app, required):
        raise RuntimeError('配音环境与依赖清单不符，请检查 Python 和 pip 输出')


# The app sends float32 audio to a separate local recognizer. Both CPU types
# use the same universal runtime. All heavy assets live outside the repository.
RUNTIME = 'sherpa-onnx-v1.12.29-osx-universal2-shared-no-tts'
PARAFORMER = 'sherpa-onnx-paraformer-zh-int8-2025-10-07'
PHONES = 'sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01'


def asr(voice):
    dest = voice / 'mandarin'
    dest.mkdir(parents=True, exist_ok=True)

    def asset(release, name, sha):
        local = os.environ.get('KITCHEN_ARCHIVES')
        cached = Path(local) / name if local else None
        path = dest / name
        if path.is_file() and checksum(path) == sha:
            return path
        if cached and cached.is_file():
            if checksum(cached) != sha:
                raise RuntimeError(f'本地压缩包校验失败 {name}')
            part = dest / (name + '.part')
            shutil.copyfile(cached, part)
            part.replace(path)
        else:
            url = f'https://github.com/k2-fsa/sherpa-onnx/releases/download/{release}/{name}'
            fetch(path, url, sha)
        return path

    def unpack(release, name, sha, folder, files, extras=()):
        root = dest / folder
        def complete():
            return all((root / file).is_file() and checksum(root / file) == digest
                       for file, digest in files.items())
        if complete():
            return
        archive = asset(release, name + '.tar.bz2', sha)
        root.mkdir(exist_ok=True)
        paths = [name + '/' + file for file in (*files, *extras)]
        run('tar', 'xjf', archive, '--strip-components', '1', *paths, cwd=root)
        if not complete():
            raise RuntimeError(f'{name} 解压后校验失败')
        archive.unlink()

    unpack('v1.12.29', RUNTIME, 'a6149e3bcfce6d9c45dc7bb67f807af553f5dc48ba0268bcb364bb369933dfb6',
           RUNTIME, {
        'include/sherpa-onnx/c-api/c-api.h': '7eb1b528e125c730c36036d2df0d663d7ca2bdbadbc1c172a5611ee687907534',
        'lib/libsherpa-onnx-c-api.dylib': 'f52bba7624d6d53fc8cb74fa23e9521187a557a42bbb6de84cfc8b826a40ad73',
        'lib/libonnxruntime.1.23.2.dylib': '6fee21a0dbcaa98fe082cb4f7ed07ec5def439df36198f47b61dc205e7d2a1fa',
    })
    unpack('asr-models', PARAFORMER, 'a071ee5419e14adb34d7f970ab98105a45e6608018b168f023ca2e4810744abe', '', {
        'model.int8.onnx': '53813ee1d41722cc6370a571c887e6d0b391d25b8312cf714a31af85ea603812',
        'tokens.txt': '59aba8873a2ed1e122c25fee421e25f283b63290efbde85c1f01a853d83cb6e6',
    }, ('README.md',))
    asset('asr-models', 'silero_vad.onnx', '9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6')
    unpack('kws-models', PHONES, 'b2f7c89690dc8ce4c6ed6afeab7cd800c36ad1421fb6b6302b4a4b194cf7f35f', 'kws', {
        'tokens.txt': '72316508d9119696145abc6f1f8cdc46287535c34e5ce7e595f845cb1499cf2e',
        'encoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx': 'dd784973fc9d2fabb3b800d6dcd20fc3b0ca84f8e2415afe54b032878e447f4d',
        'decoder-epoch-12-avg-2-chunk-16-left-64.onnx': 'fb581d6734511676e246e0dff2fea01b31b0913176cb3ca64576dbab0a177774',
        'joiner-epoch-12-avg-2-chunk-16-left-64.int8.onnx': 'f79760052b87239e325f0567c752ad3130b30d92effb847d4307743c20c59a24',
    })
    source = ROOT / 'src-tauri/src/recognize.c'
    candidate = dest / 'recognize.new'
    run('xcrun', 'clang', '-O3', '-Wall', '-Wextra', '-I' + RUNTIME + '/include',
        '-L' + RUNTIME + '/lib', '-Wl,-rpath,@executable_path/' + RUNTIME + '/lib',
        '-lsherpa-onnx-c-api', source, '-o', candidate, cwd=dest)
    if run(candidate, input=b'', stdout=subprocess.PIPE, cwd=dest, timeout=60).stdout.strip() != b'ready':
        raise RuntimeError('本地普通话识别初始化失败')
    candidate.replace(dest / 'recognize')

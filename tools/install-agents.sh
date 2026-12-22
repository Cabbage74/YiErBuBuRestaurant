#!/bin/bash
# Optional installation. Only the installer accesses the network.
set -euo pipefail
tools="$(cd "$(dirname "$0")" && pwd)"
ram="$(sysctl -n hw.memsize)"
case "${1:-}" in
  --light) size=2B ;;
  --full) size=4B ;;
  '') if (( ram > 17179869184 )); then size=4B; else size=2B; fi ;;
  *) echo '用法  bash tools/install-agents.sh [--light | --full]' >&2; exit 2 ;;
esac
if (( $(sw_vers -productVersion | cut -d. -f1) < 15 )); then
  echo '本地动态配音需要 macOS 15 或更新版本。可用 bash tools/install-voice.sh 单独安装语音识别和指令模型。' >&2
  exit 1
fi
bash "$tools/install-voice.sh"
voice="$HOME/Library/Application Support/com.cabbage74.yierbuburestaurant/voice"
cache="${KITCHEN_PACK_CACHE:-$tools/../src-tauri/target/voice-packs}"
mkdir -p "$cache"
cache="$(cd "$cache" && pwd)"
check() {
  [[ -f "$1" ]] && echo "$2  $1" | shasum -a 256 -c - >/dev/null 2>&1
}
fetch() {
  local path="$1" sha="$2" url="$3"
  if check "$path" "$sha"; then return; fi
  mkdir -p "$(dirname "$path")"
  echo "正在准备 $(basename "$path")"
  curl -fL --retry 3 --connect-timeout 25 -C - "$url" -o "$path.part"
  if ! check "$path.part" "$sha"; then
    echo "校验失败，未启用 $path" >&2
    mv "$path.part" "$path.failed"
    exit 1
  fi
  mv "$path.part" "$path"
}

if [[ "$size" == 4B ]]; then
  gguf=Qwen3.5-4B-Q4_K_M.gguf
  fetch "$voice/$gguf" 00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4 \
    "https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/resolve/e87f176479d0855a907a41277aca2f8ee7a09523/$gguf"
fi
echo "伙伴模型 $size 就绪，正在准备本地配音"
dest="$voice/qwen3-tts"
mkdir -p "$dest"
base='https://huggingface.co/mlx-community/Qwen3-TTS-12Hz-0.6B-Base-8bit/resolve/50f45ef0047cde7e84c2ef04326acb8ada2436a7'
while read -r sha file; do
  path="$dest/model/$file"
  if check "$path" "$sha"; then continue; fi
  fetch "$cache/model/$file" "$sha" "$base/$file"
  mkdir -p "$(dirname "$path")"
  cp -c "$cache/model/$file" "$path.part" || cp "$cache/model/$file" "$path.part"
  mv "$path.part" "$path"
done <<'WEIGHTS'
ca10d7e9fb3ed18575dd1e277a2579c16d108e32f27439684afa0e10b1440910 vocab.json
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
9488e7005cc0cf44f8804eb543668d0763bb1c649ce6f1eddc663519524b3182 model.safetensors
WEIGHTS
# Use an isolated interpreter. The running game has no dependency on Homebrew,
# Terminal's PATH, the source tree, or the download cache.
export UV_PYTHON_INSTALL_DIR="$dest/python" UV_CACHE_DIR="$cache/uv-cache" UV_SYSTEM_CERTS=true
uv="$cache/uv-local/bin/uv"
if [[ ! -x "$uv" ]]; then
  python3 -m pip --no-cache-dir --disable-pip-version-check install --target "$cache/uv-local" uv==0.14.0
fi
"$uv" python install 3.11.18 --no-bin
py="$dest/python/cpython-3.11.18-macos-aarch64-none/bin/python3.11"
if [[ ! -x "$dest/env/bin/python" ]]; then
  "$uv" venv --relocatable --python "$py" "$dest/env"
fi
app="$dest/env/bin/python"
"$py" -m pip --python "$app" --disable-pip-version-check --cache-dir="$cache/pip-cache" \
  install --only-binary=:all: --retries 3 --timeout 60 -r "$tools/tts-requirements.txt"
cd "$dest"
# Readiness requires producing actual speech for both characters.
"$app" -I -B -u "$tools/../src-tauri/src/synthesize.py" "$tools/../game/assets/voices.npz" </dev/null > "$cache/test.pcm" 2> "$cache/installation.log" || {
  tail -12 "$cache/installation.log" >&2
  exit 1
}
[[ $(wc -c < "$cache/test.pcm") == 4 ]]
echo "$size" > "$voice/agent-size.txt"
if (( ram <= 8589934592 )); then
  echo off > "$dest/speech-default.txt"
  echo "这台 Mac 默认用字幕接话，可以在游戏设置中开启动态配音。"
else
  echo on > "$dest/speech-default.txt"
fi
echo "一二和布布准备好啦。打开「启动餐厅.app」即可离线试玩。"

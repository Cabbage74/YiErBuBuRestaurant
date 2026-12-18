#!/bin/bash
# Opt-in local installation for the Apple Silicon build. Never run at game startup.
set -euo pipefail
if [[ "$(uname -sm)" != 'Darwin arm64' ]]; then
  echo "目前仅支持 Apple 芯片的 Mac" >&2
  exit 1
fi
bash "$(dirname "$0")/install-asr.sh"
dest="$HOME/Library/Application Support/com.cabbage74.yierbuburestaurant/voice"
mkdir -p "$dest"
cd "$dest"
model=Qwen3.5-2B-Q4_K_M.gguf
sha=aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223
if [[ ! -f "$model" ]] || ! echo "$sha  $model" | shasum -a 256 -c -; then
  curl -fL --retry 2 -C - "https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/resolve/f6d5376be1edb4d416d56da11e5397a961aca8ae/Qwen3.5-2B-Q4_K_M.gguf" -o qwen.gguf.part
  echo "$sha  qwen.gguf.part" | shasum -a 256 -c -
  mv qwen.gguf.part "$model"
fi
if [[ ! -x llama-b13331/llama-server ]]; then
  curl -fL --retry 2 https://github.com/ggml-org/llama.cpp/releases/download/b13331/llama-b13331-bin-macos-arm64.tar.gz -o llama.tar.gz
  echo '70f1232461e26b002b1fe414e355fb4e5da89aac935632df3f035c683294881b  llama.tar.gz' | shasum -a 256 -c -
  tar xzf llama.tar.gz 'llama-b13331/LICENSE' 'llama-b13331/llama-server' 'llama-b13331/lib*.dylib'
  unlink llama.tar.gz
fi
echo "餐厅本地模型已就绪"

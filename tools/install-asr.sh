#!/bin/bash
# Optional offline Mandarin recognizer. All downloads are pinned GitHub release
# assets. The game has no runtime dependency on a network or a compiler.
set -euo pipefail
[[ "$(uname -s)" == Darwin ]] || { echo '目前仅支持 Mac' >&2; exit 1; }
source_file="$(cd "$(dirname "$0")/.." && pwd)/src-tauri/src/recognize.c"
dest="$HOME/Library/Application Support/com.cabbage74.yierbuburestaurant/voice/mandarin"
mkdir -p "$dest"
cd "$dest"
runtime=sherpa-onnx-v1.12.29-osx-universal2-shared-no-tts
model=sherpa-onnx-paraformer-zh-int8-2025-10-07
# An optional cache directory is useful for offline builds. It is subject to
# the same digest checks as a new download.
fetch() {
  local release="$1" file="$2" sha="$3"
  if [[ -n "${KITCHEN_ARCHIVES:-}" && -f "$KITCHEN_ARCHIVES/$file" ]]; then
    cp "$KITCHEN_ARCHIVES/$file" "$file.part"
  else
    curl -fL --retry 3 -C - "https://github.com/k2-fsa/sherpa-onnx/releases/download/$release/$file" -o "$file.part"
  fi
  echo "$sha  $file.part" | shasum -a 256 -c -
  mv "$file.part" "$file"
}
if [[ ! -f "$runtime/include/sherpa-onnx/c-api/c-api.h" || ! -f "$runtime/lib/libsherpa-onnx-c-api.dylib" || ! -f "$runtime/lib/libonnxruntime.1.23.2.dylib" ]]; then
  fetch v1.12.29 "$runtime.tar.bz2" a6149e3bcfce6d9c45dc7bb67f807af553f5dc48ba0268bcb364bb369933dfb6
  tar xjf "$runtime.tar.bz2" "$runtime/include/sherpa-onnx/c-api/c-api.h" "$runtime/lib/libsherpa-onnx-c-api.dylib" "$runtime/lib/libonnxruntime.1.23.2.dylib"
  unlink "$runtime.tar.bz2"
fi
if [[ ! -f model.int8.onnx || ! -f tokens.txt ]] ||
   ! echo '53813ee1d41722cc6370a571c887e6d0b391d25b8312cf714a31af85ea603812  model.int8.onnx
59aba8873a2ed1e122c25fee421e25f283b63290efbde85c1f01a853d83cb6e6  tokens.txt' | shasum -a 256 -c -; then
  fetch asr-models "$model.tar.bz2" a071ee5419e14adb34d7f970ab98105a45e6608018b168f023ca2e4810744abe
  tar xjf "$model.tar.bz2" --strip-components 1 "$model/model.int8.onnx" "$model/tokens.txt" "$model/README.md"
  unlink "$model.tar.bz2"
fi
vad_sha=9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6
if [[ ! -f silero_vad.onnx ]] || ! echo "$vad_sha  silero_vad.onnx" | shasum -a 256 -c -; then
  fetch asr-models silero_vad.onnx "$vad_sha"
fi
# A separate, small pinyin transducer hears the opening syllables. Keep only
# one matching set of weights, outside the app alongside Paraformer.
phones=sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01
files=(tokens.txt encoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx
  decoder-epoch-12-avg-2-chunk-16-left-64.onnx joiner-epoch-12-avg-2-chunk-16-left-64.int8.onnx)
verify_phones() {
  echo '72316508d9119696145abc6f1f8cdc46287535c34e5ce7e595f845cb1499cf2e  kws/tokens.txt
dd784973fc9d2fabb3b800d6dcd20fc3b0ca84f8e2415afe54b032878e447f4d  kws/encoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx
fb581d6734511676e246e0dff2fea01b31b0913176cb3ca64576dbab0a177774  kws/decoder-epoch-12-avg-2-chunk-16-left-64.onnx
f79760052b87239e325f0567c752ad3130b30d92effb847d4307743c20c59a24  kws/joiner-epoch-12-avg-2-chunk-16-left-64.int8.onnx' | shasum -a 256 -c -
}
if ! verify_phones >/dev/null 2>&1; then
  fetch kws-models "$phones.tar.bz2" b2f7c89690dc8ce4c6ed6afeab7cd800c36ad1421fb6b6302b4a4b194cf7f35f
  mkdir -p kws
  tar xjf "$phones.tar.bz2" -C kws --strip-components 1 "${files[@]/#/$phones/}"
  verify_phones
  unlink "$phones.tar.bz2"
fi
xcrun clang -O3 -Wall -Wextra -I"$runtime/include" -L"$runtime/lib" \
  -Wl,-rpath,"@executable_path/$runtime/lib" -lsherpa-onnx-c-api "$source_file" -o recognize.new
./recognize.new </dev/null | grep -qx ready
mv recognize.new recognize
echo '本机普通话识别已就绪'

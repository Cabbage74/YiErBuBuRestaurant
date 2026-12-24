#!/bin/bash
# Compatibility for the original 2B + recognition pack.
set -euo pipefail
exec bash "$(dirname "$0")/install.sh" --packs --recommended --model 2B --no-tts

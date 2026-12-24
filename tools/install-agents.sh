#!/bin/bash
# Compatibility for an existing desktop installation. New installs use install.sh.
set -euo pipefail
case "${1:-}" in
  --light) size=2B ;;
  --full) size=4B ;;
  '') size=auto ;;
  *) echo '用法  bash tools/install-agents.sh [--light | --full]' >&2; exit 2 ;;
esac
exec bash "$(dirname "$0")/install.sh" --packs --recommended --model "$size" --tts

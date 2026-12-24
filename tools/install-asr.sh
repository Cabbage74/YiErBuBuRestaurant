#!/bin/bash
# Compatibility for updating the Mandarin pack without building the app.
set -euo pipefail
exec bash "$(dirname "$0")/install.sh" --packs --asr

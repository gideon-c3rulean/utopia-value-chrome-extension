#!/usr/bin/env bash
# Build the Chrome Web Store zip with runtime files only.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="utopia-value-dealcheck-v$(node -p "require('./manifest.json').version").zip"
rm -f "$OUT"
zip -q -X -r "$OUT" manifest.json icons src
unzip -l "$OUT"

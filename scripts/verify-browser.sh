#!/usr/bin/env bash
# Serve saved listing fixtures over local HTTPS on the real listing hostnames and
# run the extension in Chrome via puppeteer-core.
set -euo pipefail
cd "$(dirname "$0")/.."
PORT=18443
TMP=$(mktemp -d)
openssl req -x509 -newkey rsa:2048 -nodes -keyout "$TMP/key.pem" -out "$TMP/cert.pem" -days 2 -subj '/CN=localhost' \
  -addext 'subjectAltName=DNS:*.businessesforsale.com,DNS:*.bizbuysell.com,DNS:flippa.com,DNS:*.flippa.com,DNS:*.seekbusiness.com.au' 2>/dev/null
python3 tests/browser/serve.py "$PORT" "$TMP/cert.pem" "$TMP/key.pem" &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true; rm -rf "$TMP"' EXIT
sleep 1
node tests/browser/verify.mjs

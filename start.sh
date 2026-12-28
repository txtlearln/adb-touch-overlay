#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
PORT="${PORT:-8765}"
URL="http://127.0.0.1:${PORT}/"

cleanup() {
  adb disconnect >/dev/null 2>&1 || true
  adb kill-server >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "Starting ADB Touch Overlay Server on ${URL}..."

# Open the Control Panel in the default browser if available
if command -v open >/dev/null 2>&1; then
  (sleep 1 && open "${URL}") &
elif command -v xdg-open >/dev/null 2>&1; then
  (sleep 1 && xdg-open "${URL}") &
fi

node server.js

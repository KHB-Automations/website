#!/bin/bash
# Render the link-preview card and the phone icon from share/cards.html.
# Uses Google Chrome in headless mode with a throwaway profile (your own Chrome is untouched).
# Run from anywhere:  bash share/render.sh
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
OUT="$DIR/../site/assets/img"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
PROFILE="$(mktemp -d)"
trap 'rm -rf "$PROFILE"' EXIT

shoot() { # width height scale output url
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --no-first-run --no-default-browser-check \
    --user-data-dir="$PROFILE" --window-size="$1,$2" --force-device-scale-factor="$3" \
    --virtual-time-budget=10000 --screenshot="$4" "$5" >/dev/null 2>&1
}

shoot 1200 630 2 "$OUT/share-card.png" "file://$DIR/cards.html"
shoot 180 180 1 "$OUT/apple-touch-icon.png" "file://$DIR/cards.html?icon"
ls -la "$OUT/share-card.png" "$OUT/apple-touch-icon.png"

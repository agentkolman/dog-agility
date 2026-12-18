#!/bin/sh
# Opens the game in Chrome with processor-drawn 3D allowed, which Chrome needs on a machine with no graphics card.
# Pass --gpu to let Chrome use a graphics card instead.
here=$(cd "$(dirname "$0")" && pwd)
game="$here/dist/index.html"
[ -f "$game" ] || { echo "Missing $game. Build it first: npm install && npm run build"; exit 1; }
if [ "$1" = "--gpu" ]; then flags=""; else flags="--use-angle=swiftshader --enable-unsafe-swiftshader"; fi
# A separate profile means these settings apply even when Chrome is already open. Best rounds are kept there.
profile="${XDG_DATA_HOME:-$HOME/.local/share}/fast-and-clean"
mkdir -p "$profile"
url="file://$(printf '%s' "$game" | sed 's/%/%25/g; s/ /%20/g; s/#/%23/g; s/?/%3F/g')"
for c in google-chrome google-chrome-stable chromium chromium-browser chrome "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"; do
  if command -v "$c" >/dev/null 2>&1; then
    # shellcheck disable=SC2086
    exec "$c" $flags --user-data-dir="$profile" --no-first-run --no-default-browser-check --app="$url"
  fi
done
echo "Chrome was not found. Open this file in a browser: $game"; exit 1

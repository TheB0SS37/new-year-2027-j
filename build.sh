#!/usr/bin/env bash
# Minify the site into dist/. Needs Node; run with: bash build.sh
set -euo pipefail
cd "$(dirname "$0")"

rm -rf dist
mkdir -p dist
npx --yes esbuild@0.28.2 wrap.js game.js reveal.js style.css --minify --outdir=dist --log-level=warning
npx --yes html-minifier-terser@7.2.0 index.html -o dist/index.html \
  --collapse-whitespace --conservative-collapse --remove-comments --case-sensitive
cp -r assets dist/

for f in index.html style.css wrap.js game.js reveal.js; do
  printf '%-11s %6d -> %6d bytes\n' "$f" "$(wc -c < "$f")" "$(wc -c < "dist/$f")"
done

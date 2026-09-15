#!/usr/bin/env bash
# Rebuild the single-file app from sources.
set -euo pipefail
cd "$(dirname "$0")"
cat src/parts/part1.html \
    src/parts/part2.js.html \
    src/parts/part3.js.html \
    src/parts/part4.js.html > index.html
echo "built index.html ($(wc -c < index.html) bytes)"

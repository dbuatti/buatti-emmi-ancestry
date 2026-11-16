#!/usr/bin/env bash
# kraken-page.sh — binarize + segment + recognise a page in ONE kraken chain.
#
# Usage: ./scripts/kraken-page.sh <image> [model]
# Default model: McCATMuS (modern handwriting).
#
# WHY the chain: kraken v7 subcommands are chained after the -i pairs, e.g.
#   kraken -i page.png out.txt segment ocr -m model
# Splitting it into separate calls fails — `ocr` then treats the segmentation
# JSON as an image ("cannot identify image file").
#
# MODEL CAVEAT (measured 12/11/2026): McCATMuS reads modern print, not 1930s
# Italian cursive — output is unusable. A Kraken model trained on Italian civil
# registers is needed before this is worth using for Linguaglossa acts.
set -euo pipefail
cd "$(dirname "$0")/.."

IMG="${1:?usage: kraken-page.sh <image> [model]}"
MODEL="${2:-models/McCATMuS_nfd_nofix_V1.mlmodel}"
BASE="${IMG%.*}"
BIN="${BASE}.bin.png"
TXT="${BASE}.kraken.txt"

[ -f "$MODEL" ] || { echo "model not found: $MODEL"; exit 1; }

echo "binarizing"
.venv-kraken/bin/kraken -i "$IMG" "$BIN" binarize

echo "segmenting + recognising with $(basename "$MODEL")"
.venv-kraken/bin/kraken -i "$BIN" "$TXT" segment ocr -m "$MODEL"

echo
echo "--- $TXT ---"
cat "$TXT"
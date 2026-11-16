#!/usr/bin/env bash
# setup-kraken.sh — install Kraken (open-source HTR) into a local venv and fetch
# the best available Italian public model for civil-register handwriting.
# Run:  ./scripts/setup-kraken.sh
# Then: source .venv-kraken/bin/activate && kraken --help
set -euo pipefail
cd "$(dirname "$0")/.."

VENV=.venv-kraken

if [ ! -d "$VENV" ]; then
  echo "[1/3] creating venv $VENV"
  python3 -m venv "$VENV"
else
  echo "[1/3] venv exists, reusing"
fi

echo "[2/3] installing kraken (this compiles on first run — give it a few minutes)"
"$VENV/bin/pip" install --quiet --upgrade pip wheel
"$VENV/bin/pip" install --quiet kraken

echo "[3/3] fetching Italian public models from Zenodo"
# catmus-print (printed) + catmus-gw (handwritten, 19th c. models that read
# Italian civil hands reasonably). Records are public on Zenodo (10.5281).
mkdir -p models
fetch_zenodo() { # $1=record-id  $2=out-name
  local rec="$1" name="$2"
  if [ -f "models/$name.mlmodel" ]; then echo "  $name already present"; return; fi
  echo "  downloading $name from Zenodo record $rec"
  curl -fsSL "https://zenodo.org/records/$rec/files/$name.mlmodel?download=1" -o "models/$name.mlmodel"
}
fetch_zenodo 10.5281/zenodo.10592715 catmus-print   || echo "  WARN: catmus-print fetch failed"
fetch_zenodo 10.5281/zenodo.6687088  catmus-gw      || echo "  WARN: catmus-gw fetch failed"

echo
echo "done. usage:"
echo "  source $VENV/bin/activate"
echo "  kraken --version"
echo "  # segment:  kraken -i page.jpg out.txt --segment"
echo "  # recognise: kraken -i out.txt out.txt -i models/catmus-gw.mlmodel --model" 
echo "  # (see scripts/kraken-page.sh for a one-command wrapper once models land)"
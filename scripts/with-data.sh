#!/usr/bin/env bash

# Locally attach the "zqwy-data" data repository to the application repository.
# This repository never stores personal data (src/ and the JSON/HTML generated
# from it), but development and builds can be run with the data without copying
# it into the application's git repository.
#
#   bash scripts/with-data.sh --attach /path/to/zqwy-data
#   bash scripts/with-data.sh --detach
#
# After --attach, generated data (dev/data/*.json, note pages, game
# catalogs/charts, and scripts/.covers-manifest.json) is overwritten with the
# data: DO NOT commit it to the application repository. Run --detach before
# committing code changes.

set -Eeuo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"

case "${1:-}" in
  --attach)
    DATA_DIR="${2:-}"
    if [[ -z "$DATA_DIR" || ! -d "$DATA_DIR" ]]; then
      echo "Usage: bash scripts/with-data.sh --attach <path/to/zqwy-data>" >&2
      exit 1
    fi
    DATA_DIR="$(cd -- "$DATA_DIR" && pwd)"
    if [[ ! -d "$DATA_DIR/src" ]]; then
      echo "Error: $DATA_DIR has no src/ directory (is this the data repository?)." >&2
      exit 1
    fi
    if [[ -e "$ROOT/src" || -L "$ROOT/src" ]]; then
      echo "Error: $ROOT/src already exists. Run --detach first." >&2
      exit 1
    fi

    ln -s "$DATA_DIR/src" "$ROOT/src"
    echo "Attached src/ → $DATA_DIR/src"

    for file in "$ROOT"/dev/data/*.json; do
      name="$(basename -- "$file")"
      if [[ -f "$DATA_DIR/dev/data/$name" ]]; then
        cp -a -- "$DATA_DIR/dev/data/$name" "$file"
        echo "Data: dev/data/$name"
      fi
    done
    shopt -s nullglob
    for file in "$DATA_DIR"/dev/modules/wiki/zqwy/*.html; do
      cp -a -- "$file" "$ROOT/dev/modules/wiki/zqwy/"
    done
    if [[ -f "$DATA_DIR/dev/modules/wiki/tiddlywiki/index.html" ]]; then
      mkdir -p -- "$ROOT/dev/modules/wiki/tiddlywiki"
      cp -a -- "$DATA_DIR/dev/modules/wiki/tiddlywiki/index.html" "$ROOT/dev/modules/wiki/tiddlywiki/"
      echo "Data: dev/modules/wiki/tiddlywiki/index.html"
    fi

    # Generated game catalogs, charts, and cover cache.
    for file in \
      dev/modules/game/rhythm_catalog/data/catalog.js \
      dev/modules/game/rhythm_catalog/data/catalog.json \
      dev/modules/game/zqwy/js/tracks.generated.js \
      dev/modules/game/the_remaining_one/nine_sleeps/js/data.js \
      dev/modules/game/the_remaining_one/beat/js/charts.js \
      scripts/.covers-manifest.json
    do
      if [[ -f "$DATA_DIR/$file" ]]; then
        mkdir -p -- "$(dirname -- "$ROOT/$file")"
        cp -a -- "$DATA_DIR/$file" "$ROOT/$file"
        echo "Data: $file"
      fi
    done
    charts="$ROOT/dev/modules/game/rhythm_catalog/data/charts"
    if [[ -d "$DATA_DIR/dev/modules/game/rhythm_catalog/data/charts" ]]; then
      mkdir -p -- "$charts"
      rm -f -- "$charts"/*.json
      cp -a -- "$DATA_DIR"/dev/modules/game/rhythm_catalog/data/charts/*.json "$charts/" 2>/dev/null || true
      echo "Data: dev/modules/game/rhythm_catalog/data/charts/"
    fi
    echo
    echo "Data attached. Do not commit generated data, note pages"
    echo "or charts to the application repository; run --detach before committing."
    ;;

  --detach)
    if [[ -L "$ROOT/src" ]]; then
      rm -- "$ROOT/src"
      echo "Removed src/ symlink."
    elif [[ -d "$ROOT/src" ]]; then
      echo "Error: $ROOT/src is a regular directory, not a symlink. Not removing it." >&2
      exit 1
    fi
    find "$ROOT/dev/modules/wiki/zqwy" -maxdepth 1 -type f -name '*.html' ! -name 'index.html' -delete
    rm -rf -- "$ROOT/dev/modules/wiki/tiddlywiki"
    rm -f -- "$ROOT/dev/data/note-graph.json" "$ROOT/dev/data/wiki-dictionary.json"
    rm -f -- "$ROOT/dev/modules/game/rhythm_catalog/data/charts"/*.json
    # Restore tracked starter placeholder files from the git index.
    for path in \
      dev/data dev/modules/game dev/modules/wiki/zqwy/index.html scripts/.covers-manifest.json
    do
      git -C "$ROOT" checkout -- "$path" 2>/dev/null || true
    done
    echo "Restored empty starter data for the application."
    ;;

  *)
    echo "Usage: bash scripts/with-data.sh --attach <path/to/zqwy-data> | --detach" >&2
    exit 1
    ;;
esac

#!/usr/bin/env bash

# Локальное подключение приватного репозитория данных «zqwy data» к репозиторию
# приложения. В этом репозитории никогда не хранится личная data (src/ и
# сгенерированные из неё JSON/HTML), но разработку и сборку можно вести с
# данными, не копируя их в git приложения.
#
#   bash scripts/with-data.sh --attach /путь/к/zqwy-data
#   bash scripts/with-data.sh --detach
#
# После --attach сгенерированные данные (dev/data/*.json, страницы заметок,
# каталоги/чарты игр и scripts/.covers-manifest.json) перезаписываются данными:
# НЕ коммитите их в репозиторий приложения. Перед коммитом правок кода
# выполните --detach.

set -Eeuo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"

case "${1:-}" in
  --attach)
    DATA_DIR="${2:-}"
    if [[ -z "$DATA_DIR" || ! -d "$DATA_DIR" ]]; then
      echo "Использование: bash scripts/with-data.sh --attach <путь/к/zqwy-data>" >&2
      exit 1
    fi
    DATA_DIR="$(cd -- "$DATA_DIR" && pwd)"
    if [[ ! -d "$DATA_DIR/src" ]]; then
      echo "Ошибка: в $DATA_DIR нет каталога src/ (это не репозиторий данных?)." >&2
      exit 1
    fi
    if [[ -e "$ROOT/src" || -L "$ROOT/src" ]]; then
      echo "Ошибка: $ROOT/src уже существует. Сначала выполните --detach." >&2
      exit 1
    fi

    ln -s "$DATA_DIR/src" "$ROOT/src"
    echo "Подключён src/ → $DATA_DIR/src"

    for file in "$ROOT"/dev/data/*.json; do
      name="$(basename -- "$file")"
      if [[ -f "$DATA_DIR/dev/data/$name" ]]; then
        cp -a -- "$DATA_DIR/dev/data/$name" "$file"
        echo "Данные: dev/data/$name"
      fi
    done
    shopt -s nullglob
    for file in "$DATA_DIR"/dev/modules/wiki/zqwy/*.html; do
      cp -a -- "$file" "$ROOT/dev/modules/wiki/zqwy/"
    done
    if [[ -f "$DATA_DIR/dev/modules/wiki/tiddlywiki/index.html" ]]; then
      mkdir -p -- "$ROOT/dev/modules/wiki/tiddlywiki"
      cp -a -- "$DATA_DIR/dev/modules/wiki/tiddlywiki/index.html" "$ROOT/dev/modules/wiki/tiddlywiki/"
      echo "Данные: dev/modules/wiki/tiddlywiki/index.html"
    fi

    # Сгенерированные игровые каталоги, чарты и кэш обложек.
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
        echo "Данные: $file"
      fi
    done
    charts="$ROOT/dev/modules/game/rhythm_catalog/data/charts"
    if [[ -d "$DATA_DIR/dev/modules/game/rhythm_catalog/data/charts" ]]; then
      mkdir -p -- "$charts"
      rm -f -- "$charts"/*.json
      cp -a -- "$DATA_DIR"/dev/modules/game/rhythm_catalog/data/charts/*.json "$charts/" 2>/dev/null || true
      echo "Данные: dev/modules/game/rhythm_catalog/data/charts/"
    fi
    echo
    echo "Данные подключены. Не коммитьте сгенерированные данные, страницы заметок"
    echo "и чарты в репозиторий приложения; перед коммитом выполните --detach."
    ;;

  --detach)
    if [[ -L "$ROOT/src" ]]; then
      rm -- "$ROOT/src"
      echo "Отключён симлинк src/."
    elif [[ -d "$ROOT/src" ]]; then
      echo "Ошибка: $ROOT/src — обычная папка, а не симлинк. Не удаляю её." >&2
      exit 1
    fi
    find "$ROOT/dev/modules/wiki/zqwy" -maxdepth 1 -type f -name '*.html' ! -name 'index.html' -delete
    rm -rf -- "$ROOT/dev/modules/wiki/tiddlywiki"
    rm -f -- "$ROOT/dev/data/note-graph.json" "$ROOT/dev/data/wiki-dictionary.json"
    rm -f -- "$ROOT/dev/modules/game/rhythm_catalog/data/charts"/*.json
    # Восстанавливаем отслеживаемые стартовые заглушки из git-индекса.
    for path in \
      dev/data dev/modules/game dev/modules/wiki/zqwy/index.html scripts/.covers-manifest.json
    do
      git -C "$ROOT" checkout -- "$path" 2>/dev/null || true
    done
    echo "Восстановлены пустые стартовые данные приложения."
    ;;

  *)
    echo "Использование: bash scripts/with-data.sh --attach <путь/к/zqwy-data> | --detach" >&2
    exit 1
    ;;
esac

#!/usr/bin/env bash

set -Eeuo pipefail

# Vercel CI открывает stdout в неблокируемом режиме. При большом потоке
# логов (например, статистика минификации тысяч страниц) встроенные
# echo/printf получают EAGAIN и при set -e прерывают сборку. Возвращаем
# fd 1 в блокирующий режим: запись подождёт читателя вместо ошибки.
if command -v python3 >/dev/null 2>&1; then
    python3 -c 'import fcntl, os
flags = fcntl.fcntl(1, fcntl.F_GETFL)
if flags & os.O_NONBLOCK:
    fcntl.fcntl(1, fcntl.F_SETFL, flags & ~os.O_NONBLOCK)' 2>/dev/null || true
fi

# Директория, в которой находится этот скрипт
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"

# Корневая директория проекта
PROJECT_DIR="$(cd -- "$SCRIPT_DIR/.." && pwd)"

# Директории проекта
SRC_DIR="$PROJECT_DIR/dev"
DIST_DIR="$PROJECT_DIR/dist"

# Локальные npm-инструменты
BIN_DIR="$PROJECT_DIR/node_modules/.bin"

# Общие функции поиска и запуска минификаторов: тот же код используется
# отдельным этапом scripts/minify_dist.sh.
# shellcheck source=lib/minify-tools.sh
source "$SCRIPT_DIR/lib/minify-tools.sh"

TERSER="${TERSER:-$(resolve_tool terser terser bin/terser)}"
CLEANCSS="${CLEANCSS:-$(resolve_tool cleancss clean-css-cli bin/cleancss)}"
HTML_MINIFIER="${HTML_MINIFIER:-$(resolve_tool html-minifier-terser html-minifier-terser cli.js)}"

# Проверка исходной директории
if [[ ! -d "$SRC_DIR" ]]; then
    echo "Ошибка: директория с исходниками не найдена:"
    echo "  $SRC_DIR"
    exit 1
fi

# Проверка инструментов
missing=0
for name in TERSER CLEANCSS HTML_MINIFIER; do
    tool="${!name}"
    if [[ -z "$tool" || ! -f "$tool" ]]; then
        echo "Ошибка: инструмент не найден: ${name,,}"
        missing=1
    fi
done
if (( missing )); then
    echo
    echo "Выполните:"
    echo "  cd \"$PROJECT_DIR\""
    echo "  npm install"
    exit 1
fi

# BUILD_JOBS=1 отключает параллелизм (например, при нехватке памяти),
# BUILD_JOBS=0 или пусто — автоматически по числу доступных ядер.
# Переменная экспортируется: Node-генераторы (каталог музыки) и Python
# (обложки) используют тот же лимит, что и xargs для минификации.
if [[ -z "${BUILD_JOBS:-}" || "$BUILD_JOBS" == "0" ]]; then
    BUILD_JOBS="$(nproc 2>/dev/null || printf '1')"
fi
if [[ ! "$BUILD_JOBS" =~ ^[1-9][0-9]*$ ]]; then
    echo "Ошибка: BUILD_JOBS должно быть неотрицательным целым числом (0 = auto): $BUILD_JOBS"
    exit 1
fi
export BUILD_JOBS

echo "Проект:      $PROJECT_DIR"
echo "Исходники:   $SRC_DIR"
echo "Результат:   $DIST_DIR"
echo "Параллелизм: $BUILD_JOBS (BUILD_JOBS=0 — автоматически по числу ядер)"
echo

# Независимые генераторы запускаются фоновыми процессами: каждый использует
# своё ядро, пока остальные шаги заняты I/O. wait_background ждёт все процессы
# и возвращает 1, если упал хотя бы один; set -e тогда останавливает сборку, но
# остальные шаги успевают завершиться и не оставляют частично собранных данных.
parallel_pids=()
start_background() {
    "$@" &
    parallel_pids+=("$!")
}
wait_background() {
    local status=0
    local pid
    for pid in "${parallel_pids[@]}"; do
        wait "$pid" || status=1
    done
    parallel_pids=()
    return "$status"
}

# Обложки — генерируются только при сборке, если указаны оригиналы (путь не хранится в приложении после сборки).
# Укажите каталог оригиналов: export COVERS_ORIGINALS=/путь/к/оригиналам_обложек
if [[ -f "$PROJECT_DIR/scripts/build_covers.py" ]]; then
    if [[ -n "${COVERS_ORIGINALS:-}" ]]; then
        if [[ -d "$COVERS_ORIGINALS" ]]; then
            echo "Обновление обложек (WebP) из оригиналов: $COVERS_ORIGINALS"
            python3 "$PROJECT_DIR/scripts/build_covers.py" --originals "$COVERS_ORIGINALS" --jobs "$BUILD_JOBS"
            echo
        else
            echo "Предупреждение: COVERS_ORIGINALS задан, но каталог не найден: $COVERS_ORIGINALS (шаг пропущен)."
            echo "В приложении используются уже собранные .webp из src/covers (если они есть)."
            echo
        fi
    else
        echo "Пропуск генерации обложек: не задан COVERS_ORIGINALS (путь к оригиналам указывается только при сборке)."
        echo "В сборку попадают готовые файлы из src/covers/, если они присутствуют в репозитории/контексте."
        echo
    fi
fi

# Каталог музыки и версия сборки не зависят от заметок, поэтому запускаем их
# параллельно с генерацией wiki: пока build_wiki_notes.mjs обходит src/notes/,
# другие ядра собирают каталог треков и build-info.json.
# Если src/tracks нет (например, сборка без контекста с аудио), используем
# готовый dev/data/music-catalog.json.
if [[ -f "$PROJECT_DIR/scripts/build_music_catalog.mjs" ]]; then
    if [[ -d "$PROJECT_DIR/src/tracks" ]]; then
        echo "Обновление каталога музыки (параллельно)..."
        start_background node "$PROJECT_DIR/scripts/build_music_catalog.mjs"
    else
        echo "Пропуск каталога музыки: нет $PROJECT_DIR/src/tracks (используется готовый dev/data/music-catalog.json)."
    fi
fi

# Версия сборки показывается в панели настроек. Генерируем её до копирования
# исходников, чтобы dist/data/build-info.json всегда соответствовал сборке.
if [[ -f "$PROJECT_DIR/scripts/build_version.mjs" ]]; then
    echo "Обновление информации о сборке (параллельно)..."
    start_background node "$PROJECT_DIR/scripts/build_version.mjs"
fi

# Заметки из src/notes/ — источник для режима wiki/zqwy. TXT и текстовые файлы
# без расширения нормализуются в .md внутри генератора. Если src/notes нет,
# оставляем готовые файлы в dev/. Запускается в основном процессе: следующий
# блок (TiddlyWiki, граф, индекс) зависит от его результата.
if [[ -f "$PROJECT_DIR/scripts/build_wiki_notes.mjs" ]]; then
    if [[ -d "$PROJECT_DIR/src/notes" ]]; then
        echo "Обновление заметок wiki (zqwy)..."
        node "$PROJECT_DIR/scripts/build_wiki_notes.mjs"
    else
        echo "Пропуск заметок wiki: нет $PROJECT_DIR/src/notes (используются готовые dev/modules/wiki/zqwy и dev/data/wiki-notes.json)."
    fi
fi

# Ждём каталог музыки и build-info.json: без них индекс поиска и последующая
# копия dev/ будут неполными.
wait_background
echo

# После заметок TiddlyWiki, проверка графа и поисковый индекс независимы:
#   - TiddlyWiki пишет dev/modules/wiki/tiddlywiki/;
#   - verify_graph читает dev/data/note-graph.json;
#   - search_index читает dev/data/wiki-notes.json и music-catalog.json.
if [[ -f "$PROJECT_DIR/scripts/build_tiddlywiki.mjs" && "${SKIP_TIDDLYWIKI:-0}" != "1" && -d "$PROJECT_DIR/src/notes" ]]; then
    echo "Обновление TiddlyWiki (заметки → tiddlers, параллельно)..."
    start_background node "$PROJECT_DIR/scripts/build_tiddlywiki.mjs"
else
    echo "Пропуск TiddlyWiki: SKIP_TIDDLYWIKI=1, генератор не найден или нет src/notes (режим без данных)."
fi

# Vendored libraries must have manifest metadata (version/license/source/checksum).
if [[ -f "$PROJECT_DIR/scripts/verify_vendor.mjs" ]]; then
    echo "Проверка vendored-библиотек (параллельно)..."
    start_background node "$PROJECT_DIR/scripts/verify_vendor.mjs" "$PROJECT_DIR"
fi

# README and package.json must remain in sync before creating dist/.
if [[ -f "$PROJECT_DIR/scripts/verify_docs.mjs" ]]; then
    echo "Проверка README и package.json (параллельно)..."
    start_background node "$PROJECT_DIR/scripts/verify_docs.mjs"
fi

# Граф заметок строится генератором заметок (dev/data/note-graph.json).
# Проверяем сразу, чтобы сборка не продолжалась с пустыми/битыми данными.
if [[ -f "$PROJECT_DIR/scripts/verify_graph.mjs" && -d "$PROJECT_DIR/src/notes" ]]; then
    echo "Проверка данных графа заметок (параллельно)..."
    start_background node "$PROJECT_DIR/scripts/verify_graph.mjs" dev "$PROJECT_DIR"
else
    echo "Пропуск проверки графа заметок: нет src/notes (режим без данных)."
fi

# Индекс поиска зависит и от ссылок, и от свежего каталога музыки.
if [[ -f "$PROJECT_DIR/scripts/build_search_index.mjs" ]]; then
    echo "Обновление индекса поиска (параллельно)..."
    start_background node "$PROJECT_DIR/scripts/build_search_index.mjs"
fi

# Проверяем, какие адреса Bandcamp реально существуют, чтобы отключить
# закладки невыгруженных релизов. Без сети скрипт сохраняет прежний статус
# и не прерывает сборку; SKIP_BANDCAMP_STATUS=1 отключает шаг полностью.
if [[ -f "$PROJECT_DIR/scripts/build_bandcamp_status.mjs" && "${SKIP_BANDCAMP_STATUS:-0}" != "1" ]]; then
    echo "Проверка доступности релизов Bandcamp (параллельно)..."
    start_background node "$PROJECT_DIR/scripts/build_bandcamp_status.mjs"
fi

# Статус песен SoundClick (аналогично Bandcamp). При ответе WAF/Turnstile или
# отсутствии сети ранее подтверждённые адреса сохраняются; сборку шаг не роняет.
# SKIP_SOUNDCLICK_STATUS=1 отключает проверку.
if [[ -f "$PROJECT_DIR/scripts/build_soundclick_status.mjs" && "${SKIP_SOUNDCLICK_STATUS:-0}" != "1" ]]; then
    echo "Проверка доступности треков SoundClick (параллельно)..."
    start_background node "$PROJECT_DIR/scripts/build_soundclick_status.mjs"
fi

wait_background
echo

echo "Очистка директории сборки..."
# Не удаляем сам каталог dist/: он часто смонтирован в Docker-контейнер
# (./dist:/app/dist). Пересоздание каталога ломает bind mount, из-за чего
# после сборки приходится пересоздавать контейнер. Очищаем только содержимое.
mkdir -p -- "$DIST_DIR"
find "$DIST_DIR" -mindepth 1 -delete 2>/dev/null || true
# На некоторых ФС/маунтах старые каталоги нельзя удалить на месте, хотя их можно
# переименовать. Выносим их за пределы dist/, чтобы сборка не падала и чтобы
# не расклеивать сам каталог dist/ (он может быть смонтирован в контейнер).
if [[ -n "$(find "$DIST_DIR" -mindepth 1 -maxdepth 1 -print -quit)" ]]; then
    stale_dir="$PROJECT_DIR/.dist-stale-$(date +%s)"
    mkdir -p -- "$stale_dir"
    echo "Предупреждение: часть dist/ не удалилась на месте, перенос в $stale_dir"
    for entry in "$DIST_DIR"/* "$DIST_DIR"/.[!.]* "$DIST_DIR"/..?*; do
        [[ -e "$entry" ]] || continue
        mv -- "$entry" "$stale_dir"/ || {
            echo "Ошибка: не удалось перенести $entry"
            exit 1
        }
    done
fi

echo "Копирование исходных файлов..."
cp -a -- "$SRC_DIR"/. "$DIST_DIR"/

# Структура dev/ повторяется в dist/ без изменений: модули остаются в
# dist/modules/<name>/, как и в исходниках, поэтому публичные адреса имеют
# вид /modules/music/, /modules/wiki/ и т.д. Так относительные пути внутри
# страниц совпадают в dev и в собранной версии.

# Редакторы заметок/ссылок живут только в scripts/devtools/ и подключаются
# dev-сервером на лету. Fail-closed: если их файлы/теги случайно окажутся в
# dev/, сборка должна прерваться, а не выложить инструменты правки в собранную версию.
if grep -R -I -q -e 'data-zqwy-dev-editor' -e '/__dev/notes-editor' -e 'notes-editor\.js' -e 'notes-editor\.css' "$DIST_DIR"; then
    echo "Ошибка: dev-редактор заметок попал в dist" >&2
    exit 1
fi
if grep -R -I -q -e 'data-zqwy-links-editor' -e '/__dev/links-editor' -e 'links-editor\.js' -e 'links-editor\.css' "$DIST_DIR"; then
    echo "Ошибка: dev-редактор ссылок попал в dist" >&2
    exit 1
fi

# Аудио и обложки должны быть доступны собранному сайту. Жёсткие ссылки
# позволяют не дублировать большой каталог src/ на диске (символьные ссылки
# здесь не используются). Если ссылки невозможны — обычное копирование.
if [[ -d "$PROJECT_DIR/src" ]]; then
    echo "Публикация src/ (жёсткие ссылки)..."
    # cp -al может прерваться на другой файловой системе, оставив частично
    # созданный dist/src. Если после этого вызвать cp -a с тем же адресом, он
    # скопирует src ВНУТРЬ dist/src и обложки окажутся по dist/src/src/covers —
    # отсюда все 404. Перед каждым вариантом удаляем приёмник.
    rm -rf -- "$DIST_DIR/src"
    if ! cp -al -- "$PROJECT_DIR/src" "$DIST_DIR/src" 2>/dev/null; then
        echo "  Жёсткие ссылки недоступны — копируем src/ обычным копированием."
        rm -rf -- "$DIST_DIR/src"
        cp -a -- "$PROJECT_DIR/src" "$DIST_DIR/src"
    fi
fi

# Локальные заметки bio/job (RU и все переводы) не должны попадать в сборку:
# cp -al создаёт жёсткие ссылки, удаление здесь не трогает исходники в src/.
for private_dir in "$DIST_DIR"/src/notes/*/bio/job; do
    if [[ -d "$private_dir" ]]; then
        echo "Исключаем локальные заметки: ${private_dir#"$DIST_DIR"/}"
        rm -rf -- "$private_dir"
    fi
done

# Netlify (и URL в браузере) отклоняют `#` и `?` в именах публикуемых файлов.
# Проверяем весь dist до публикации, чтобы деплой не падал на загрузке.
if find "$DIST_DIR" -name '*[#?]*' -print -quit | grep -q .; then
    echo "Ошибка: в dist есть файлы с # или ? в имени:" >&2
    find "$DIST_DIR" -name '*[#?]*' -print >&2
    exit 1
fi

# Tracks are served from dist/src/tracks (and /dev/src/tracks in dev-server).
# Nested games reference them with enough ../ segments to reach site-root src/.


echo
echo "Минификация файлов..."

# Статистика считается внутри этапа минификации и передаётся NUL-разделёнными
# полями: пути с пробелами и кириллицей не ломают разбор.
minify_stats_file="$(mktemp "${TMPDIR:-/tmp}/zqwy-minify-stats.XXXXXX")"
trap 'rm -f -- "$minify_stats_file"' EXIT
MINIFY_STATS_FILE="$minify_stats_file" \
DIST_DIR="$DIST_DIR" \
TERSER="$TERSER" CLEANCSS="$CLEANCSS" HTML_MINIFIER="$HTML_MINIFIER" \
bash "$SCRIPT_DIR/minify_dist.sh"

# Общая статистика строк
total_before_lines=0
total_after_lines=0
total_reduced_lines=0
processed_files=0

mapfile -d '' -t minify_stats < "$minify_stats_file"
for ((i = 0; i + 2 < ${#minify_stats[@]}; i += 3)); do
    relative_path="${minify_stats[i]}"
    before="${minify_stats[i+1]}"
    after="${minify_stats[i+2]}"
    reduced_lines=$((before - after))

    total_before_lines=$((total_before_lines + before))
    total_after_lines=$((total_after_lines + after))
    total_reduced_lines=$((total_reduced_lines + reduced_lines))
    processed_files=$((processed_files + 1))

    # В CI поток логов может быть неблокируемым: при переполнении буфера
    # printf может вернуть EAGAIN. Печать статистики не должна прерывать
    # сборку, поэтому ошибки записи в лог игнорируются.
    printf '      %s: строк %d → %d, уменьшено: %d\n' \
        "$relative_path" \
        "$before" \
        "$after" \
        "$reduced_lines" || true
done

# PWA-слой создаётся после минификации: service worker со списком precache
# и registration-теги в HTML (иначе минификатор может изменить разметку).
if [[ -f "$PROJECT_DIR/scripts/build_pwa.mjs" ]]; then
    echo || true
    echo "Генерация PWA-слоя..." || true
    node "$PROJECT_DIR/scripts/build_pwa.mjs"
fi

echo
echo "Сборка завершена успешно."
echo

echo "Статистика строк:"
echo "  Обработано файлов:     $processed_files"
echo "  Строк до минификации:  $total_before_lines"
echo "  Строк после:           $total_after_lines"
echo "  Уменьшено строк:       $total_reduced_lines"

if (( total_before_lines > 0 )); then
    reduction_percent=$(
        awk \
            -v before="$total_before_lines" \
            -v reduced="$total_reduced_lines" \
            'BEGIN {
                printf "%.2f", reduced / before * 100
            }'
    )

    echo "  Процент уменьшения:    ${reduction_percent}%"
fi

# Корневой index.html для GitHub Pages (Deploy from branch, folder / root).
# Пересобирается при каждой сборке, чтобы / вёл на актуальный dist/.
echo
echo "Генерация корневого index.html для GitHub Pages..."
cat > "$PROJECT_DIR/index.html" << 'HTML'
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>zqwy</title>
  <meta http-equiv="refresh" content="0; url=./dist/">
  <link rel="canonical" href="./dist/">
  <!-- PWA-теги и на корневой странице: Chrome Android должен видеть манифест
       и SW ещё до редиректа, иначе «Установить» не появляется. -->
  <link rel="manifest" href="./dist/manifest.webmanifest">
  <meta name="theme-color" content="#000000">
  <link rel="apple-touch-icon" href="./dist/src/icons/apple-touch-icon.png">
  <script type="module" src="./dist/scripts/pwa.js"></script>
  <script>location.replace("./dist/" + location.search + location.hash);</script>
</head>
<body>
  <p>Redirecting to <a href="./dist/">./dist/</a>...</p>
</body>
</html>
HTML

echo
echo "Готовый проект находится здесь:"
echo "  $DIST_DIR"

echo
echo "Размеры:"
du -sh -- "$SRC_DIR" "$DIST_DIR"

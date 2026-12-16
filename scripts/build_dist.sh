#!/usr/bin/env bash

set -Eeuo pipefail

# Директория, в которой находится этот скрипт
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"

# Корневая директория проекта
PROJECT_DIR="$(cd -- "$SCRIPT_DIR/.." && pwd)"

# Директории проекта
SRC_DIR="$PROJECT_DIR/dev"
DIST_DIR="$PROJECT_DIR/dist"

# Локальные npm-инструменты
BIN_DIR="$PROJECT_DIR/node_modules/.bin"

# На SMB-разделе символьные ссылки не поддерживаются, поэтому npm кладёт в .bin
# копии файлов пакетов вместо ссылок. Копия ломается: относительные require и
# import внутри неё считаются от .bin, а не от каталога пакета. Поэтому инструмент
# берём из пакета — там путь правильный, — а PATH используем как запасной вариант.
resolve_tool() {
    local bin_name="$1"
    local package_dir="$2"
    local entry="$3"
    local package_entry="$PROJECT_DIR/node_modules/$package_dir/$entry"

    if [[ -f "$package_entry" ]]; then
        printf '%s' "$package_entry"
    elif [[ -x "$BIN_DIR/$bin_name" ]]; then
        printf '%s' "$BIN_DIR/$bin_name"
    else
        command -v "$bin_name" 2>/dev/null || true
    fi
}

TERSER="$(resolve_tool terser terser bin/terser)"
CLEANCSS="$(resolve_tool cleancss clean-css-cli bin/cleancss)"
HTML_MINIFIER="$(resolve_tool html-minifier-terser html-minifier-terser cli.js)"

# Точки входа пакетов — JS-файлы; запускаем их через node, чтобы не зависеть
# от бита исполнения, который на SMB может потеряться.
run_js_tool() {
    local tool="$1"
    shift

    if [[ "$tool" == "$PROJECT_DIR"/node_modules/* || "$tool" == "$BIN_DIR"/* ]]; then
        node "$tool" "$@"
    else
        "$tool" "$@"
    fi
}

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
if [[ -f "$PROJECT_DIR/scripts/build_tiddlywiki.mjs" && "${SKIP_TIDDLYWIKI:-0}" != "1" ]]; then
    echo "Обновление TiddlyWiki (заметки → tiddlers, параллельно)..."
    start_background node "$PROJECT_DIR/scripts/build_tiddlywiki.mjs"
else
    echo "Пропуск TiddlyWiki: SKIP_TIDDLYWIKI=1 или генератор не найден."
fi

# Vendored libraries must have manifest metadata (version/license/source/checksum).
if [[ -f "$PROJECT_DIR/scripts/verify_vendor.mjs" ]]; then
    echo "Проверка vendored-библиотек (параллельно)..."
    start_background node "$PROJECT_DIR/scripts/verify_vendor.mjs" "$PROJECT_DIR"
fi

# Граф заметок строится генератором заметок (dev/data/note-graph.json).
# Проверяем сразу, чтобы сборка не продолжалась с пустыми/битыми данными.
if [[ -f "$PROJECT_DIR/scripts/verify_graph.mjs" ]]; then
    echo "Проверка данных графа заметок (параллельно)..."
    start_background node "$PROJECT_DIR/scripts/verify_graph.mjs" dev "$PROJECT_DIR"
fi

# Индекс поиска зависит и от ссылок, и от свежего каталога музыки.
if [[ -f "$PROJECT_DIR/scripts/build_search_index.mjs" ]]; then
    echo "Обновление индекса поиска (параллельно)..."
    start_background node "$PROJECT_DIR/scripts/build_search_index.mjs"
fi

wait_background
echo

echo "Очистка директории сборки..."
# Не удаляем сам каталог dist/: он часто смонтирован в Docker-контейнер
# (./dist:/app/dist). Пересоздание каталога ломает bind mount, из-за чего
# после сборки приходится пересоздавать контейнер. Очищаем только содержимое.
mkdir -p -- "$DIST_DIR"
find "$DIST_DIR" -mindepth 1 -delete 2>/dev/null || true
# На SMB некоторые старые каталоги нельзя удалить на месте, хотя их можно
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

# Редактор заметок живёт только в scripts/devtools/ и подключается dev-сервером на лету.
# Fail-closed: если его файлы/теги случайно окажутся в dev/, сборка должна
# прерваться, а не выложить инструменты правки в собранную версию.
if grep -R -I -q -e 'data-zqwy-dev-editor' -e '/__dev/notes-editor' -e 'notes-editor\.js' -e 'notes-editor\.css' "$DIST_DIR"; then
    echo "Ошибка: dev-редактор заметок попал в dist" >&2
    exit 1
fi

# Аудио и обложки должны быть доступны собранному сайту. На SMB работают
# жёсткие ссылки (символьные — нет), поэтому src/ публикуется ими: 546 МБ
# треков не дублируются на диске. Если ссылки невозможны — обычное копирование.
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

# Tracks are served from dist/src/tracks (and /dev/src/tracks in dev-server).
# Nested games reference them with enough ../ segments to reach site-root src/.


echo
echo "Минификация файлов..."

# Сначала полностью собираем список файлов.
# Это предотвращает захват stdin html-minifier-terser.
mapfile -d '' -t files < <(
    find "$DIST_DIR" \
        -type f \
        \( \
            -name '*.js' \
            -o -name '*.css' \
            -o -name '*.html' \
            -o -name '*.htm' \
        \) \
        -print0
)

# Список файлов, которые действительно минифицируются, и число строк до
# минификации. Статистику считаем отдельно от воркеров, чтобы вывод был
# детерминированным, а параллельные задачи не гонялись за общими счётчиками.
declare -a minify_files=()
declare -a before_lines=()

for file in "${files[@]}"; do
    relative_path="${file#"$DIST_DIR"/}"
    before_lines+=("$(wc -l < "$file")")

    # Игры — самостоятельные статические приложения. Минификация ломает
    # шаблонные строки, инлайн-скрипты и шейдеры, поэтому копируем их как есть.
    if [[ "$relative_path" == modules/game/* ]]; then
        echo "ПРОПУСК (игры): $relative_path"
        continue
    fi

    # TiddlyWiki — готовый одностраничник со встроенным JS и JSON-хранилищем
    # tiddlers. html-minifier-terser ломает его встроенные скрипты, поэтому
    # файл попадает в сборку без изменений.
    if [[ "$relative_path" == modules/wiki/tiddlywiki/* ]]; then
        echo "ПРОПУСК (TiddlyWiki): $relative_path"
        continue
    fi

    # Vendored libraries are pinned by dev/scripts/vendor/vendor-manifest.json
    # (sha256 + bytes). Already minified upstream files must be copied verbatim:
    # terser would change their checksums and invalidate the manifest.
    if [[ "$relative_path" == scripts/vendor/* ]]; then
        echo "ПРОПУСК (vendor): $relative_path"
        continue
    fi

    # Если файл пустой, оставляем его пустым
    if [[ ! -s "$file" ]]; then
        echo "ПУСТОЙ: $relative_path — пропуск минификации"
        continue
    fi

    minify_files+=("$file")
done

# SHA-256 без зависимости от конкретной утилиты: в Debian/Ubuntu есть
# sha256sum, в macOS — shasum. Используется и для ключей кэша, и для подписи
# инструментов.
hash_stdin() {
    if command -v sha256sum >/dev/null 2>&1; then
        sha256sum | cut -d ' ' -f 1
    else
        shasum -a 256 | cut -d ' ' -f 1
    fi
}

hash_file() {
    hash_stdin < "$1"
}

# Кэш минификации: ключ = SHA-256 содержимого файла + тип + подпись
# инструментов/флагов. Подпись меняется при обновлении package-lock.json,
# версии Node или MINIFY_CACHE_VERSION, поэтому старый результат не будет
# использован с другим минификатором. Кэш лежит в .cache/ (игнорируется git и
# .dockerignore); в Docker это BuildKit cache mount, в образ он не попадает.
MINIFY_CACHE="${MINIFY_CACHE:-1}"
MINIFY_CACHE_VERSION="2026-12-01.1"
MINIFY_CACHE_MAX_AGE_DAYS="${MINIFY_CACHE_MAX_AGE_DAYS:-30}"

compute_minify_cache_signature() {
    local lock_hash="no-package-lock"
    local node_version="unknown-node"

    if [[ -f "$PROJECT_DIR/package-lock.json" ]]; then
        lock_hash="$(hash_file "$PROJECT_DIR/package-lock.json")"
    fi
    node_version="$(node --version 2>/dev/null || printf 'unknown-node')"

    printf '%s\n%s\n%s\n' \
        "$MINIFY_CACHE_VERSION" \
        "$node_version" \
        "$lock_hash" \
        | hash_stdin
}

minify_cache_key() {
    local file="$1"
    local kind="$2"

    printf '%s\n%s\n' "$kind" "$(hash_file "$file")" | hash_stdin
}

# Любая ошибка кэша не должна ломать сборку: минификация — оптимизация, а не
# источник истины. При сбое просто минифицируем файл заново.
minify_cache_store() {
    local source="$1"
    local cache_path="$2"
    local cache_dir="${cache_path%/*}"
    local cache_tmp="${cache_path}.tmp.$$"

    if ! mkdir -p -- "$cache_dir" 2>/dev/null; then
        return 0
    fi
    if cp -- "$source" "$cache_tmp" 2>/dev/null && mv -- "$cache_tmp" "$cache_path" 2>/dev/null; then
        return 0
    fi
    rm -f -- "$cache_tmp" 2>/dev/null || true
    return 0
}

# Один файл обрабатывает отдельный Node-процесс. xargs -P запускает столько
# воркеров, сколько ядер доступно: минификаторы CPU-bound и не используют
# несколько потоков внутри одного процесса.
minify_one() {
    local file="$1"
    local relative_path="${file#"$DIST_DIR"/}"
    local temporary_file="${file}.min.tmp"
    local kind=""
    local cache_path=""
    local cache_hit=0

    # На случай старого временного файла
    rm -f -- "$temporary_file"

    case "$file" in
        *.js) kind="js" ;;
        *.css) kind="css" ;;
        *.html|*.htm) kind="html" ;;
    esac

    if [[ "$MINIFY_CACHE" != "0" && -n "$kind" ]]; then
        cache_path="$MINIFY_CACHE_ROOT/$kind/$(minify_cache_key "$file" "$kind").$kind"
        if [[ -s "$cache_path" ]]; then
            if cp -- "$cache_path" "$temporary_file" 2>/dev/null; then
                # Отмечаем использование, чтобы очистка старых записей не
                # удаляла файл, который регулярно берут из кэша.
                touch -- "$cache_path" 2>/dev/null || true
                cache_hit=1
            fi
        fi
    fi

    if (( cache_hit )); then
        printf 'КЭШ %-4s %s\n' "$(printf '%s' "$kind" | tr '[:lower:]' '[:upper:]')" "$relative_path"
    else
        case "$file" in
            *.js)
                printf 'JS:   %s\n' "$relative_path"

                run_js_tool "$TERSER" \
                    "$file" \
                    --compress \
                    --mangle \
                    --format comments=false \
                    --output "$temporary_file"
                ;;

            *.css)
                printf 'CSS:  %s\n' "$relative_path"

                run_js_tool "$CLEANCSS" \
                    -O2 \
                    -o "$temporary_file" \
                    "$file"
                ;;

            *.html|*.htm)
                printf 'HTML: %s\n' "$relative_path"

                run_js_tool "$HTML_MINIFIER" \
                    --collapse-whitespace \
                    --remove-comments \
                    --remove-redundant-attributes \
                    --remove-empty-attributes \
                    --use-short-doctype \
                    "$file" \
                    -o "$temporary_file"
                ;;
        esac
    fi

    # Минификатор не должен создавать пустой файл из непустого исходника
    if [[ ! -s "$temporary_file" ]]; then
        echo
        echo "Ошибка: временный файл не создан или пуст:" >&2
        echo "  $temporary_file" >&2
        echo >&2
        echo "Исходный файл:" >&2
        echo "  $file" >&2

        rm -f -- "$temporary_file"
        return 1
    fi

    if (( ! cache_hit )) && [[ "$MINIFY_CACHE" != "0" && -n "$cache_path" ]]; then
        minify_cache_store "$temporary_file" "$cache_path"
    fi

    # Заменяем исходный файл минифицированным
    mv -- "$temporary_file" "$file"
}

echo "Параллельность минификации: $BUILD_JOBS"

MINIFY_CACHE_ROOT=""
MINIFY_CACHE_BASE="${MINIFY_CACHE_DIR:-$PROJECT_DIR/.cache/minify}"
if [[ "$MINIFY_CACHE" != "0" ]]; then
    minify_signature="$(compute_minify_cache_signature)"
    MINIFY_CACHE_ROOT="$MINIFY_CACHE_BASE/${minify_signature:0:16}"
    if mkdir -p -- "$MINIFY_CACHE_ROOT" 2>/dev/null; then
        echo "Кэш минификации: $MINIFY_CACHE_ROOT"
    else
        echo "Предупреждение: не удалось создать кэш минификации — работаем без него."
        MINIFY_CACHE="0"
        MINIFY_CACHE_ROOT=""
    fi
else
    echo "Кэш минификации отключён (MINIFY_CACHE=0)."
fi

export -f minify_one run_js_tool hash_stdin hash_file minify_cache_key minify_cache_store
export DIST_DIR PROJECT_DIR BIN_DIR TERSER CLEANCSS HTML_MINIFIER
export MINIFY_CACHE MINIFY_CACHE_ROOT

# -r: не запускать xargs на пустом списке; -0: paths с пробелами и кириллицей.
printf '%s\0' "${minify_files[@]}" | xargs -0 -r -n 1 -P "$BUILD_JOBS" bash -c 'minify_one "$1"' _

# Кэш не должен расти бесконечно: записи, которые не использовались дольше
# MINIFY_CACHE_MAX_AGE_DAYS, удаляются. В Docker это делает BuildKit cache
# mount, но локальные сборки тоже нужно ограничивать.
if [[ "$MINIFY_CACHE" != "0" && -d "$MINIFY_CACHE_BASE" ]]; then
    if [[ "$MINIFY_CACHE_MAX_AGE_DAYS" =~ ^[0-9]+$ ]] && (( MINIFY_CACHE_MAX_AGE_DAYS > 0 )); then
        find "$MINIFY_CACHE_BASE" -type f -mtime +"$MINIFY_CACHE_MAX_AGE_DAYS" -delete 2>/dev/null || true
        find "$MINIFY_CACHE_BASE" -mindepth 1 -type d -empty -delete 2>/dev/null || true
    else
        echo "Предупреждение: MINIFY_CACHE_MAX_AGE_DAYS должно быть неотрицательным целым числом — очистка кэша пропущена."
    fi
fi

# Общая статистика строк
total_before_lines=0
total_after_lines=0
total_reduced_lines=0
processed_files=0

for i in "${!files[@]}"; do
    file="${files[$i]}"
    relative_path="${file#"$DIST_DIR"/}"
    before="${before_lines[$i]}"
    after=$(wc -l < "$file")
    reduced_lines=$((before - after))

    total_before_lines=$((total_before_lines + before))
    total_after_lines=$((total_after_lines + after))
    total_reduced_lines=$((total_reduced_lines + reduced_lines))
    processed_files=$((processed_files + 1))

    printf '      %s: строк %d → %d, уменьшено: %d\n' \
        "$relative_path" \
        "$before" \
        "$after" \
        "$reduced_lines"
done

# PWA-слой создаётся после минификации: service worker со списком precache
# и registration-теги в HTML (иначе минификатор может изменить разметку).
if [[ -f "$PROJECT_DIR/scripts/build_pwa.mjs" ]]; then
    echo
    echo "Генерация PWA-слоя..."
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
<html lang="ru">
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

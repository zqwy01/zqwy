#!/usr/bin/env bash

# Обязательный этап сборки: минификация dist/.
#
# Вызывается build_dist.sh, но может запускаться отдельно (в том числе тестами)
# с DIST_DIR и переопределёнными путями к минификаторам. Любая ошибка воркера,
# пустой или невалидный output останавливает этап с ненулевым кодом; исходный
# файл заменяется только после успешной валидации временного output.

set -Eeuo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd -- "$SCRIPT_DIR/.." && pwd)"
BIN_DIR="$PROJECT_DIR/node_modules/.bin"
DIST_DIR="${DIST_DIR:-$PROJECT_DIR/dist}"

# shellcheck source=lib/minify-tools.sh
source "$SCRIPT_DIR/lib/minify-tools.sh"

if [[ ! -d "$DIST_DIR" ]]; then
    echo "Ошибка: директория сборки не найдена: $DIST_DIR" >&2
    exit 1
fi

# Пути к инструментам можно переопределить извне — это используется тестами
# сбоя минификаторов и не меняет нормальную сборку.
TERSER="${TERSER:-$(resolve_tool terser terser bin/terser)}"
CLEANCSS="${CLEANCSS:-$(resolve_tool cleancss clean-css-cli bin/cleancss)}"
HTML_MINIFIER="${HTML_MINIFIER:-$(resolve_tool html-minifier-terser html-minifier-terser cli.js)}"
MINIFY_VALIDATOR="$SCRIPT_DIR/lib/validate-minified.mjs"

missing=0
for name in TERSER CLEANCSS HTML_MINIFIER; do
    tool="${!name}"
    if [[ -z "$tool" || ! -f "$tool" ]]; then
        echo "Ошибка: инструмент минификации не найден: ${name,,} ($tool)" >&2
        missing=1
    fi
done
if (( missing )); then
    echo
    echo "Выполните:" >&2
    echo "  cd \"$PROJECT_DIR\"" >&2
    echo "  npm install" >&2
    exit 1
fi
if [[ ! -f "$MINIFY_VALIDATOR" ]]; then
    echo "Ошибка: валидатор минификации не найден: $MINIFY_VALIDATOR" >&2
    exit 1
fi

# BUILD_JOBS=1 — последовательный режим, 0/пусто — по числу ядер.
BUILD_JOBS="${BUILD_JOBS:-0}"
if [[ "$BUILD_JOBS" == "0" ]]; then
    BUILD_JOBS="$(nproc 2>/dev/null || printf '1')"
fi
if [[ ! "$BUILD_JOBS" =~ ^[1-9][0-9]*$ ]]; then
    echo "Ошибка: BUILD_JOBS должно быть неотрицательным целым числом (0 = auto): $BUILD_JOBS" >&2
    exit 1
fi
export BUILD_JOBS DIST_DIR PROJECT_DIR BIN_DIR
export TERSER CLEANCSS HTML_MINIFIER MINIFY_VALIDATOR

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
declare -a relative_paths=()
declare -a before_lines=()

for file in "${files[@]}"; do
    relative_path="${file#"$DIST_DIR"/}"
    relative_paths+=("$relative_path")
    before_lines+=("$(wc -l < "$file")")

    # Игры — самостоятельные статические приложения. Минификация ломает
    # шаблонные строки, инлайн-скрипты и шейдеры, поэтому копируем их как есть.
    if [[ "$relative_path" == modules/game/* ]]; then
        echo "ПРОПУСК (игры): $relative_path" || true
        continue
    fi

    # TiddlyWiki — готовый одностраничник со встроенным JS и JSON-хранилищем
    # tiddlers. html-minifier-terser ломает его встроенные скрипты, поэтому
    # файл попадает в сборку без изменений.
    if [[ "$relative_path" == modules/wiki/tiddlywiki/* ]]; then
        echo "ПРОПУСК (TiddlyWiki): $relative_path" || true
        continue
    fi

    # Vendored libraries are pinned by dev/scripts/vendor/vendor-manifest.json
    # (sha256 + bytes). Already minified upstream files must be copied verbatim:
    # terser would change their checksums and invalidate the manifest.
    if [[ "$relative_path" == scripts/vendor/* ]]; then
        echo "ПРОПУСК (vendor): $relative_path" || true
        continue
    fi

    # Если файл пустой, оставляем его пустым
    if [[ ! -s "$file" ]]; then
        echo "ПУСТОЙ: $relative_path — пропуск минификации" || true
        continue
    fi

    minify_files+=("$file")
done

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

# Любая ошибка записи кэша не должна ломать сборку: кэш — оптимизация, а не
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

tool_for_kind() {
    case "$1" in
        js) printf 'terser' ;;
        css) printf 'clean-css' ;;
        html) printf 'html-minifier-terser' ;;
    esac
}

print_minify_error() {
    local tool="$1"
    local tool_path="$2"
    local file="$3"
    local relative_path="$4"
    local reason="$5"

    {
        printf '\nОшибка минификации [%s]: %s\n' "$tool" "$relative_path"
        printf '  файл: %s\n' "$file"
        printf '  инструмент: %s (%s)\n' "$tool" "$tool_path"
        printf '  причина: %s\n' "$reason"
        printf '  исходный файл не изменён.\n'
    } >&2
}

run_minifier() {
    local kind="$1"
    local file="$2"
    local output="$3"

    case "$kind" in
        js)
            run_js_tool "$TERSER" \
                "$file" \
                --compress \
                --mangle \
                --format comments=false \
                --output "$output"
            ;;

        css)
            run_js_tool "$CLEANCSS" \
                -O2 \
                -o "$output" \
                "$file"
            ;;

        html)
            run_js_tool "$HTML_MINIFIER" \
                --collapse-whitespace \
                --remove-comments \
                --remove-redundant-attributes \
                --remove-empty-attributes \
                --use-short-doctype \
                "$file" \
                -o "$output"
            ;;
    esac
}

run_validator() {
    local output="$1"
    local kind="$2"
    local source="$3"
    local tool="$4"

    node "$MINIFY_VALIDATOR" \
        --kind "$kind" \
        --file "$output" \
        --source "$source" \
        --tool "$tool"
}

# Один файл обрабатывает отдельный Node-процесс. xargs -P запускает столько
# воркеров, сколько ядер доступно: минификаторы CPU-bound и не используют
# несколько потоков внутри одного процесса.
minify_one() {
    local file="$1"
    local relative_path="${file#"$DIST_DIR"/}"
    local temporary_file="${file}.min.tmp"
    local kind=""
    local tool_name=""
    local tool_path=""
    local cache_path=""
    local cache_hit=0
    local tool_status=0
    local validation_message=""

    # Если воркер убит signal или падает раньше явной проверки, временный файл
    # не должен остаться рядом с исходником.
    MINIFY_TEMP_FILE="$temporary_file"
    trap 'rm -f -- "$MINIFY_TEMP_FILE"' EXIT
    rm -f -- "$temporary_file"

    case "$file" in
        *.js)
            kind="js"
            tool_name="terser"
            tool_path="$TERSER"
            ;;
        *.css)
            kind="css"
            tool_name="clean-css"
            tool_path="$CLEANCSS"
            ;;
        *.html|*.htm)
            kind="html"
            tool_name="html-minifier-terser"
            tool_path="$HTML_MINIFIER"
            ;;
        *)
            print_minify_error "минификатор" "" "$file" "$relative_path" "неизвестный тип файла"
            return 1
            ;;
    esac

    if [[ "$MINIFY_CACHE" != "0" ]]; then
        cache_path="$MINIFY_CACHE_ROOT/$kind/$(minify_cache_key "$file" "$kind").$kind"
        if [[ -s "$cache_path" ]] && cp -- "$cache_path" "$temporary_file" 2>/dev/null; then
            if validation_message="$(run_validator "$temporary_file" "$kind" "$file" "$tool_name" 2>&1)"; then
                # Отмечаем использование, чтобы очистка старых записей не
                # удаляла файл, который регулярно берут из кэша.
                touch -- "$cache_path" 2>/dev/null || true
                cache_hit=1
                printf 'КЭШ %-4s %s\n' "$(printf '%s' "$kind" | tr '[:lower:]' '[:upper:]')" "$relative_path" || true
            else
                # Повреждённый кэш не должен ни заменять исходник, ни ломать
                # сборку: отбрасываем его и минифицируем файл заново.
                printf 'Повреждённый кэш [%s]: %s — повторная минификация.\n' \
                    "$tool_name" "$relative_path" >&2
                printf '  %s\n' "$validation_message" >&2
                rm -f -- "$temporary_file"
            fi
        fi
    fi

    if (( ! cache_hit )); then
        case "$kind" in
            js) printf 'JS:   %s\n' "$relative_path" || true ;;
            css) printf 'CSS:  %s\n' "$relative_path" || true ;;
            html) printf 'HTML: %s\n' "$relative_path" || true ;;
        esac

        # if не даёт set -e прервать воркер до того, как мы напечатаем
        # точное имя файла и инструмента.
        if run_minifier "$kind" "$file" "$temporary_file"; then
            tool_status=0
        else
            tool_status=$?
        fi
        if (( tool_status != 0 )); then
            print_minify_error "$tool_name" "$tool_path" "$file" "$relative_path" \
                "минификатор завершился с кодом $tool_status"
            return "$tool_status"
        fi
    fi

    # Минификатор не должен создавать пустой файл из непустого исходника.
    if [[ ! -s "$temporary_file" ]]; then
        print_minify_error "$tool_name" "$tool_path" "$file" "$relative_path" \
            "создан пустой output из непустого исходника"
        return 1
    fi

    # Валидируем именно временный файл: до замены исходника и после чтения кэша.
    if validation_message="$(run_validator "$temporary_file" "$kind" "$file" "$tool_name" 2>&1)"; then
        :
    else
        print_minify_error "$tool_name" "$tool_path" "$file" "$relative_path" \
            "output не прошёл валидацию: $validation_message"
        return 1
    fi

    if (( ! cache_hit )) && [[ "$MINIFY_CACHE" != "0" && -n "$cache_path" ]]; then
        minify_cache_store "$temporary_file" "$cache_path"
    fi

    # Заменяем исходный файл только валидированным непустым output.
    if ! mv -- "$temporary_file" "$file"; then
        print_minify_error "$tool_name" "$tool_path" "$file" "$relative_path" \
            "не удалось заменить исходный файл минифицированным"
        return 1
    fi
    return 0
}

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
export -f tool_for_kind print_minify_error run_minifier run_validator
export MINIFY_CACHE MINIFY_CACHE_BASE MINIFY_CACHE_ROOT

# -r: не запускать xargs на пустом списке; -0: paths с пробелами и кириллицей.
# xargs дожидается всех воркеров и возвращает 123, если любой из них упал;
# -n 1 гарантирует, что каждый вызов обрабатывает ровно один файл.
minify_status=0
printf '%s\0' "${minify_files[@]}" | xargs -0 -r -n 1 -P "$BUILD_JOBS" \
    bash -c 'set -Eeuo pipefail; minify_one "$1"' _ || minify_status=$?

if (( minify_status != 0 )); then
    echo "Ошибка: этап минификации завершился с кодом $minify_status; сборка остановлена." >&2
    exit "$minify_status"
fi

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

# Передаём статистику вызывающему сборщику NUL-разделёнными полями, чтобы
# пути с пробелами и кириллицей не ломали разбор.
stats_file="${MINIFY_STATS_FILE:-}"
if [[ -n "$stats_file" ]]; then
    stats_tmp="${stats_file}.tmp.$$"
    : > "$stats_tmp"
    for i in "${!files[@]}"; do
        after="$(wc -l < "${files[$i]}")"
        printf '%s\0%s\0%s\0' "${relative_paths[$i]}" "${before_lines[$i]}" "$after" >> "$stats_tmp"
    done
    mv -- "$stats_tmp" "$stats_file"
fi

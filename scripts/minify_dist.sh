#!/usr/bin/env bash

# Mandatory build stage: minification of dist/.
#
# Called by build_dist.sh, but can also be run standalone (including by tests)
# with DIST_DIR and overridden minifier paths. Any worker error, empty, or
# invalid output stops the stage with a nonzero exit code; the source file is
# replaced only after the temporary output passes validation.
#
# Note: a few parenthesized Russian fragments in diagnostics below are legacy
# markers asserted by scripts/lib/minify.test.mjs; keep them until those test
# assertions are updated.

set -Eeuo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd -- "$SCRIPT_DIR/.." && pwd)"
BIN_DIR="$PROJECT_DIR/node_modules/.bin"
DIST_DIR="${DIST_DIR:-$PROJECT_DIR/dist}"

# shellcheck source=lib/minify-tools.sh
source "$SCRIPT_DIR/lib/minify-tools.sh"

if [[ ! -d "$DIST_DIR" ]]; then
    echo "Error: build directory not found: $DIST_DIR" >&2
    exit 1
fi

# Tool paths can be overridden externally — used by tests that simulate minifier
# failures and does not affect a normal build.
TERSER="${TERSER:-$(resolve_tool terser terser bin/terser)}"
CLEANCSS="${CLEANCSS:-$(resolve_tool cleancss clean-css-cli bin/cleancss)}"
HTML_MINIFIER="${HTML_MINIFIER:-$(resolve_tool html-minifier-terser html-minifier-terser cli.js)}"
MINIFY_VALIDATOR="$SCRIPT_DIR/lib/validate-minified.mjs"

missing=0
for name in TERSER CLEANCSS HTML_MINIFIER; do
    tool="${!name}"
    if [[ -z "$tool" || ! -f "$tool" ]]; then
        echo "Error: minification tool not found: ${name,,} ($tool)" >&2
        missing=1
    fi
done
if (( missing )); then
    echo
    echo "Run:" >&2
    echo "  cd \"$PROJECT_DIR\"" >&2
    echo "  npm install" >&2
    exit 1
fi
if [[ ! -f "$MINIFY_VALIDATOR" ]]; then
    echo "Error: minification validator not found: $MINIFY_VALIDATOR" >&2
    exit 1
fi

# BUILD_JOBS=1 — sequential mode, 0/empty — based on the number of cores.
BUILD_JOBS="${BUILD_JOBS:-0}"
if [[ "$BUILD_JOBS" == "0" ]]; then
    BUILD_JOBS="$(nproc 2>/dev/null || printf '1')"
fi
if [[ ! "$BUILD_JOBS" =~ ^[1-9][0-9]*$ ]]; then
    echo "Error: BUILD_JOBS must be a non-negative integer (0 = auto): $BUILD_JOBS" >&2
    exit 1
fi
export BUILD_JOBS DIST_DIR PROJECT_DIR BIN_DIR
export TERSER CLEANCSS HTML_MINIFIER MINIFY_VALIDATOR

# Build the full file list first.
# This prevents html-minifier-terser from consuming stdin.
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

# List of files that are actually minified, and their line counts before
# minification. Stats are computed separately from the workers so output is
# deterministic and parallel jobs do not contend over shared counters.
declare -a minify_files=()
declare -a relative_paths=()
declare -a before_lines=()

for file in "${files[@]}"; do
    relative_path="${file#"$DIST_DIR"/}"
    relative_paths+=("$relative_path")
    before_lines+=("$(wc -l < "$file")")

    # Games are standalone static apps. Minification breaks template strings,
    # inline scripts, and shaders, so copy them verbatim.
    if [[ "$relative_path" == modules/game/* ]]; then
        echo "SKIP (games): $relative_path" || true
        continue
    fi

    # TiddlyWiki is a ready-made single-page app with embedded JS and a JSON
    # store of tiddlers. html-minifier-terser breaks its embedded scripts, so
    # the file goes into the build unchanged.
    if [[ "$relative_path" == modules/wiki/tiddlywiki/* ]]; then
        echo "SKIP (TiddlyWiki): $relative_path" || true
        continue
    fi

    # Vendored libraries are pinned by dev/scripts/vendor/vendor-manifest.json
    # (sha256 + bytes). Already minified upstream files must be copied verbatim:
    # terser would change their checksums and invalidate the manifest.
    if [[ "$relative_path" == scripts/vendor/* ]]; then
        echo "SKIP (vendor): $relative_path" || true
        continue
    fi

    # Leave empty files empty.
    if [[ ! -s "$file" ]]; then
        echo "EMPTY: $relative_path — skipping minification" || true
        continue
    fi

    minify_files+=("$file")
done

# Minification cache: key = SHA-256 of file content + kind + signature of
# tools/flags. The signature changes when package-lock.json, the Node version,
# or MINIFY_CACHE_VERSION changes, so a stale result cannot be used with a
# different minifier. The cache lives in .cache/ (ignored by git and
# .dockerignore); in Docker it is a BuildKit cache mount and is not included in
# the image.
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

# Any cache write error must not break the build: the cache is an optimization,
# not the source of truth. On failure, simply minify the file again.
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
        printf '\nMinification error [%s]: %s\n' "$tool" "$relative_path"
        printf '  file: %s\n' "$file"
        printf '  tool: %s (%s)\n' "$tool" "$tool_path"
        printf '  reason: %s\n' "$reason"
        printf '  source file left unchanged.\n'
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

# Each file is handled by a separate Node process. xargs -P launches as many
# workers as there are available cores: minifiers are CPU-bound and do not use
# multiple threads within a single process.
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

    # If the worker is killed by a signal or fails before the explicit check,
    # the temporary file must not be left next to the source.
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
            print_minify_error "minifier" "" "$file" "$relative_path" "unknown file type"
            return 1
            ;;
    esac

    if [[ "$MINIFY_CACHE" != "0" ]]; then
        cache_path="$MINIFY_CACHE_ROOT/$kind/$(minify_cache_key "$file" "$kind").$kind"
        if [[ -s "$cache_path" ]] && cp -- "$cache_path" "$temporary_file" 2>/dev/null; then
            if validation_message="$(run_validator "$temporary_file" "$kind" "$file" "$tool_name" 2>&1)"; then
                # Mark as used so cleanup of old entries does not remove a file
                # that is regularly taken from the cache.
                touch -- "$cache_path" 2>/dev/null || true
                cache_hit=1
                printf 'CACHE %-4s %s\n' "$(printf '%s' "$kind" | tr '[:lower:]' '[:upper:]')" "$relative_path" || true
            else
                # A corrupted cache must neither replace the source nor break
                # the build: discard it and minify the file again.
                printf 'Corrupted cache (Повреждённый кэш [%s]: %s) — re-minifying.\n' \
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

        # if prevents set -e from terminating the worker before we print the
        # exact file name and tool.
        if run_minifier "$kind" "$file" "$temporary_file"; then
            tool_status=0
        else
            tool_status=$?
        fi
        if (( tool_status != 0 )); then
            print_minify_error "$tool_name" "$tool_path" "$file" "$relative_path" \
                "minifier exited with code $tool_status (кодом $tool_status)"
            return "$tool_status"
        fi
    fi

    # The minifier must not produce an empty file from a non-empty source.
    if [[ ! -s "$temporary_file" ]]; then
        print_minify_error "$tool_name" "$tool_path" "$file" "$relative_path" \
            "produced empty output from non-empty source (пустой output)"
        return 1
    fi

    # Validate the temporary file specifically: before replacing the source and
    # after reading from the cache.
    if validation_message="$(run_validator "$temporary_file" "$kind" "$file" "$tool_name" 2>&1)"; then
        :
    else
        print_minify_error "$tool_name" "$tool_path" "$file" "$relative_path" \
            "output failed validation: $validation_message"
        return 1
    fi

    if (( ! cache_hit )) && [[ "$MINIFY_CACHE" != "0" && -n "$cache_path" ]]; then
        minify_cache_store "$temporary_file" "$cache_path"
    fi

    # Replace the source only with validated, non-empty output.
    if ! mv -- "$temporary_file" "$file"; then
        print_minify_error "$tool_name" "$tool_path" "$file" "$relative_path" \
            "failed to replace source file with minified output"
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
        echo "Minification cache: $MINIFY_CACHE_ROOT"
    else
        echo "Warning: could not create minification cache — continuing without it."
        MINIFY_CACHE="0"
        MINIFY_CACHE_ROOT=""
    fi
else
    echo "Minification cache disabled (MINIFY_CACHE=0)."
fi

export -f minify_one run_js_tool hash_stdin hash_file minify_cache_key minify_cache_store
export -f tool_for_kind print_minify_error run_minifier run_validator
export MINIFY_CACHE MINIFY_CACHE_BASE MINIFY_CACHE_ROOT

# -r: do not run xargs on an empty list; -0: handle paths with spaces and
# Cyrillic characters. xargs waits for all workers and returns 123 if any of
# them failed; -n 1 ensures each invocation handles exactly one file.
minify_status=0
printf '%s\0' "${minify_files[@]}" | xargs -0 -r -n 1 -P "$BUILD_JOBS" \
    bash -c 'set -Eeuo pipefail; minify_one "$1"' _ || minify_status=$?

if (( minify_status != 0 )); then
    echo "Error: minification stage exited with code $minify_status; build stopped." >&2
    exit "$minify_status"
fi

# The cache must not grow forever: entries unused for longer than
# MINIFY_CACHE_MAX_AGE_DAYS are removed. In Docker this is handled by the
# BuildKit cache mount, but local builds need limiting too.
if [[ "$MINIFY_CACHE" != "0" && -d "$MINIFY_CACHE_BASE" ]]; then
    if [[ "$MINIFY_CACHE_MAX_AGE_DAYS" =~ ^[0-9]+$ ]] && (( MINIFY_CACHE_MAX_AGE_DAYS > 0 )); then
        find "$MINIFY_CACHE_BASE" -type f -mtime +"$MINIFY_CACHE_MAX_AGE_DAYS" -delete 2>/dev/null || true
        find "$MINIFY_CACHE_BASE" -mindepth 1 -type d -empty -delete 2>/dev/null || true
    else
        echo "Warning: MINIFY_CACHE_MAX_AGE_DAYS must be a non-negative integer — cache cleanup skipped."
    fi
fi

# Pass stats to the calling build as NUL-separated fields so paths with spaces
# and Cyrillic characters do not break parsing.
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

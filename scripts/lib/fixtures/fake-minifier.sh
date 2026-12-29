#!/usr/bin/env bash
# Test stub for terser / clean-css / html-minifier-terser.
#
# Behavior is controlled by environment variables:
#   FAKE_MODE=ok|empty|corrupt       — mode for a successful invocation;
#   FAKE_OK_CONTENT / FAKE_CORRUPT_CONTENT — output content;
#   FAKE_FAIL_TOOL=terser|clean-css|html-minifier-terser|all — which tool
#       exits with FAKE_FAIL_CODE (default 1);
#   FAKE_FAIL_CONTENT — what to write before failing (default: valid output);
#   FAKE_LOG — file to append the name of each successful invocation to.

set -u

tool_name="$(basename -- "$0")"
case "$tool_name" in
    cleancss) tool_name="clean-css" ;;
    html-minifier-terser) tool_name="html-minifier-terser" ;;
    terser) tool_name="terser" ;;
esac

output=""
while (( $# )); do
    case "$1" in
        -o|--output)
            output="$2"
            shift 2
            ;;
        *)
            shift
            ;;
    esac
done

if [[ -z "$output" ]]; then
    echo "fake-minifier: no output specified" >&2
    exit 2
fi

default_content="${FAKE_OK_CONTENT:-}"
if [[ -z "$default_content" ]]; then
    case "$tool_name" in
        terser) default_content='const minified = 1;' ;;
        clean-css) default_content='a{color:red}' ;;
        html-minifier-terser) default_content='<!doctype html><html><body>ok</body></html>' ;;
    esac
fi

if [[ "${FAKE_FAIL_TOOL:-}" == "$tool_name" || "${FAKE_FAIL_TOOL:-}" == "all" ]]; then
    printf '%s' "${FAKE_FAIL_CONTENT:-$default_content}" > "$output"
    if [[ -n "${FAKE_STDERR:-}" ]]; then
        printf '%s\n' "$FAKE_STDERR" >&2
    fi
    exit "${FAKE_FAIL_CODE:-1}"
fi

case "${FAKE_MODE:-ok}" in
    ok)
        printf '%s' "$default_content" > "$output"
        ;;
    empty)
        : > "$output"
        ;;
    corrupt)
        printf '%s' "${FAKE_CORRUPT_CONTENT:-$default_content}" > "$output"
        ;;
    *)
        echo "fake-minifier: unknown mode: ${FAKE_MODE}" >&2
        exit 2
        ;;
esac

if [[ -n "${FAKE_LOG:-}" ]]; then
    printf '%s\n' "$tool_name" >> "$FAKE_LOG"
fi

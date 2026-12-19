#!/usr/bin/env bash
# Тестовая заглушка для terser / clean-css / html-minifier-terser.
#
# Поведение задаётся переменными окружения:
#   FAKE_MODE=ok|empty|corrupt       — режим успешного вызова;
#   FAKE_OK_CONTENT / FAKE_CORRUPT_CONTENT — содержимое output;
#   FAKE_FAIL_TOOL=terser|clean-css|html-minifier-terser|all — какой инструмент
#       завершиться кодом FAKE_FAIL_CODE (по умолчанию 1);
#   FAKE_FAIL_CONTENT — что записать перед сбоем (по умолчанию корректный output);
#   FAKE_LOG — файл, куда пишется имя каждого успешного вызова.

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
    echo "fake-minifier: не указан output" >&2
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
        echo "fake-minifier: неизвестный режим: ${FAKE_MODE}" >&2
        exit 2
        ;;
esac

if [[ -n "${FAKE_LOG:-}" ]]; then
    printf '%s\n' "$tool_name" >> "$FAKE_LOG"
fi

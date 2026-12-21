#!/usr/bin/env bash
# Общие функции для поиска и запуска локальных минификаторов.
# Используется build_dist.sh и scripts/minify_dist.sh.
#
# Вызывающий должен задать PROJECT_DIR и BIN_DIR до source.

# На некоторых разделах символьные ссылки не поддерживаются, поэтому npm может
# положить в .bin копии файлов пакетов вместо ссылок. Копия ломается:
# относительные require и import внутри неё считаются от каталога .bin, а не от
# каталога пакета. Поэтому инструмент берём из пакета — там путь правильный, —
# а PATH используем как запасной вариант.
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

# Точки входа пакетов — JS-файлы; запускаем их через node, чтобы не зависеть
# от бита исполнения, который на некоторых ФС может потеряться.
run_js_tool() {
    local tool="$1"
    shift

    if [[ "$tool" == "$PROJECT_DIR"/node_modules/* || "$tool" == "$BIN_DIR"/* ]]; then
        node "$tool" "$@"
    else
        "$tool" "$@"
    fi
}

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

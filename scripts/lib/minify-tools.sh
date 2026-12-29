#!/usr/bin/env bash
# Shared functions for locating and running local minifiers.
# Used by build_dist.sh and scripts/minify_dist.sh.
#
# The caller must set PROJECT_DIR and BIN_DIR before sourcing this file.

# Some filesystems do not support symlinks, so npm may place copies of package
# files in .bin instead of links. A copy breaks: relative require and import
# statements inside it resolve from the .bin directory rather than from the
# package directory. Therefore we take the tool from the package itself, where
# the paths are correct, and use PATH as a fallback.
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

# Package entry points are JS files; run them via node so we do not depend on
# the executable bit, which can be lost on some filesystems.
run_js_tool() {
    local tool="$1"
    shift

    if [[ "$tool" == "$PROJECT_DIR"/node_modules/* || "$tool" == "$BIN_DIR"/* ]]; then
        node "$tool" "$@"
    else
        "$tool" "$@"
    fi
}

# SHA-256 without depending on a specific utility: Debian/Ubuntu has sha256sum,
# macOS has shasum. Used both for cache keys and for the tool signature.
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

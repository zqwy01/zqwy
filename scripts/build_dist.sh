#!/usr/bin/env bash

set -Eeuo pipefail

# Vercel CI opens stdout in non-blocking mode. With a large volume of logs
# (for example, minification stats for thousands of pages), built-in
# echo/printf get EAGAIN and, under set -e, abort the build. Put fd 1 back into
# blocking mode: writes wait for the reader instead of failing.
if command -v python3 >/dev/null 2>&1; then
    python3 -c 'import fcntl, os
flags = fcntl.fcntl(1, fcntl.F_GETFL)
if flags & os.O_NONBLOCK:
    fcntl.fcntl(1, fcntl.F_SETFL, flags & ~os.O_NONBLOCK)' 2>/dev/null || true
fi

# Directory containing this script
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"

# Project root directory
PROJECT_DIR="$(cd -- "$SCRIPT_DIR/.." && pwd)"

# Project directories
SRC_DIR="$PROJECT_DIR/dev"
DIST_DIR="$PROJECT_DIR/dist"

# Local npm tools
BIN_DIR="$PROJECT_DIR/node_modules/.bin"

# Shared functions for locating and running minifiers: the same code is used
# by the separate scripts/minify_dist.sh stage.
# shellcheck source=lib/minify-tools.sh
source "$SCRIPT_DIR/lib/minify-tools.sh"

TERSER="${TERSER:-$(resolve_tool terser terser bin/terser)}"
CLEANCSS="${CLEANCSS:-$(resolve_tool cleancss clean-css-cli bin/cleancss)}"
HTML_MINIFIER="${HTML_MINIFIER:-$(resolve_tool html-minifier-terser html-minifier-terser cli.js)}"

# Check the source directory
if [[ ! -d "$SRC_DIR" ]]; then
    echo "Error: source directory not found:"
    echo "  $SRC_DIR"
    exit 1
fi

# Check the tools
missing=0
for name in TERSER CLEANCSS HTML_MINIFIER; do
    tool="${!name}"
    if [[ -z "$tool" || ! -f "$tool" ]]; then
        echo "Error: tool not found: ${name,,}"
        missing=1
    fi
done
if (( missing )); then
    echo
    echo "Run:"
    echo "  cd \"$PROJECT_DIR\""
    echo "  npm install"
    exit 1
fi

# BUILD_JOBS=1 disables parallelism (for example, when memory is tight),
# BUILD_JOBS=0 or empty — automatically based on the number of available cores.
# The variable is exported: Node generators (music catalog) and Python
# (covers) use the same limit as xargs for minification.
if [[ -z "${BUILD_JOBS:-}" || "$BUILD_JOBS" == "0" ]]; then
    BUILD_JOBS="$(nproc 2>/dev/null || printf '1')"
fi
if [[ ! "$BUILD_JOBS" =~ ^[1-9][0-9]*$ ]]; then
    echo "Error: BUILD_JOBS must be a non-negative integer (0 = auto): $BUILD_JOBS"
    exit 1
fi
export BUILD_JOBS

echo "Project:      $PROJECT_DIR"
echo "Sources:      $SRC_DIR"
echo "Output:       $DIST_DIR"
echo "Parallelism:  $BUILD_JOBS (BUILD_JOBS=0 — auto by core count)"
echo

# Independent generators run as background processes: each uses its own core
# while the other steps are busy with I/O. wait_background waits for all
# processes and returns 1 if any of them failed; set -e then stops the build,
# but the remaining steps finish so partially generated data is not left behind.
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

# Covers are generated at build time only when originals are provided (the path
# is not stored in the app after the build).
# Specify the originals directory: export COVERS_ORIGINALS=/path/to/cover-originals
if [[ -f "$PROJECT_DIR/scripts/build_covers.py" ]]; then
    if [[ -n "${COVERS_ORIGINALS:-}" ]]; then
        if [[ -d "$COVERS_ORIGINALS" ]]; then
            echo "Updating covers (WebP) from originals: $COVERS_ORIGINALS"
            python3 "$PROJECT_DIR/scripts/build_covers.py" --originals "$COVERS_ORIGINALS" --jobs "$BUILD_JOBS"
            echo
        else
            echo "Warning: COVERS_ORIGINALS is set, but the directory was not found: $COVERS_ORIGINALS (step skipped)."
            echo "The app uses already built .webp files from src/covers (if present)."
            echo
        fi
    else
        echo "Skipping cover generation: COVERS_ORIGINALS is not set (originals path is specified only at build time)."
        echo "Ready-made files from src/covers/ are included in the build if present in the repo/context."
        echo
    fi
fi

# The music catalog and build version do not depend on notes, so run them
# in parallel with wiki generation: while build_wiki_notes.mjs walks src/notes/,
# other cores build the track catalog and build-info.json.
# If src/tracks is absent (for example, a build without the audio context), use
# the ready-made dev/data/music-catalog.json.
if [[ -f "$PROJECT_DIR/scripts/build_music_catalog.mjs" ]]; then
    if [[ -d "$PROJECT_DIR/src/tracks" ]]; then
        echo "Updating music catalog (in parallel)..."
        start_background node "$PROJECT_DIR/scripts/build_music_catalog.mjs"
    else
        echo "Skipping music catalog: no $PROJECT_DIR/src/tracks (using ready-made dev/data/music-catalog.json)."
    fi
fi

# The build version is shown in the settings panel. Generate it before copying
# sources so dist/data/build-info.json always matches the build.
if [[ -f "$PROJECT_DIR/scripts/build_version.mjs" ]]; then
    echo "Updating build info (in parallel)..."
    start_background node "$PROJECT_DIR/scripts/build_version.mjs"
fi

# Notes from src/notes/ are the source for the wiki/zqwy mode. TXT files and
# text files without an extension are normalized to .md inside the generator.
# The generator always runs (even without src/notes): on empty data it creates
# a placeholder page dev/modules/wiki/zqwy/index.html and empty metadata so the
# "notes → zqwy" link does not 404 in a clean app. Runs in the main process:
# the next block (TiddlyWiki, graph, index) depends on its result.
if [[ -f "$PROJECT_DIR/scripts/build_wiki_notes.mjs" ]]; then
    echo "Updating wiki notes (zqwy)..."
    node "$PROJECT_DIR/scripts/build_wiki_notes.mjs"
fi

# Wait for the music catalog and build-info.json: without them, the search index
# and subsequent copy of dev/ would be incomplete.
wait_background
echo

# After notes, TiddlyWiki, graph verification, and the search index are
# independent:
#   - TiddlyWiki writes dev/modules/wiki/tiddlywiki/;
#   - verify_graph reads dev/data/note-graph.json;
#   - search_index reads dev/data/wiki-notes.json and music-catalog.json.
if [[ -f "$PROJECT_DIR/scripts/build_tiddlywiki.mjs" && "${SKIP_TIDDLYWIKI:-0}" != "1" && -d "$PROJECT_DIR/src/notes" ]]; then
    echo "Updating TiddlyWiki (notes → tiddlers, in parallel)..."
    start_background node "$PROJECT_DIR/scripts/build_tiddlywiki.mjs"
else
    echo "Skipping TiddlyWiki: SKIP_TIDDLYWIKI=1, generator not found, or no src/notes (data-free mode)."
fi

# Vendored libraries must have manifest metadata (version/license/source/checksum).
if [[ -f "$PROJECT_DIR/scripts/verify_vendor.mjs" ]]; then
    echo "Checking vendored libraries (in parallel)..."
    start_background node "$PROJECT_DIR/scripts/verify_vendor.mjs" "$PROJECT_DIR"
fi

# README and package.json must remain in sync before creating dist/.
if [[ -f "$PROJECT_DIR/scripts/verify_docs.mjs" ]]; then
    echo "Checking README and package.json (in parallel)..."
    start_background node "$PROJECT_DIR/scripts/verify_docs.mjs"
fi

# The note graph is built by the notes generator (dev/data/note-graph.json).
# Verify it immediately so the build does not continue with empty/corrupt data.
if [[ -f "$PROJECT_DIR/scripts/verify_graph.mjs" && -d "$PROJECT_DIR/src/notes" ]]; then
    echo "Checking note graph data (in parallel)..."
    start_background node "$PROJECT_DIR/scripts/verify_graph.mjs" dev "$PROJECT_DIR"
else
    echo "Skipping note graph check: no src/notes (data-free mode)."
fi

# The search index depends both on links and on a fresh music catalog.
if [[ -f "$PROJECT_DIR/scripts/build_search_index.mjs" ]]; then
    echo "Updating search index (in parallel)..."
    start_background node "$PROJECT_DIR/scripts/build_search_index.mjs"
fi

# Check which Bandcamp URLs actually exist so bookmarks for unreleased items
# can be disabled. Without network access the script keeps the previous status
# and does not interrupt the build; SKIP_BANDCAMP_STATUS=1 disables the step.
if [[ -f "$PROJECT_DIR/scripts/build_bandcamp_status.mjs" && "${SKIP_BANDCAMP_STATUS:-0}" != "1" ]]; then
    echo "Checking Bandcamp release availability (in parallel)..."
    start_background node "$PROJECT_DIR/scripts/build_bandcamp_status.mjs"
fi

# SoundClick track status (similar to Bandcamp). On a WAF/Turnstile response
# or missing network, previously confirmed URLs are preserved; the step does
# not fail the build. SKIP_SOUNDCLICK_STATUS=1 disables the check.
if [[ -f "$PROJECT_DIR/scripts/build_soundclick_status.mjs" && "${SKIP_SOUNDCLICK_STATUS:-0}" != "1" ]]; then
    echo "Checking SoundClick track availability (in parallel)..."
    start_background node "$PROJECT_DIR/scripts/build_soundclick_status.mjs"
fi

wait_background
echo

echo "Cleaning build directory..."
# Do not delete dist/ itself: it is often mounted into a Docker container
# (./dist:/app/dist). Recreating the directory breaks the bind mount, forcing
# the container to be recreated after the build. Clean only its contents.
mkdir -p -- "$DIST_DIR"
find "$DIST_DIR" -mindepth 1 -delete 2>/dev/null || true
# On some filesystems/mounts old directories cannot be deleted in place, but
# can be renamed. Move them outside dist/ so the build does not fail and the
# dist/ directory itself is not disturbed (it may be mounted in a container).
if [[ -n "$(find "$DIST_DIR" -mindepth 1 -maxdepth 1 -print -quit)" ]]; then
    stale_dir="$PROJECT_DIR/.dist-stale-$(date +%s)"
    mkdir -p -- "$stale_dir"
    echo "Warning: part of dist/ could not be deleted in place, moving to $stale_dir"
    for entry in "$DIST_DIR"/* "$DIST_DIR"/.[!.]* "$DIST_DIR"/..?*; do
        [[ -e "$entry" ]] || continue
        mv -- "$entry" "$stale_dir"/ || {
            echo "Error: could not move $entry"
            exit 1
        }
    done
fi

echo "Copying source files..."
cp -a -- "$SRC_DIR"/. "$DIST_DIR"/

# The dev/ structure is reproduced in dist/ unchanged: modules stay in
# dist/modules/<name>/, just as in the sources, so public URLs look like
# /modules/music/, /modules/wiki/, etc. Relative paths inside pages therefore
# match between dev and the built version.

# Note/link editors live only in scripts/devtools/ and are injected on the fly
# by the dev server. Fail-closed: if their files/tags accidentally end up in
# dev/, the build must abort rather than ship editing tools in the built version.
if grep -R -I -q -e 'data-zqwy-dev-editor' -e '/__dev/notes-editor' -e 'notes-editor\.js' -e 'notes-editor\.css' "$DIST_DIR"; then
    echo "Error: dev note editor leaked into dist" >&2
    exit 1
fi
if grep -R -I -q -e 'data-zqwy-links-editor' -e '/__dev/links-editor' -e 'links-editor\.js' -e 'links-editor\.css' "$DIST_DIR"; then
    echo "Error: dev links editor leaked into dist" >&2
    exit 1
fi

# Audio and covers must be available to the built site. Hard links avoid
# duplicating the large src/ tree on disk (symlinks are not used here).
# If hard links are unavailable, fall back to a regular copy.
if [[ -d "$PROJECT_DIR/src" ]]; then
    echo "Publishing src/ (hard links)..."
    # cp -al may abort on a different filesystem, leaving a partially created
    # dist/src. Calling cp -a at the same destination afterwards would copy src
    # INSIDE dist/src, putting covers at dist/src/src/covers — hence all the
    # 404s. Remove the destination before each attempt.
    rm -rf -- "$DIST_DIR/src"
    if ! cp -al -- "$PROJECT_DIR/src" "$DIST_DIR/src" 2>/dev/null; then
        echo "  Hard links unavailable — copying src/ with a regular copy."
        rm -rf -- "$DIST_DIR/src"
        cp -a -- "$PROJECT_DIR/src" "$DIST_DIR/src"
    fi
fi

# Local bio/job notes (RU and all translations) must not end up in the build:
# cp -al creates hard links, so removing them here does not touch src/.
for private_dir in "$DIST_DIR"/src/notes/*/bio/job; do
    if [[ -d "$private_dir" ]]; then
        echo "Excluding local notes: ${private_dir#"$DIST_DIR"/}"
        rm -rf -- "$private_dir"
    fi
done

# Netlify (and browser URLs) reject `#` and `?` in published file names.
# Check the entire dist before publishing so the deploy does not fail on upload.
if find "$DIST_DIR" -name '*[#?]*' -print -quit | grep -q .; then
    echo "Error: dist contains files with # or ? in their names:" >&2
    find "$DIST_DIR" -name '*[#?]*' -print >&2
    exit 1
fi

# Tracks are served from dist/src/tracks (and /dev/src/tracks in dev-server).
# Nested games reference them with enough ../ segments to reach site-root src/.


echo
echo "Minifying files..."

# Stats are computed inside the minification stage and passed as NUL-separated
# fields: paths with spaces and Cyrillic characters do not break parsing.
minify_stats_file="$(mktemp "${TMPDIR:-/tmp}/zqwy-minify-stats.XXXXXX")"
trap 'rm -f -- "$minify_stats_file"' EXIT
MINIFY_STATS_FILE="$minify_stats_file" \
DIST_DIR="$DIST_DIR" \
TERSER="$TERSER" CLEANCSS="$CLEANCSS" HTML_MINIFIER="$HTML_MINIFIER" \
bash "$SCRIPT_DIR/minify_dist.sh"

# Aggregate line statistics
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

    # In CI the log stream may be non-blocking: printf can return EAGAIN when
    # the buffer is full. Printing stats must not abort the build, so log write
    # errors are ignored.
    printf '      %s: lines %d → %d, reduced: %d\n' \
        "$relative_path" \
        "$before" \
        "$after" \
        "$reduced_lines" || true
done

# The PWA layer is created after minification: the service worker with its
# precache list and registration tags in HTML (otherwise the minifier could
# alter the markup).
if [[ -f "$PROJECT_DIR/scripts/build_pwa.mjs" ]]; then
    echo || true
    echo "Generating PWA layer..." || true
    node "$PROJECT_DIR/scripts/build_pwa.mjs"
fi

echo
echo "Build completed successfully."
echo

echo "Line statistics:"
echo "  Files processed:       $processed_files"
echo "  Lines before minify:   $total_before_lines"
echo "  Lines after:           $total_after_lines"
echo "  Lines reduced:         $total_reduced_lines"

if (( total_before_lines > 0 )); then
    reduction_percent=$(
        awk \
            -v before="$total_before_lines" \
            -v reduced="$total_reduced_lines" \
            'BEGIN {
                printf "%.2f", reduced / before * 100
            }'
    )

    echo "  Reduction percentage:  ${reduction_percent}%"
fi

# Root index.html for GitHub Pages (Deploy from branch, folder / root).
# Regenerated on every build so / points to the current dist/.
echo
echo "Generating root index.html for GitHub Pages..."
cat > "$PROJECT_DIR/index.html" << 'HTML'
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>zqwy</title>
  <meta http-equiv="refresh" content="0; url=./dist/">
  <link rel="canonical" href="./dist/">
  <!-- PWA tags on the root page too: Chrome on Android must see the manifest
       and SW before the redirect, otherwise "Install" does not appear. -->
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
echo "Built project is available at:"
echo "  $DIST_DIR"

echo
echo "Sizes:"
du -sh -- "$SRC_DIR" "$DIST_DIR"

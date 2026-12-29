#!/usr/bin/env bash

# Daily Docker cleanup so old images and build cache do not occupy tens or
# hundreds of gigabytes. Run from cron (see docker.md), or manually:
#
#   scripts/docker-cleanup.sh
#   ZQWY_DRY_RUN=1 scripts/docker-cleanup.sh
#
# Settings (environment variables):
#   ZQWY_IMAGE_PREFIX             image name prefix for the project (default zqwy)
#   ZQWY_IMAGE_MAX_AGE_HOURS      age after which an image is removed (24)
#   ZQWY_BUILD_CACHE_MAX_AGE_HOURS age of build cache (168 = 7 days; 0 = do not clean)
#   ZQWY_DRY_RUN=1                only show what would be removed
#
# Images used by any container (including stopped ones) are not removed.
# Images of other projects and base images like node:24-bookworm-slim are
# untouched: filtering is done only by the ZQWY_IMAGE_PREFIX prefix.

set -Eeuo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd -- "$SCRIPT_DIR/.." && pwd)"

IMAGE_PREFIX="${ZQWY_IMAGE_PREFIX:-zqwy}"
IMAGE_MAX_AGE_HOURS="${ZQWY_IMAGE_MAX_AGE_HOURS:-24}"
BUILD_CACHE_MAX_AGE_HOURS="${ZQWY_BUILD_CACHE_MAX_AGE_HOURS:-168}"
DRY_RUN="${ZQWY_DRY_RUN:-0}"

log() {
    printf '[%s] %s\n' "$(date -Is)" "$*"
}

fail() {
    log "ERROR: $*"
    exit 1
}

[[ "$IMAGE_MAX_AGE_HOURS" =~ ^[0-9]+$ ]] \
    || fail "ZQWY_IMAGE_MAX_AGE_HOURS must be an integer: $IMAGE_MAX_AGE_HOURS"
[[ "$BUILD_CACHE_MAX_AGE_HOURS" =~ ^[0-9]+$ ]] \
    || fail "ZQWY_BUILD_CACHE_MAX_AGE_HOURS must be an integer: $BUILD_CACHE_MAX_AGE_HOURS"

command -v docker >/dev/null 2>&1 || {
    log "Docker CLI not found — no cleanup needed."
    exit 0
}

# flock prevents two copies of the script (cron + manual run) from running at
# the same time.
LOCK_FILE="${TMPDIR:-/tmp}/zqwy-docker-cleanup.lock"
exec 9>"$LOCK_FILE"
if command -v flock >/dev/null 2>&1; then
    flock -n 9 || {
        log "Cleanup is already running — exiting."
        exit 0
    }
fi

run() {
    if [[ "$DRY_RUN" == "1" ]]; then
        log "DRY-RUN: $*"
    else
        "$@"
    fi
}

log "Starting cleanup: project=$PROJECT_DIR, image prefix=$IMAGE_PREFIX, " \
    "image max age=${IMAGE_MAX_AGE_HOURS}h, build cache max age=${BUILD_CACHE_MAX_AGE_HOURS}h"

status=0

# 1. Dangling images (<none>:<none>) — always safe to remove.
log "Removing dangling images..."
if ! run docker image prune -f; then
    log "Failed to remove dangling images."
    status=1
fi

# 2. Old project images not used by any container.
declare -A in_use=()
declare -A seen=()
while IFS= read -r container_id; do
    [[ -n "$container_id" ]] || continue
    image_id="$(docker inspect --format '{{.Image}}' "$container_id" 2>/dev/null || true)"
    [[ -n "$image_id" ]] && in_use["$image_id"]=1
done < <(docker ps -aq)

now="$(date +%s)"
removed=0
kept=0
failed=0

while IFS='|' read -r image_id repository tag created_at; do
    [[ -n "$image_id" ]] || continue
    [[ "$repository" == "$IMAGE_PREFIX"* ]] || continue

    if [[ -n "${seen[$image_id]:-}" ]]; then
        continue
    fi
    seen["$image_id"]=1

    if [[ -n "${in_use[$image_id]:-}" ]]; then
        log "Keeping $repository:$tag — in use by a container."
        kept=$((kept + 1))
        continue
    fi

    # docker image ls outputs a date with a zone abbreviation ("+0300 MSK"),
    # which GNU date does not always understand. Try the full string first, then
    # without the last word (the abbreviation).
    created_ts="$(
        date -d "$created_at" +%s 2>/dev/null \
        || date -d "${created_at% *}" +%s 2>/dev/null \
        || printf '0'
    )"
    if [[ "$created_ts" == "0" ]]; then
        log "Could not parse creation date for $repository:$tag — keeping."
        kept=$((kept + 1))
        continue
    fi

    age_hours=$(( (now - created_ts) / 3600 ))
    if (( age_hours < IMAGE_MAX_AGE_HOURS )); then
        log "Keeping $repository:$tag — age ${age_hours}h < ${IMAGE_MAX_AGE_HOURS}h."
        kept=$((kept + 1))
        continue
    fi

    log "Removing $repository:$tag — age ${age_hours}h, no containers."
    if run docker image rm "$image_id" >/dev/null; then
        removed=$((removed + 1))
    else
        log "Failed to remove $repository:$tag."
        failed=$((failed + 1))
    fi
done < <(docker image ls --format '{{.ID}}|{{.Repository}}|{{.Tag}}|{{.CreatedAt}}')

# 3. Build cache older than the configured age. This frees most of the space;
#    recent cache (latest builds) stays.
if (( BUILD_CACHE_MAX_AGE_HOURS > 0 )); then
    log "Pruning build cache older than ${BUILD_CACHE_MAX_AGE_HOURS}h..."
    # -a includes shared/internal entries: without it, part of the old cache
    # remains "shared" and does not free up space.
    if ! run docker builder prune -a -f --filter "until=${BUILD_CACHE_MAX_AGE_HOURS}h"; then
        log "Failed to prune build cache."
        status=1
    fi
else
    log "Build cache pruning disabled (ZQWY_BUILD_CACHE_MAX_AGE_HOURS=0)."
fi

(( failed == 0 )) || status=1

log "Done: removed images=$removed, kept=$kept, failed=$failed."
exit "$status"

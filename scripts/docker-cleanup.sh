#!/usr/bin/env bash

# Ежедневная уборка Docker, чтобы старые образы и build cache не занимали
# десятки/сотни гигабайт. Запускается из cron (см. docker.md), но работает и
# вручную:
#
#   scripts/docker-cleanup.sh
#   ZQWY_DRY_RUN=1 scripts/docker-cleanup.sh
#
# Настройки (переменные окружения):
#   ZQWY_IMAGE_PREFIX             префикс имён образов проекта (по умолчанию zqwy)
#   ZQWY_IMAGE_MAX_AGE_HOURS      возраст, после которого образ удаляется (24)
#   ZQWY_BUILD_CACHE_MAX_AGE_HOURS возраст build cache (168 = 7 дней; 0 = не чистить)
#   ZQWY_DRY_RUN=1                только показать, что было бы удалено
#
# Образы, используемые любым контейнером (включая остановленные), не удаляются.
# Образы других проектов и базовые образы вроде node:24-bookworm-slim не
# затрагиваются: фильтр только по префиксу ZQWY_IMAGE_PREFIX.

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
    log "ОШИБКА: $*"
    exit 1
}

[[ "$IMAGE_MAX_AGE_HOURS" =~ ^[0-9]+$ ]] \
    || fail "ZQWY_IMAGE_MAX_AGE_HOURS должно быть целым числом: $IMAGE_MAX_AGE_HOURS"
[[ "$BUILD_CACHE_MAX_AGE_HOURS" =~ ^[0-9]+$ ]] \
    || fail "ZQWY_BUILD_CACHE_MAX_AGE_HOURS должно быть целым числом: $BUILD_CACHE_MAX_AGE_HOURS"

command -v docker >/dev/null 2>&1 || {
    log "Docker CLI не найден — уборка не требуется."
    exit 0
}

# flock не даёт двум копиям скрипта (cron + ручной запуск) работать одновременно.
LOCK_FILE="${TMPDIR:-/tmp}/zqwy-docker-cleanup.lock"
exec 9>"$LOCK_FILE"
if command -v flock >/dev/null 2>&1; then
    flock -n 9 || {
        log "Уборка уже выполняется — выходим."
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

log "Старт уборки: проект=$PROJECT_DIR, префикс образов=$IMAGE_PREFIX, " \
    "возраст образов=${IMAGE_MAX_AGE_HOURS}ч, возраст build cache=${BUILD_CACHE_MAX_AGE_HOURS}ч"

status=0

# 1. Dangling-образы (<none>:<none>) — безопасно удалять всегда.
log "Удаление dangling-образов..."
if ! run docker image prune -f; then
    log "Не удалось удалить dangling-образы."
    status=1
fi

# 2. Старые образы проекта, которые не использует ни один контейнер.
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
        log "Оставляем $repository:$tag — используется контейнером."
        kept=$((kept + 1))
        continue
    fi

    # docker image ls отдаёт дату с аббревиатурой зоны ("+0300 MSK"), которую
    # GNU date не всегда понимает. Пробуем полную строку, затем без последнего
    # слова (аббревиатуры).
    created_ts="$(
        date -d "$created_at" +%s 2>/dev/null \
        || date -d "${created_at% *}" +%s 2>/dev/null \
        || printf '0'
    )"
    if [[ "$created_ts" == "0" ]]; then
        log "Не удалось разобрать дату создания $repository:$tag — оставляем."
        kept=$((kept + 1))
        continue
    fi

    age_hours=$(( (now - created_ts) / 3600 ))
    if (( age_hours < IMAGE_MAX_AGE_HOURS )); then
        log "Оставляем $repository:$tag — возраст ${age_hours}ч < ${IMAGE_MAX_AGE_HOURS}ч."
        kept=$((kept + 1))
        continue
    fi

    log "Удаляем $repository:$tag — возраст ${age_hours}ч, контейнеров нет."
    if run docker image rm "$image_id" >/dev/null; then
        removed=$((removed + 1))
    else
        log "Не удалось удалить $repository:$tag."
        failed=$((failed + 1))
    fi
done < <(docker image ls --format '{{.ID}}|{{.Repository}}|{{.Tag}}|{{.CreatedAt}}')

# 3. Build cache старше заданного возраста. Это освобождает основную часть
#    места; свежий кэш (последние сборки) остаётся.
if (( BUILD_CACHE_MAX_AGE_HOURS > 0 )); then
    log "Очистка build cache старше ${BUILD_CACHE_MAX_AGE_HOURS}ч..."
    # -a включает shared/internal-записи: без него часть старого кэша
    # остаётся «shared» и не освобождает место.
    if ! run docker builder prune -a -f --filter "until=${BUILD_CACHE_MAX_AGE_HOURS}h"; then
        log "Не удалось очистить build cache."
        status=1
    fi
else
    log "Очистка build cache отключена (ZQWY_BUILD_CACHE_MAX_AGE_HOURS=0)."
fi

(( failed == 0 )) || status=1

log "Готово: удалено образов=$removed, оставлено=$kept, ошибок=$failed."
exit "$status"

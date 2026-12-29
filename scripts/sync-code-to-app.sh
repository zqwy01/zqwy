#!/usr/bin/env bash
# Перенести кодовые правки из zqwy-data обратно в zqwy-app.
# Запускать ВНУТРИ клона zqwy-data:
#   bash scripts/sync-code-to-app.sh [base-ref] [--push]
# По умолчанию base-ref = app/main. В приложение попадают только коммиты и
# только те пути, которые не помечены как merge=ours в .gitattributes.
# Без --push проверенная копия приложения остаётся в временном каталоге для
# просмотра; с --push изменения отправляются в origin/main приложения.
set -euo pipefail

ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"

BASE="app/main"
PUSH=0
for arg in "$@"; do
  case "$arg" in
    --push) PUSH=1 ;;
    -h|--help)
      echo "Использование: bash scripts/sync-code-to-app.sh [base-ref] [--push]" >&2
      exit 0 ;;
    *) BASE="$arg" ;;
  esac
done

APP_URL="${APP_LOCAL:-$(git remote get-url app 2>/dev/null || true)}"
if [[ -z "$APP_URL" ]]; then
  echo "Ошибка: нет remote 'app' (и не задан APP_LOCAL)." >&2
  exit 1
fi

mapfile -t OURS_PATHS < <(awk '$2 == "merge=ours" { sub(/^\//, "", $1); print $1 }' .gitattributes)
if (( ${#OURS_PATHS[@]} == 0 )); then
  echo "Ошибка: в .gitattributes не найдено правил merge=ours — фильтр данных не работает." >&2
  exit 1
fi
EXCLUDES=("${OURS_PATHS[@]/#/:(exclude)}")

git fetch --quiet app --tags

# Истории zqwy-data и zqwy-app изначально независимы, поэтому "$BASE..HEAD"
# включил бы всю историю данных. Находим последний merge, принёсший историю
# приложения (его вторая родительская ветка — предок $BASE), и экспортируем
# только коммиты данных после него по первой родительской линии.
BASE_REF="$(git rev-parse --verify "$BASE^{commit}")"
DATA_BASE=""
while read -r merge; do
  P2="$(git rev-parse --verify "$merge^2" 2>/dev/null || true)"
  if [[ -n "$P2" ]] && git merge-base --is-ancestor "$P2" "$BASE_REF"; then
    DATA_BASE="$(git rev-parse "$merge^1")"
    break
  fi
done < <(git rev-list --merges HEAD)

if [[ -z "$DATA_BASE" ]]; then
  echo "Ошибка: не найден merge с историей $BASE. Сначала выполните:" >&2
  echo "  bash scripts/sync-app-to-data.sh $BASE" >&2
  exit 1
fi

TMP="$(mktemp -d /tmp/opencode/zqwy-sync-code.XXXXXX)"
mkdir -p "$TMP/patches"

echo "Экспорт кодовых изменений: $DATA_BASE..HEAD (после последнего синка с $BASE)"
git format-patch --quiet -o "$TMP/patches" "$DATA_BASE..HEAD" -- . "${EXCLUDES[@]}"

shopt -s nullglob
PATCHES=("$TMP/patches"/*.patch)
if (( ${#PATCHES[@]} == 0 )); then
  echo "Кодовых изменений для переноса нет."
  rm -rf "$TMP"
  exit 0
fi

# Двойная проверка: ни один защищённый путь не попал в патчи.
while IFS= read -r path; do
  for pattern in "${OURS_PATHS[@]}"; do
    if [[ "$path" == $pattern ]]; then
      echo "Ошибка: в патч попал защищённый путь '$path'. Отмена." >&2
      exit 1
    fi
  done
done < <(grep -h '^diff --git ' "${PATCHES[@]}" | sed -E 's|^diff --git a/(.*) b/.*$|\1|')

# Проверка на персональные идентификаторы в добавляемых строках.
# Файлы данных уже исключены pathspec; здесь ловим попытку занести личный
# адрес/почту прямо в код. Синтетические URL из unit-тестов (10000001/10000002)
# и контакт из deprecation-сообщения npm (i@izs.me) личными не считаются.
SUSPECT="$(grep -h '^+' "${PATCHES[@]}" \
  | grep -Ei 'https?://[a-z0-9-]+\.bandcamp\.com|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|soundclick\.com/song/[0-9]+' \
  | grep -Ev '10000001|10000002|i@izs\.me' || true)"
if [[ -n "$SUSPECT" ]]; then
  echo "Ошибка: в патче найдены личные данные или внешние адреса. Отмена." >&2
  printf '%s\n' "$SUSPECT" | head -10 >&2
  echo "Проверьте патчи: $TMP/patches" >&2
  exit 1
fi

echo "Клонирование $APP_URL для проверки..."
git clone --quiet "$APP_URL" "$TMP/app"

echo "Применение ${#PATCHES[@]} патч(ей)..."
if ! git -C "$TMP/app" am --3way "${PATCHES[@]}"; then
  echo "Патч не применился. Копия для разбора: $TMP" >&2
  exit 1
fi

# Для тестов нужны зависимости (проверка минификации запускает clean-css/terser).
if [[ -d "$ROOT/node_modules" ]]; then
  ln -s "$ROOT/node_modules" "$TMP/app/node_modules"
else
  (cd "$TMP/app" && npm ci --prefer-offline --no-audit --no-fund >/dev/null)
fi

echo "Проверка приложения (npm test, verify:docs, verify:vendor)..."
(cd "$TMP/app" && npm test >/dev/null && node scripts/verify_docs.mjs && node scripts/verify_vendor.mjs)

if (( PUSH )); then
  git -C "$TMP/app" push origin HEAD:main
  rm -rf "$TMP"
  echo "Готово: кодовые правки отправлены в $APP_URL (main)."
else
  echo "Готово. Проверенная копия приложения: $TMP/app"
  echo "Отправьте её командой: git -C '$TMP/app' push origin HEAD:main"
  echo "или повторите с флагом --push."
fi

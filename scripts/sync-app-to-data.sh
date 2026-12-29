#!/usr/bin/env bash
# Применить обновления из zqwy-app к рабочему репозиторию zqwy-data.
# Запускать ВНУТРИ клона zqwy-data:
#   bash scripts/sync-app-to-data.sh [ref] [--no-commit]
# По умолчанию ref = app/main. Данные (src/, dev/data/*.json, сгенерированные
# каталоги/чарты/страницы) сохраняются за счёт .gitattributes + merge=ours.
set -euo pipefail

ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"

REF="app/main"
NO_COMMIT=0
for arg in "$@"; do
  case "$arg" in
    --no-commit) NO_COMMIT=1 ;;
    -h|--help)
      echo "Использование: bash scripts/sync-app-to-data.sh [ref] [--no-commit]" >&2
      exit 0 ;;
    *) REF="$arg" ;;
  esac
done

if ! git remote get-url app >/dev/null 2>&1; then
  echo "Ошибка: нет remote 'app'. Выполните:" >&2
  echo "  git remote add app https://github.com/zqwy01/zqwy-app.git" >&2
  exit 1
fi

# Локальный merge-драйвер ours обязателен для .gitattributes с merge=ours.
if [[ "$(git config --get merge.ours.driver || true)" != "true" ]]; then
  git config merge.ours.driver true
  echo "Включён локальный драйвер merge.ours.driver=true"
fi

if [[ -n "$(git status --porcelain)" ]]; then
  echo "Ошибка: рабочее дерево не чистое. Закоммитьте или спрячьте изменения перед синком." >&2
  exit 1
fi

mapfile -t OURS_PATHS < <(awk '$2 == "merge=ours" { sub(/^\//, "", $1); print $1 }' .gitattributes)
if (( ${#OURS_PATHS[@]} == 0 )); then
  echo "Ошибка: в .gitattributes не найдено правил merge=ours — данные не защищены." >&2
  exit 1
fi

echo "Загрузка $REF из remote app..."
git fetch --quiet app --tags
BEFORE="$(git rev-parse HEAD)"

echo "Слияние $REF (данные остаются от текущей ветки)..."
if ! git merge --allow-unrelated-histories -X ours --no-commit "$REF"; then
  echo "Есть конфликты, которые git не разрешил автоматически. Разрешите их вручную," >&2
  echo "затем выполните 'git commit' или 'git merge --abort' для отката." >&2
  exit 1
fi

# Дополнительная проверка: ни один защищённый путь не должен измениться.
if [[ -n "$(git diff --cached --name-only "$BEFORE" -- "${OURS_PATHS[@]}")" ]]; then
  echo "Ошибка: слияние затронуло файлы данных! Выполняется откат." >&2
  git diff --cached --name-only "$BEFORE" -- "${OURS_PATHS[@]}" >&2
  git merge --abort
  exit 1
fi

if (( NO_COMMIT )); then
  echo "Изменения подготовлены в индексе — проверьте 'git diff --cached' и выполните git commit."
else
  git commit --no-edit --quiet
  echo "Готово: применены обновления $REF, данные сохранены ($(git rev-parse --short HEAD))."
fi

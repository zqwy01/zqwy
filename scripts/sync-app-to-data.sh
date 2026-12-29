#!/usr/bin/env bash
# Apply updates from zqwy-app to the working zqwy-data repository.
# Run INSIDE a zqwy-data clone:
#   bash scripts/sync-app-to-data.sh [ref] [--no-commit]
# By default ref = app/main. Data (src/, dev/data/*.json, generated
# catalogs/charts/pages) is preserved via .gitattributes + merge=ours.
set -euo pipefail

ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"

REF="app/main"
NO_COMMIT=0
for arg in "$@"; do
  case "$arg" in
    --no-commit) NO_COMMIT=1 ;;
    -h|--help)
      echo "Usage: bash scripts/sync-app-to-data.sh [ref] [--no-commit]" >&2
      exit 0 ;;
    *) REF="$arg" ;;
  esac
done

if ! git remote get-url app >/dev/null 2>&1; then
  echo "Error: no 'app' remote. Run:" >&2
  echo "  git remote add app https://github.com/zqwy01/zqwy-app.git" >&2
  exit 1
fi

# The local ours merge driver is required for .gitattributes with merge=ours.
if [[ "$(git config --get merge.ours.driver || true)" != "true" ]]; then
  git config merge.ours.driver true
  echo "Enabled local merge driver merge.ours.driver=true"
fi

if [[ -n "$(git status --porcelain)" ]]; then
  echo "Error: working tree is not clean. Commit or stash changes before syncing." >&2
  exit 1
fi

mapfile -t OURS_PATHS < <(awk '$2 == "merge=ours" { sub(/^\//, "", $1); print $1 }' .gitattributes)
if (( ${#OURS_PATHS[@]} == 0 )); then
  echo "Error: no merge=ours rules found in .gitattributes — data is not protected." >&2
  exit 1
fi

echo "Fetching $REF from remote app..."
git fetch --quiet app --tags
BEFORE="$(git rev-parse HEAD)"

echo "Merging $REF (data stays from the current branch)..."
if ! git merge --allow-unrelated-histories -X ours --no-commit "$REF"; then
  echo "There are conflicts git could not resolve automatically. Resolve them manually," >&2
  echo "then run 'git commit' or 'git merge --abort' to roll back." >&2
  exit 1
fi

# Extra check: no protected path should have changed.
if [[ -n "$(git diff --cached --name-only "$BEFORE" -- "${OURS_PATHS[@]}")" ]]; then
  echo "Error: the merge touched data files! Rolling back." >&2
  git diff --cached --name-only "$BEFORE" -- "${OURS_PATHS[@]}" >&2
  git merge --abort
  exit 1
fi

if (( NO_COMMIT )); then
  echo "Changes are staged in the index — review 'git diff --cached' and run git commit."
else
  git commit --no-edit --quiet
  echo "Done: applied $REF updates, data preserved ($(git rev-parse --short HEAD))."
fi

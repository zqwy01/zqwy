#!/usr/bin/env bash
# Push code changes from zqwy-data back to zqwy-app.
# Run INSIDE a zqwy-data clone:
#   bash scripts/sync-code-to-app.sh [base-ref] [--push]
# By default base-ref = app/main. Only commits and only paths not marked as
# merge=ours in .gitattributes are sent to the app.
# Without --push, the verified copy of the app is left in a temporary directory
# for review; with --push, changes are pushed to the app's origin/main.
set -euo pipefail

ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"

BASE="app/main"
PUSH=0
for arg in "$@"; do
  case "$arg" in
    --push) PUSH=1 ;;
    -h|--help)
      echo "Usage: bash scripts/sync-code-to-app.sh [base-ref] [--push]" >&2
      exit 0 ;;
    *) BASE="$arg" ;;
  esac
done

APP_URL="${APP_LOCAL:-$(git remote get-url app 2>/dev/null || true)}"
if [[ -z "$APP_URL" ]]; then
  echo "Error: no 'app' remote (and APP_LOCAL is not set)." >&2
  exit 1
fi

mapfile -t OURS_PATHS < <(awk '$2 == "merge=ours" { sub(/^\//, "", $1); print $1 }' .gitattributes)
if (( ${#OURS_PATHS[@]} == 0 )); then
  echo "Error: no merge=ours rules found in .gitattributes — data filter is not working." >&2
  exit 1
fi
EXCLUDES=("${OURS_PATHS[@]/#/:(exclude)}")

git fetch --quiet app --tags

# The histories of zqwy-data and zqwy-app are independent, so "$BASE..HEAD"
# would include the entire data history. Find the last merge that brought in the
# app history (its second parent is an ancestor of $BASE), and export only the
# data commits after it along the first-parent line.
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
  echo "Error: no merge with $BASE history found. Run first:" >&2
  echo "  bash scripts/sync-app-to-data.sh $BASE" >&2
  exit 1
fi

TMP="$(mktemp -d /tmp/opencode/zqwy-sync-code.XXXXXX)"
mkdir -p "$TMP/patches"

echo "Exporting code changes: $DATA_BASE..HEAD (since the last sync with $BASE)"
git format-patch --quiet -o "$TMP/patches" "$DATA_BASE..HEAD" -- . "${EXCLUDES[@]}"

shopt -s nullglob
PATCHES=("$TMP/patches"/*.patch)
if (( ${#PATCHES[@]} == 0 )); then
  echo "No code changes to transfer."
  rm -rf "$TMP"
  exit 0
fi

# Double check: no protected path made it into the patches.
while IFS= read -r path; do
  for pattern in "${OURS_PATHS[@]}"; do
    if [[ "$path" == $pattern ]]; then
      echo "Error: protected path '$path' ended up in a patch. Aborting." >&2
      exit 1
    fi
  done
done < <(grep -h '^diff --git ' "${PATCHES[@]}" | sed -E 's|^diff --git a/(.*) b/.*$|\1|')

# Check for personal identifiers in added lines.
# Data files are already excluded by pathspec; here we catch attempts to put a
# personal URL or email directly into code. Synthetic URLs from unit tests
# (10000001/10000002) and the contact in npm's deprecation message (i@izs.me)
# are not considered personal.
SUSPECT="$(grep -h '^+' "${PATCHES[@]}" \
  | grep -Ei 'https?://[a-z0-9-]+\.bandcamp\.com|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|soundclick\.com/song/[0-9]+' \
  | grep -Ev '10000001|10000002|i@izs\.me' || true)"
if [[ -n "$SUSPECT" ]]; then
  echo "Error: personal data or external addresses found in a patch. Aborting." >&2
  printf '%s\n' "$SUSPECT" | head -10 >&2
  echo "Inspect patches: $TMP/patches" >&2
  exit 1
fi

echo "Cloning $APP_URL for verification..."
git clone --quiet "$APP_URL" "$TMP/app"

echo "Applying ${#PATCHES[@]} patch(es)..."
if ! git -C "$TMP/app" am --3way "${PATCHES[@]}"; then
  echo "Patch failed to apply. Copy for inspection: $TMP" >&2
  exit 1
fi

# Tests need dependencies (minification validation runs clean-css/terser).
if [[ -d "$ROOT/node_modules" ]]; then
  ln -s "$ROOT/node_modules" "$TMP/app/node_modules"
else
  (cd "$TMP/app" && npm ci --prefer-offline --no-audit --no-fund >/dev/null)
fi

echo "Verifying the app (npm test, verify:docs, verify:vendor)..."
(cd "$TMP/app" && npm test >/dev/null && node scripts/verify_docs.mjs && node scripts/verify_vendor.mjs)

if (( PUSH )); then
  git -C "$TMP/app" push origin HEAD:main
  rm -rf "$TMP"
  echo "Done: code changes pushed to $APP_URL (main)."
else
  echo "Done. Verified copy of the app: $TMP/app"
  echo "Push it with: git -C '$TMP/app' push origin HEAD:main"
  echo "or rerun with the --push flag."
fi

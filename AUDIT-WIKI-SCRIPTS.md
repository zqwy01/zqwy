# Audit of wiki track page generation scripts

- **Date:** 2026-11-17
- **Scope:** `/home/zqwy/smb/sda/apps/tiddlywiki/tiddlywiki-data`
- **Mode:** read-only. Page generators **were not run**, so `files/dev/pages` was
  not overwritten. Page selection was verified programmatically by importing
  functions from `scripts/templater_page.js`.
- **Goal:** separate current scripts from obsolete ones and determine what is
  worth porting to `zqwy`.

---

## Summary

1. **Current page generation is 5 code files + 2 templates:**
   `build-albums.js`, `build-singles.js`, `templater_page.js`,
   `builder/markdown.js`, `backend/templater/releases.json`,
   `templates/template.html`, `templates/menu.html`.
2. **The rest of `scripts/builder/`** consists of checks, previews, and an
   unused parallel rendering branch. It is not needed for the main build.
3. **The main problem is in the data, not the code.** The `music.releaseSize`
   field is filled for only 10 of 73 records (after deduplication: 2 albums and
   3 singles). The other 63 releases produce no pages.
4. **`buildPages()` does not clean the output directory.** `files/dev/pages`
   currently has 39 pages, while the current `releases.json` yields 28. 11 old
   pages (`new_tablet`, `the_remaining_one`) stay forever.
5. **`validate-releases.mjs` is failing:** 386 findings, exit code 1. It is not
   a build gate, but neither is it a green check.
6. **Documentation is partly outdated:** README references the constant
   `EXPECTED_RELEASES=17` and a nonexistent `scripts/build.sh`, and the build
   order skips the page generation step.

---

## 1. Two layers of the pipeline

"Wiki track generation" here means two distinct layers. They must not be
confused: the first prepares data, the second renders HTML.

```
RPP ──Reaper──▶ WAV
         │
         ▼
analyzer/*.mjs ──▶ projects.json, tracks.json, output/index.json
         │
         ▼
build-releases.mjs ──▶ backend/templater/releases.json
         │
         ▼
build-albums.js / build-singles.js
         │  (templater_page.js + builder/markdown.js)
         ▼
files/dev/pages/*.html
         │
         ▼
build_dist.sh ──▶ files/dist/
```

- **Data layer:** Reaper → analyzer → `output/index.json` →
  `releases.json`. Metadata, tags, ISRC, durations, and URLs live here.
- **Page layer:** `releases.json` + templates → HTML → minification.
  This is the layer usually called "wiki page generation".

---

## 2. Current chain

### 2.1. Page generation (core)

| Step | Command | Files | Status | Note |
|---|---|---|---|---|
| Albums | `node scripts/build-albums.js` | `build-albums.js`, `templater_page.js`, `builder/markdown.js`, `template.html`, `menu.html` | works | selects records with `releaseSize === "album"`; writes one album page + one page per track in `pages/<album>/` |
| Singles | `node scripts/build-singles.js` | same | works | selects `releaseSize === "single"`; writes `pages/<name>.html` |
| Engine | — | `scripts/templater_page.js` (909 lines) | current | `readJson`, `readTemplate`, `buildPages`, `getReleaseType`, `getFileName`, `collectAlbumPages`; imports only `builder/markdown.js` |
| Markdown | — | `scripts/builder/markdown.js` | current | `marked` + `sanitize-html`, the only module in `builder/` actually needed by the generators |
| Data | — | `scripts/backend/templater/releases.json` | current | 73 releases, 563 tracks; single source of truth for pages |
| Templates | — | `files/dev/templates/template.html`, `menu.html` | current | contract verified: 9 variables in `template.html` |
| Minification | `bash scripts/build_dist.sh` | `scripts/build_dist.sh` | works | `files/dev` → `files/dist`, `rm -rf dist`, then `terser`, `clean-css-cli`, `html-minifier-terser` |

### 2.2. Dependencies

| Where | What | Why |
|---|---|---|
| `scripts/package.json` | `marked ^18`, `sanitize-html ^2.17` | needed by `builder/markdown.js`; live in `scripts/node_modules` |
| root `package.json` | `terser`, `clean-css-cli`, `html-minifier-terser` | needed by `build_dist.sh` |
| root `package.json` | `express`, `serve-index` | only for `fileserver.js`, unrelated to pages |

### 2.3. Data (upstream, current, not required for rendering)

| Script | What it does | When needed |
|---|---|---|
| `backend/analyzer/render-rpp.mjs --render` | renders `.RPP` via Reaper, edits a project copy | when new/changed tracks appear |
| `backend/analyzer/metadata-audit.mjs --gaps` | reports metadata completeness | diagnostics |
| `backend/analyzer/tracks-scanner.mjs` | `tracks.json` | updating technical fields |
| `backend/analyzer/summary-scanner.mjs` | collection summary | diagnostics |
| `backend/templater/build-releases.mjs` | builds `releases.json` from `output/index.json` + `projects.json` + `tracks.json` | when wiki descriptions or the collection change |
| `catalog_analyzer/daemon.mjs` + `content.json` | wiki source of descriptions (54 releases) | updating editorial text |

All of these work with the external collection (`CATEGORY_ROOT`), not `files/`.
Pages can be rebuilt from an existing `releases.json` without them.

### 2.4. Checks

| Script | Result on 2026-11-17 | Conclusion |
|---|---|---|
| `builder/check-templates.mjs` | **exit 0** | 118 files, `dev`/`dist` consistent, template ↔ renderer contract green; `templates/player.html` is empty |
| `backend/templater/validate-releases.mjs` | **exit 1**, 386 findings | red; see section 5 |
| `builder/check_node.sh` | not run | manual `node --check` over `builder/` files |

---

## 3. Current but outside the build (manual / auxiliary)

| File | What it does | Why not in the build |
|---|---|---|
| `scripts/templater_background.mjs` | generates `files/dev/styles/backgrounds/*_background.css` from `templates/styles/background.css` | invoked manually; `build-albums`/`build-singles` do not call it. The template and generated backgrounds exist, and `template.html` references them |
| `scripts/builder/build-preview.mjs` | previews track pages in `files/dist/pages-preview` | separate manual run; uses `track.html` and `track-page-renderer.js` |
| `scripts/builder/check-templates.mjs` | checks templates and `dev`/`dist` | useful check, but not part of `build_dist.sh` |
| `scripts/catalog_analyzer/` | wiki source and update daemon | data upstream |
| `scripts/backend/analyzer/*` | audio, ISRC, loudness, ffprobe analysis | metadata upstream |
| `scripts/backend/templater/build-pond5.mjs`, `gen-pond5-listings.mjs`, `pond5-*.mjs` | Pond5 listings | distribution, not pages |
| `scripts/backend/templater/genre-tag-report.mjs` | cross-checks analyzer genres and tags | report |
| `scripts/builder/master-delivery.sh` | audio normalization for Pond5 | audio, not HTML |
| `scripts/builder/readfiles.sh` | ad-hoc file listing helper | ad-hoc |
| `scripts/build-context.sh` | `output/project-context.txt` from `files/dist` | auxiliary, but contains an outdated reference (see section 4) |

---

## 4. Obsolete, broken, and unused

| File | Verdict | Evidence |
|---|---|---|
| `scripts/backend/templater/validate-releases.mjs` | **red but working** | exit 1, 386 findings; checks `output/index.json` + `analyzer/projects.json`/`tracks.json` |
| `scripts/backend/templater/audit-audio-layout.mjs` | **broken** | references `scripts/backend/templater/normalize-audio-layout.mjs`, which does not exist (lines 6 and 501) |
| `scripts/build-context.sh` | **outdated reference** | its error suggests `$PROJECT_DIR/scripts/build.sh`; no such file exists, the current one is `scripts/build_dist.sh` |
| `scripts/.old/build.sh` | **obsolete duplicate** | 154 lines vs 225 in `build_dist.sh`; called by nobody |
| `scripts/normalize.mjs` | **legacy / reference-only** | never imported; its behavior was moved to `build-releases.mjs` (comments there confirm this) |
| `scripts/builder/index.js` | **unused barrel** | nobody imports `builder/index`; exports `build-pages`, `page-renderer`, `io` |
| `scripts/builder/build-pages.js`, `album-pages.js` | **dead branch** | reachable only through the unused `index.js`; the main build uses `buildPages` from `templater_page.js` |
| `scripts/builder/page-renderer.js` | **not for the main build** | used only by `check-templates.mjs` |
| `files/dev/templates/track.html` | **preview/check only** | `build-albums`/`build-singles` do not read it; needed by `build-preview.mjs` and the contract check |
| `files/dev/templates/player.html` | **empty** | 0 bytes; `check-templates.mjs` honestly prints "EMPTY IN DEV" |
| `scripts/backend/templater/check-render-identity.mjs`, `render-baseline.json` | **historical comparison** | compares HTML from `releases.json` with HTML from the old `music.json`; not needed for current generation |
| `scripts/rpp-tags-report.json`, `*.stale`, `projects.json`, `tracks.json` | **artifacts/caches** | results of analyzer runs, not code |
| `scripts/backend/templater/RPP/.venv/`, `demucs-env/`, `node_modules/` | **environment** | do not port |

### Documentation discrepancies

| Where | What it says | Reality |
|---|---|---|
| `README.md:139` | `validate-releases.mjs` fails on `EXPECTED_RELEASES=17` | the constant is now `EXPECTED_RAW_MUSIC_RECORDS = 20` (line 47); README is outdated |
| `README.md:140` | `build_dist.sh` mentions nonexistent `scripts/build.sh` | the current `build_dist.sh` has no such mention; the problem moved to `build-context.sh` |
| `README.md:112-130` | "Build order": metadata → `build-releases` → `build_dist` | skips `build-albums.js` / `build-singles.js`; without them pages are not updated |
| `README.md:89-92` | "Other": `build-albums`, `build-singles`, `normalize`, `build-context` | the main engine `templater_page.js` is not mentioned |
| `PIPELINE.md:206` | `templater_background.mjs` — "background page rendering" | actually generates CSS backgrounds, not HTML pages |
| `builder/build-preview.mjs:8` | "Writes to `files/preview/`" | actual path is `files/dist/pages-preview` (line 39); README and PIPELINE describe it correctly |

---

## 5. Data state and why the output is stale

### 5.1. `releases.json`

| Metric | Value |
|---|---:|
| releases | 73 |
| tracks in `trackList` | 563 |
| records in `output/index.json` (music) | 20 (expects `EXPECTED_RAW_MUSIC_RECORDS = 20`) |
| analyzer projects | 81 |
| **with `releaseSize`** | **10 records** |
| — album | 4 records → **2 unique** (`kuzya`, `someone`) |
| — single | 6 records → **3 unique** (`algiz`, `biela`, `joker`) |
| **without `releaseSize`** | **63 releases** |

`getReleaseType()` returns `null` unless `music.releaseSize` is the string
`"album"` or `"single"`. Such releases are silently skipped by both generators.

### 5.2. What would be generated now

Calculated via `collectAlbumPages()` and `getFileName()`:

| Group | Unique files |
|---|---:|
| `kuzya/` (album + 15 tracks) | 16 |
| `someone/` (album + 9 tracks, one file matches the album name) | 9 |
| `algiz.html`, `biela.html`, `joker.html` | 3 |
| **Total** | **28** |

### 5.3. What is in `files/dev/pages`

| Directory | Files | Date |
|---|---:|---|
| `kuzya/` | 16 | 2026-11-17 00:02 |
| `someone/` | 9 | 2026-11-17 00:02 |
| root (`algiz`, `biela`, `joker`) | 3 | 2026-11-17 00:02 |
| `new_tablet/` | 6 | 2026-10-16 00:01 |
| `the_remaining_one/` | 5 | 2026-10-05 00:01 |
| **Total** | **39** | |

**11 files from `new_tablet` and `the_remaining_one` are stale.** They are not
in the current selection (those releases have no `releaseSize`), but they are
not deleted either: `buildPages()` only writes files and skips existing paths
via `createdPaths`, and does not clean the output directory. `build_dist.sh`
deletes `files/dist`, but not `files/dev/pages`, so the junk also lands in
`dist`.

`files/dev/pages` and `files/dist/pages` are currently consistent (39 files
each) — meaning the old pages already made it into the build.

### 5.4. `validate-releases.mjs`

- exit code **1**, **386** findings.
- Link statuses: `candidate` 60, `track-only` 2, `unmatched` 10,
  `unresolved` 1.
- First finding: "NO releaseSize (page will not be created): 63".
- The "creating a page: 10" line in the report counts records, not unique
  pages; duplicates (`algiz`, `biela`, `Джокер`, `kuzya`, `someone` twice each)
  are visible right in the list.
- The script is useful as diagnostics, but **must not be a build gate** until
  the data is cleaned up.

### 5.5. `check-templates.mjs`

Green: 118 files, `dev`/`dist` consistent, minified files intact, template ↔
renderer contract satisfied. The only finding is the empty
`templates/player.html`, which does not fail the check.

---

## 6. What to port to `zqwy`

### 6.1. Minimal set for page generation

Order: from required to optional.

| # | What | From | To (proposed) |
|---|---|---|---|
| 1 | `build-albums.js`, `build-singles.js` | `scripts/` | `zqwy/scripts/wiki/` |
| 2 | `templater_page.js` | `scripts/` | `zqwy/scripts/wiki/` |
| 3 | `builder/markdown.js` | `scripts/builder/` | `zqwy/scripts/wiki/builder/` |
| 4 | `releases.json` | `scripts/backend/templater/` | `zqwy/data/wiki/` |
| 5 | `template.html`, `menu.html` | `files/dev/templates/` | `zqwy/dev/templates/wiki/` |
| 6 | `scripts/package.json` → `marked`, `sanitize-html` | `scripts/` | separate `package.json` or root dependencies |
| 7 | `build_dist.sh` | `scripts/` | adapt for `dev/`/`dist/` |
| 8 | Assets referenced by `template.html` | `files/dev/styles/`, `files/dev/scripts/containers/`, `files/src/` | `zqwy/dev/` |

Minimal page assets (from `template.html`):

- styles: `styles/style.css`, `styles/selection.css`, `styles/fonts/font.css`,
  `styles/containers/{cover,markdown,menu,player,tags,tracklist}/…`,
  `styles/backgrounds/<release>_background.css`;
- scripts: `scripts/containers/menu/menu.js`,
  `scripts/containers/player/player_mini.js`,
  `scripts/containers/player/player_switcher.js`,
  `scripts/containers/tracklist/tracklist.js`,
  `scripts/containers/markdown/markdown_images.js`;
- media: `files/src/tracks/`, `files/src/covers/`, `files/src/icons/`,
  `files/src/fonts/`.

**Important:** `zqwy` is a portal, not a music catalog. Porting requires a
separate decision on where to put the pages (`/music/`?) and how to link them
with the portal. Nothing was copied as part of this audit.

### 6.2. What not to port

- `scripts/backend/analyzer/**` — only needed to rebuild `releases.json` from
  the external collection; not required for rendering pages.
- `scripts/backend/templater/build-*.mjs`, `pond5-*.mjs`,
  `genre-tag-report.mjs` — distribution and reports.
- `scripts/normalize.mjs`, `scripts/.old/build.sh` — legacy.
- `scripts/builder/index.js`, `build-pages.js`, `album-pages.js` —
  unused branch.
- `validate-releases.mjs` — currently red; fix the data first, then the check.
- `build-preview.mjs`, `track.html` — only if track page previews are needed.

---

## 7. Recommended fix order (not performed)

1. **Decide the fate of `releaseSize`.** Either fill it for the 63 releases, or
   add an explicit "no `releaseSize` → no page" rule to the generators with a
   clear report and removal of stale files.
2. **Add output cleanup.** Either `rm -rf files/dev/pages` before generation, or
   maintain a manifest of created files and delete everything absent from it.
   Otherwise `new_tablet` and `the_remaining_one` remain in the build.
3. **Sort out `validate-releases.mjs`.** Update constants and docs, decide which
   of the 386 findings are real, and only then make the check a gate.
4. **Fix/remove outdated references:** `build-context.sh` →
   `build_dist.sh`; `audit-audio-layout.mjs` → either implement
   `normalize-audio-layout.mjs` or remove the promise from the script.
5. **Update README.md and PIPELINE.md** according to the list in section 4.
6. **Delete/archive** `scripts/.old/build.sh` and the unused
   `builder/index.js` if they are not needed as history.
7. **Only after that**, port the minimal set to `zqwy` and adapt the paths.

---

## Appendix. How this was verified

Read-only, without running the generators:

```bash
# syntax and imports
node --check scripts/build-albums.js
node --check scripts/build-singles.js
node --check scripts/templater_page.js   # import also confirms marked/sanitize-html

# page selection (importing functions, no writes)
# getReleaseType: album 4, single 6, null 63
# collectAlbumPages + getFileName: 28 unique files
# existing: 39; extra: 11 (new_tablet 6, the_remaining_one 5)

# checks
node scripts/builder/check-templates.mjs          # exit 0
node scripts/backend/templater/validate-releases.mjs  # exit 1, 386 findings
```

Key files the report relies on:

- `scripts/build-albums.js`, `scripts/build-singles.js`
- `scripts/templater_page.js` (lines 55-100 — `getReleaseType`, 560-909 —
  `buildPages`)
- `scripts/builder/markdown.js`
- `scripts/backend/templater/releases.json`
- `scripts/backend/templater/build-releases.mjs`
- `scripts/build_dist.sh`, `scripts/.old/build.sh`
- `files/dev/templates/{template,menu,track,player}.html`
- `README.md`, `PIPELINE.md`

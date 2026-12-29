# zqwy

A personal search portal and offline library: search across your own data, music
with a universal player, wiki notes with a link graph and dictionary, a link
catalog, and small games. The app builds into a static site `dist/`, works as a
PWA (with a full local library download), in Docker, and in a desktop wrapper.
Version: **1.6.31**.

## App and data

This repository contains **application code only** (`dev/`, `scripts/`,
`tests/`, configs, and empty starter data in `dev/data/`). Personal notes,
music, covers, links, and the indexes, catalogs, and game charts generated from
them live in a separate public repository
[**zqwy01/zqwy-data**](https://github.com/zqwy01/zqwy-data) (renamed from the
original `zqwy`, history and branches preserved) and never appear here — neither
in the working tree nor in commit history.

Without data, the app builds and runs with empty catalogs; tests that require
real `.md` notes are automatically skipped.

A clean build of this repository is automatically published to GitHub Pages:
**https://zqwy01.github.io/zqwy-app/** (`Deploy zqwy to GitHub Pages` workflow).
`Release artifacts` builds a Docker image and desktop packages
(`.deb`/`.rpm`/`.exe`) with neutral icons from `dev/src/icons/`; browser E2E
scenarios that need real notes/albums only run when `src/notes/` is present.

To work on the code **with your own data** without adding it to this repository:

```bash
git clone https://github.com/zqwy01/zqwy-data.git
cd zqwy-app
bash scripts/with-data.sh --attach ../zqwy-data
# ... development, npm run build, tests ...
bash scripts/with-data.sh --detach   # restore empty starter data before committing
```

`--attach` symlinks `src/` to the data repository and copies the generated
`dev/data/*.json`, note and wiki pages, game catalogs/charts, and
`scripts/.covers-manifest.json`; `--detach` removes the symlink and restores the
empty starter files. Do not commit data files to this repository — `src/` and
generated data are ignored in `.gitignore`.

## Syncing app and data

`zqwy-app` is the clean code upstream; `zqwy-data` is the working repository
with your data and a copy of the code. Shared code is byte-identical in both;
personal paths are listed in [`.gitattributes`](./.gitattributes) with
`merge=ours` (`src/`, `dev/data/*.json`, generated pages/catalogs/charts,
`scripts/.covers-manifest.json`, plus `Dockerfile`, `.gitignore`, and
`README.md` — their `zqwy-data` versions are preserved on any update coming
from the app).

Once in your `zqwy-data` clone:

```bash
git remote add app https://github.com/zqwy01/zqwy-app.git
git config merge.ours.driver true
```

**App updates → your data** (in the `zqwy-data` clone, clean working tree):

```bash
bash scripts/sync-app-to-data.sh app/main          # or a tag, e.g. app/v1.6.32
# with --no-commit the changes stay staged for review
```

The script performs a 3-way merge, forcibly keeps every protected path from the
current `HEAD`, and aborts the merge if any of them changed.

**Code edits in your data → app** (in the `zqwy-data` clone):

```bash
bash scripts/sync-code-to-app.sh app/main          # prepare and inspect the patch
bash scripts/sync-code-to-app.sh app/main --push   # push directly to zqwy-app
```

Only data-repo commits after the last merge with `app/main` history and only
unprotected paths are exported (`git format-patch` with exclusions →
`git am --3way` in a `zqwy-app` clone). Before applying, patches are checked for
known personal identifiers and run `npm test`, `verify:docs`, and
`verify:vendor`. Personal Bandcamp/SoundClick maps live in
`dev/data/music-platforms.json`, so code files stay identical in both repos and
no data leaks.

## Why this exists

This is neither a blog nor a CMS, but a personal archive you can open offline
and search quickly:

- **Search** across pages, notes, releases, tracks, games, and words, with
  RU/EN/ET synonyms and query persistence.
- **Music**: release and track catalog, covers, fullscreen cover view, queue,
  downloads, and a single player that survives SPA transitions and supports
  multiple playback engines and effects.
- **`zqwy` notes**: sources in `src/notes/**/*.md`, feed and section tree, link
  graph, dictionary and word graph, translations in `en`/`et`/`de`/`myv`.
- **Links, games, radio**: separate modules sharing one menu, search, and player.
- **Offline**: a service worker caches the shell and data, and a settings button
  downloads the entire library; the PWA can be installed as an app.

Visitors need neither a server nor an account: the entire site is static files.
Development happens in `dev/` with generators in `scripts/`; edits in `dist/`
are lost on the next build.

## Quick start

```bash
npm install

# dev server (default http://127.0.0.1:8080/dev/)
# DEV_ALLOW_WRITE=1 enables the write API for the notes editor
DEV_ALLOW_WRITE=1 npm run serve:dev

# full static site build into dist/
npm run build
npm run serve:dist       # http://127.0.0.1:8080/

# refresh release availability status on Bandcamp (also runs during build)
npm run bandcamp:status

# refresh track availability status on SoundClick (keeps previous status on antibot;
# -- --confirm-known writes addresses from exact maps confirmed manually)
npm run soundclick:status

# checks
npm test                 # unit tests for scripts and the dev server
npm run test:e2e         # Playwright against the dev server
npm run test:e2e:dist    # Playwright against the built dist/
npm run verify:docs      # version and npm scripts in README.md
npm run verify:graph     # notes graph
npm run verify:vendor    # local vendored libraries
```

## Notes editor

In dev mode, `/dev/modules/wiki/zqwy/` loads the editor from
`scripts/devtools/notes-editor/` (it is excluded from `dist/`). Buttons appear in
the `note-preview` feed, the tree, and note pages: open fullscreen, edit
markdown with live preview, copy MD, download `.md`, delete; plus "New note" in
the header.

Saving writes to the source `.md` in `src/notes/ru/` and triggers a sequential
rebuild of notes, graph, dictionary, and search index. Writes are allowed only
for the local client with `DEV_ALLOW_WRITE=1` and the process token. See
`scripts/devtools/notes-editor/README.md` for details.

## Project layout

Brief map:

| Path | Purpose |
|---|---|
| `dev/` | site sources: HTML, styles, scripts, data, PWA manifest |
| `dev/modules/` | sections: `music`, `wiki`, `links`, `game`, `radio` |
| `scripts/` | `dist/` build, data generators, dev server, packaging, checks |
| `scripts/devtools/notes-editor/` | dev-only notes editor |
| `dev/data/*.json` | empty starter data (replaced with `zqwy-data` on `--attach`) |
| `src/` | **not stored here**: notes, audio, covers, and icons from `zqwy-data` |
| `dist/` | generated static build (not in git) |
| `artifacts/` | temporary packaging output (not in git) |
| `tests/e2e/` | Playwright user-flow tests |

The full description of every file, generators, editing rules, Docker, GitHub
Pages, PWA, and platform packaging lives in
`src/notes/ru/it/osi/application/software/note_editor/zqwy/structure.md` in the
`zqwy01/zqwy-data` repository.

## Deployment

- **Local / Docker**: `docker-compose.yaml` and `Dockerfile` run dev mode with
  the editor or a static `dist/` (details in `structure.md`).
- **GitHub Pages**: `.github/workflows/deploy-pages.yml` publishes `dist/`
  without the dev editor.
- **Desktop**: `npm run package:deb` / `package:rpm` / `package:exe` build
  packages with an Electron wrapper that serves `dist/` over local HTTP.
- **GitHub Releases**: `.github/workflows/release.yml` builds `.deb`, `.rpm`,
  `.exe`, and a Docker image (GHCR + archive) on push to
  `main`/`master`/`work`, on `v*` tags, or on manual dispatch, and publishes
  them to a release with `SHA256SUMS`.
- **Vercel**: configuration in `vercel.json`, built via `npm run build`.

## License and provenance

Personal project: data, notes, music, and design belong to the author.
Third-party libraries are pinned locally in `dev/scripts/vendor/` and described
in their manifests.

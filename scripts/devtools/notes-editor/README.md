# Dev-only note editor

These files intentionally live **outside** `dev/` (in `scripts/devtools/notes-editor/`) so that `scripts/build_dist.sh`
(`cp -a dev/. dist/`) and the Docker build never include the editor in `dist/`,
`.deb`, or the packed Electron app.

- `notes-editor.js` — markdown toolbar, split (textarea + preview) and combined
  single-field live-preview modes, saving via the dev API, plus buttons for
  creating/copying/downloading/deleting notes.
- `notes-editor.css` — styles for the buttons and modal window.

The server `scripts/dev-server.mjs` injects tags with the `data-zqwy-dev-editor`
attribute only into `/dev/modules/wiki/zqwy/...` HTML responses and serves these
files at `/__dev/notes-editor.js` and `/__dev/notes-editor.css`.

## Buttons

On note pages, in the tree, and in the home-page preview (`modules/wiki/zqwy`)
the following actions appear:

| Button | Action |
|---|---|
| ⛶ На весь экран | shared full-screen reading mode for `dev/` and `dist/` from `dev/modules/wiki/scripts/note-fullscreen.js`; in dev it also offers the `✎` button to enter the editor, and `Esc` or `✕` closes the view |
| ✎ Редактировать | opens the markdown with a toolbar and live preview, saves to the source `.md`; also available from full-screen reading mode in dev |
| ⧉ Копировать MD | copies the source markdown to the clipboard |
| ↓ Скачать .md | downloads the source `.md` as a file |
| 🗑 Удалить | after confirmation, deletes the RU source and all existing translations, then rebuilds the pages/graph/index |

The editor window header has a ⛶ / ⤡ «Развернуть / Свернуть на весь экран» toggle
(`toggleFullscreen`): it expands the editor via `clip-path` from its windowed rect
to the full viewport and shrinks it back symmetrically on exit (either `⤡` or
`Esc`). All clip insets are computed relative to the fullscreen dialog's own
border box (not the viewport), and on collapse the `.is-fullscreen` classes and
the `fill: "forwards"` tween are removed/cancelled atomically on finish — no
residual `clip-path` is left behind to crop edges or block header/footer buttons.
Pressing `Esc` in fullscreen exits fullscreen back to the windowed editor (even
mid-toggle it reverses cleanly); pressing `Esc` again closes the dialog. The
shared READ overlay (`note-fullscreen.js`) also collapses from its live
`clip-path` back to its trigger button (`data-zqwy-reveal="collapse"`), removes
its backdrop automatically (with a fallback timer so it can never hang), and
releases `ze-overlay-open` only when no other overlay remains. On narrow screens
`.ze-dialog` has `min-width: 0` and `.ze-footer` wraps so every action stays on
screen.

Inside the «Blog · timeline» block there is a ＋ «New note» button that opens a
compact inline composer right in the timeline: title, section (with a datalist of
existing sections), creation date, and a small markdown textarea. It can create the
note directly (Ctrl/⌘+Enter, Esc closes) or expand into the full editor dialog via
the ⤢ button — the entered values and text are carried over.

Opening and closing the inline composer is animated (height, opacity, and the
plus/× glyph); after creating a note, the rebuilt blog card scrolls into view
with a short highlight animation. Both respect `prefers-reduced-motion`.

The full editor dialog also asks for a title, a section, a creation date, and a
modification date (both default to today and can be edited manually). The section
and dates are written immediately into the front matter in the textarea, and the
fields stay in sync in both directions when changed. It then creates
`src/notes/ru/<section>/<slug>.md`.

When editing an existing note, the same `created` and `modified` fields are available
and synced with the front matter: dates can be changed the same way as when creating
a note. After saving, the blog timeline (`Blog · timeline`) is rebuilt automatically
and sorts cards by creation date, newest first; `note-preview-date` shows
`created: YYYY-MM-DD / modified: YYYY-MM-DD`.

The modal also contains «Копировать MD», «Скачать .md», and «Удалить»;
keyboard shortcuts: `Ctrl+B/I/K`, `Ctrl+S` (save/create), `Ctrl+Z/Y`, `Esc`
(exits fullscreen first if fullscreen, otherwise closes).

## Dialog open / close animation

Opening and closing the full editor dialog (`buildDialog` / `openCreateDialog` /
`closeEditor`) is animated via the Web Animations API on `clip-path` and
`opacity` (no layout reflow, `boundingBox` stays exact):

- **Open** (~320 ms, `cubic-bezier(.22, .85, .2, 1)`, `data-ze-motion="open"` on
  `.ze-backdrop`): the dialog `clip-path` reveals from the clicked trigger button
  (edit / create / inline-composer expand) to the dialog's own box; the backdrop
  fades in and `.ze-panes` gently fades in with a short delay. When the editor is
  opened from the READ overlay (`zqwy:note-edit`, no trigger element), it reveals
  from a slightly smaller centered frame. All open animations use
  `fill: "backwards"`, so once finished no `clip-path` or inline style remains on
  the dialog (`toggleFullscreen` likewise cleans up its own `data-ze-reveal` and
  animation state once the expand/collapse transition settles).
- **Close** (~210 ms, `cubic-bezier(.4, 0, .8, 1)` collapse + `ease-in` fade,
  `data-ze-motion="close"` and `.is-closing` on `.ze-backdrop`): `closeEditor`
  detaches logically right after the dirty-check `confirm` (so typing, `Esc` and
  clicks pass straight to the page), marks the backdrop `inert`, `aria-hidden`
  and `pointer-events: none`, and shrinks the dialog clip back toward the trigger
  button (or its position at open time, or a centered inset fallback) while the
  backdrop fades out. Scroll lock (`ze-overlay-open`) is released only when the
  backdrop is actually removed from the DOM, and focus returns to the trigger
  button if no new dialog opened meanwhile.
- Rapid close → reopen, mid-open `Esc`, and toggling fullscreen mid-open cancel
  any competing open animations cleanly without leftover layers or stuck
  styles. After Save / Create the page reload waits for the close animation to
  finish. With `prefers-reduced-motion: reduce` opening and closing are instant.

## Editor view modes (split / live)

The toolbar on the right has a view mode switcher (`role="group"`, buttons
`[data-ze-mode="split"]` and `[data-ze-mode="live"]` with `aria-pressed`):

- **Split** (`split`, default) — the classic two-pane layout: Markdown
  `<textarea class="ze-textarea">` on the left and the server-rendered
  `.ze-preview` (`POST /__dev/api/preview`) on the right (stacked on narrow screens,
  `max-width: 820px`). A draggable divider (`.ze-splitter`, `role="separator"`)
  sits between the panes: drag it horizontally on wide screens (or vertically on
  narrow stacked screens) to resize both panes. The split fraction is clamped to
  20–80%, persists in `localStorage` (`zqwy.notesEditor.splitRatio.v1`, `{x, y}`)
  separately for horizontal and vertical layouts, and resets to 50/50 on
  double-click. Keyboard: focus the separator and use `ArrowLeft`/`ArrowRight`
  (or `ArrowUp`/`ArrowDown` when stacked) by 3% (`Shift` = 10%), `Home`/`End` for
  20%/80%. The divider is hidden and its inline grid tracks cleared in `live` mode.
- **Live** (`live`, «единое поле») — a single `contenteditable` surface
  (`.ze-live`, `role="textbox"`) where Markdown is typed directly and rendered
  in place without a server round-trip. The `<textarea>` and preview panes are
  hidden; `<textarea>` remains the canonical value/history model.

Behavior in live mode:

- **Source reveal on cursor / selection**: only lines under the caret or inside
  the selection show raw Markdown (`#`, `**`, `*`, `` ` ``, `- `, link brackets);
  every other line renders formatted inline. Selecting several lines (drag or
  `Shift` + arrows) reveals raw markup on all intersected lines.
- **Front matter** (`---` block) always stays raw in a muted monospace block at
  the top; it never renders as Markdown. The date fields (`created`, `modified`)
  and section input sync with it in both directions as in split mode.
- **Code blocks and tables**: clicking or selecting inside a fenced code block
  or a pipe table reveals the raw source lines of that whole block (including
  fences / separator row); moving the caret outside renders the block again
  (`<pre>`-like lines, table grid with alignment). Setext `---` underlines and
  5+ `#` hashes follow `markdownToHtml` (plain paragraph text).
- **Toolbar & shortcuts**: Bold/Italic/Link/Code/Heading/List/Table/Code block
  buttons, `Ctrl/⌘+B/I/K`, `Ctrl/⌘+Z` / `Ctrl/⌘+Y` (or `Ctrl+Shift+Z`), and
  `Ctrl/⌘+S` work on the live selection. `Tab` indents the current line (or all
  selected lines) by two spaces; `Shift+Tab` outdents. `Enter` continues `-`,
  `*`, `+` and `- [ ]` lists (and removes an empty item's marker), `Shift+Enter`
  inserts a plain line break. Copy/cut/paste transfer raw Markdown, and clicking
  links in live mode places the caret instead of navigating.
- **Switching & persistence**: switching back to `split` preserves the exact
  text and selection and refreshes `.ze-preview`. Save, Copy MD, Download .md,
  dirty-check on `Esc`/close, and Undo/Redo all flush the live surface first.
  The last chosen mode is stored in `localStorage` under
  `zqwy.notesEditor.viewMode.v1` and restored when the editor opens again.

Switching between modes is animated (~280 ms, matching the fullscreen toggle
duration) via the Web Animations API on `clip-path`, `transform`, and `opacity`
(no text scaling/reflow):

- **Split → Live** (`data-view-transition="split-to-live"` on `.ze-panes`): the
  preview pane slides over the Markdown pane and dissolves while the live
  surface clip-reveals from the Markdown rect to the full panes area; the
  divider fades out.
- **Live → Split** (`data-view-transition="live-to-split"`): two non-interactive
  snapshots of the live surface open like curtains from the divider seam to the
  outer edges, uncovering the Markdown and Preview panes while the divider fades
  in. On stacked narrow screens (`max-width: 820px`) the curtains open vertically.
- Temporary snapshot clones (`.ze-pane-ghost`, `.ze-splitter-ghost`) are
  `inert`, `aria-hidden`, `pointer-events: none`, have their own classes (so real
  pane selectors never match them), and are removed as soon as the animations
  finish, on rapid re-switch, or when the dialog closes. Pane snapshot contents
  live inside a closed shadow root (`mode: "closed"`) with an inline copy of the
  document stylesheet rules, so inner `.ze-textarea` / `.ze-preview` / `.ze-live`
  / `.ze-live-line` / `[data-line]` elements keep exact styling without ever
  matching editor or test locators while a transition is running. With
  `prefers-reduced-motion: reduce` switching stays instant (no ghosts/animations).

In live mode, DOM nodes are `.ze-live-line` blocks (one per source line,
`data-line` = 0-based line index): `.is-raw` for source-revealed lines and
`.is-rendered` with `data-rendered="html"` for formatted lines.

## API (dev server only)

- `GET /__dev/api/note?slug=…&lang=…` → `{slug, relative, lang, fallback, path, title, created, date, modified, text}`
- `POST /__dev/api/note` → `{slug, relative, lang, text, keepModified?}` — writes to the source;
  `created: YYYY-MM-DD` is preserved on edits, `modified: YYYY-MM-DD` is updated to
  today on a normal edit, while manually set dates (in front matter or via the form
  fields, `keepModified: true`) are preserved; when creating a new note, both dates
  are filled in automatically;
  the `src/notes/` watcher (`scripts/lib/note-date-watcher.mjs`) does the same
  for files created or edited outside the editor, and converts dropped `.txt`
  notes to `.md` (without overwriting an existing `.md`) before filling dates
- `POST /__dev/api/preview` → `{text}` → `{html}` (shared `markdownToHtml`, `# …` headings are not stripped)
- `GET /__dev/api/sections` → `{sections: [...]}`
- `POST /__dev/api/note/create` → `{section, title, created, text}` — a new `.md` with
  `created`, `modified`, and `section` in the front matter; both dates come from the
  supplied `created` value and the textarea front matter
- `POST /__dev/api/note/delete` → `{slug, relative}` — deletes all sources
- `GET /__dev/api/ping` → `{ok, writeEnabled}` — checks that the server is up

A successful write/create/delete returns `{ok: true, saved: true,
regenerated: true, status: "published", rebuild: {...}}`. If the rebuild
fails, the source remains written and the response is `500` with `{ok: false, saved: true,
regenerated: false, status: "failed", error, rebuild}`: `error` and
`rebuild.stage` indicate which generator failed. While a build is running,
concurrent saves wait in the queue and rebuild the latest source version.

Writing and deletion are protected by three conditions: the server is started with
explicit `DEV_ALLOW_WRITE=1`, the client is local (`127.0.0.1`/`::1`), and the
request carries the process token. The token is generated at startup, injected into
HTML only for local clients (`window.__ZQWY_DEV__`), and sent in the
`X-Zqwy-Dev-Token` header (or `Authorization: Bearer …`). `DEV_WRITE_TOKEN` sets
a stable token manually. Requests without `Origin` do not bypass the check: without
a token they get `401`, and cross-origin or external addresses get `403`.

Paths are checked against known slugs/relative paths and never escape
`src/notes/<en|et|de|myv|ru>`. Private `bio/job` notes cannot be edited or
deleted.

## Verification after building

`dist/` must contain none of the markers `data-zqwy-dev-editor`,
`/__dev/notes-editor`, `notes-editor.js`, `notes-editor.css`. `build_dist.sh`
performs this check in a fail-closed manner.

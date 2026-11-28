/*
 * notes-editor.js — dev-only markdown editor for zqwy notes.
 * Marker: data-zqwy-dev-editor
 *
 * This file is served by scripts/dev-server.mjs from /__dev/notes-editor.js and
 * injected only into /dev/wiki/zqwy/ HTML responses. It is never part of dist/.
 */
const API = "/__dev/api";
const LANG = String(document.documentElement.lang || "ru").slice(0, 2);

const I18N = {
  ru: {
    editor: "Редактор заметки", edit: "Редактировать", editTitle: "Редактировать исходный markdown",
    preview: "Предпросмотр", save: "Сохранить", saving: "Сохраняю…", saved: "Сохранено, обновляю страницу…",
    cancel: "Отмена", close: "Закрыть", discard: "Отменить несохранённые правки?",
    devHint: "DEV: правка пишется в исходный .md и пересобирает страницы.",
    fallbackHint: "Перевод отсутствует — редактируется канонический RU-файл.",
    loadError: "Не удалось загрузить заметку", saveError: "Не удалось сохранить",
    previewError: "Предпросмотр недоступен",
    boldTitle: "Жирный (Ctrl+B)", italicTitle: "Курсив (Ctrl+I)", strikeTitle: "Зачёркнутый",
    codeTitle: "Код в строке", h1Title: "Заголовок 1", h2Title: "Заголовок 2", h3Title: "Заголовок 3",
    quoteTitle: "Цитата", ulTitle: "Маркированный список", olTitle: "Нумерованный список",
    nestedTitle: "Вложенный список", taskTitle: "Список задач", linkTitle: "Ссылка (Ctrl+K)",
    imageTitle: "Изображение", codeBlockTitle: "Блок кода", tableTitle: "Таблица",
    hrTitle: "Разделитель", undoTitle: "Отмена (Ctrl+Z)", redoTitle: "Повтор (Ctrl+Y)",
    boldText: "жирный", italicText: "курсив", strikeText: "зачёркнутый", codeText: "код",
    linkText: "текст ссылки", imageText: "описание", column: "Колонка", codeHere: "код здесь",
  },
  en: {
    editor: "Note editor", edit: "Edit", editTitle: "Edit the source markdown",
    preview: "Preview", save: "Save", saving: "Saving…", saved: "Saved, reloading the page…",
    cancel: "Cancel", close: "Close", discard: "Discard unsaved changes?",
    devHint: "DEV: edits are written to the source .md and rebuild the pages.",
    fallbackHint: "No translation yet — editing the canonical RU file.",
    loadError: "Could not load the note", saveError: "Could not save the note",
    previewError: "Preview unavailable",
    boldTitle: "Bold (Ctrl+B)", italicTitle: "Italic (Ctrl+I)", strikeTitle: "Strikethrough",
    codeTitle: "Inline code", h1Title: "Heading 1", h2Title: "Heading 2", h3Title: "Heading 3",
    quoteTitle: "Quote", ulTitle: "Bullet list", olTitle: "Numbered list",
    nestedTitle: "Nested list", taskTitle: "Task list", linkTitle: "Link (Ctrl+K)",
    imageTitle: "Image", codeBlockTitle: "Code block", tableTitle: "Table",
    hrTitle: "Divider", undoTitle: "Undo (Ctrl+Z)", redoTitle: "Redo (Ctrl+Y)",
    boldText: "bold", italicText: "italic", strikeText: "strikethrough", codeText: "code",
    linkText: "link text", imageText: "description", column: "Column", codeHere: "code here",
  },
  de: {
    editor: "Notiz-Editor", edit: "Bearbeiten", editTitle: "Markdown-Quelle bearbeiten",
    preview: "Vorschau", save: "Speichern", saving: "Speichern…", saved: "Gespeichert, Seite wird neu geladen…",
    cancel: "Abbrechen", close: "Schließen", discard: "Nicht gespeicherte Änderungen verwerfen?",
    devHint: "DEV: Änderungen werden in die .md-Quelle geschrieben und die Seiten neu gebaut.",
    fallbackHint: "Keine Übersetzung vorhanden — die kanonische RU-Datei wird bearbeitet.",
    loadError: "Notiz konnte nicht geladen werden", saveError: "Notiz konnte nicht gespeichert werden",
    previewError: "Vorschau nicht verfügbar",
    boldTitle: "Fett (Strg+B)", italicTitle: "Kursiv (Strg+I)", strikeTitle: "Durchgestrichen",
    codeTitle: "Inline-Code", h1Title: "Überschrift 1", h2Title: "Überschrift 2", h3Title: "Überschrift 3",
    quoteTitle: "Zitat", ulTitle: "Aufzählung", olTitle: "Nummerierte Liste",
    nestedTitle: "Verschachtelte Liste", taskTitle: "Aufgabenliste", linkTitle: "Link (Strg+K)",
    imageTitle: "Bild", codeBlockTitle: "Codeblock", tableTitle: "Tabelle",
    hrTitle: "Trennlinie", undoTitle: "Rückgängig (Strg+Z)", redoTitle: "Wiederholen (Strg+Y)",
    boldText: "fett", italicText: "kursiv", strikeText: "durchgestrichen", codeText: "Code",
    linkText: "Linktext", imageText: "Beschreibung", column: "Spalte", codeHere: "Code hier",
  },
};

function tr(key) {
  return (I18N[LANG] || I18N.ru)[key] || I18N.ru[key] || key;
}
function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[ch]);
}
function safeDecode(value) {
  try { return decodeURIComponent(value); } catch { return value; }
}
function slugFromHref(href) {
  if (!href) return "";
  try {
    const pathname = new URL(href, window.location.href).pathname;
    const file = pathname.split("/").pop() || "";
    return safeDecode(file.replace(/\.html?$/i, ""));
  } catch { return ""; }
}
function slugFromLocation() {
  return safeDecode((window.location.pathname.split("/").pop() || "").replace(/\.html?$/i, ""));
}

const TOOLBAR = [
  { name: "bold", html: "<strong>B</strong>", title: "boldTitle" },
  { name: "italic", html: "<em>I</em>", title: "italicTitle" },
  { name: "strike", html: "<s>S</s>", title: "strikeTitle" },
  { name: "code", html: "<code>&lt;/&gt;</code>", title: "codeTitle" },
  { sep: true },
  { name: "h1", html: "H1", title: "h1Title" },
  { name: "h2", html: "H2", title: "h2Title" },
  { name: "h3", html: "H3", title: "h3Title" },
  { name: "quote", html: "❝", title: "quoteTitle" },
  { sep: true },
  { name: "ul", html: "•—", title: "ulTitle" },
  { name: "ol", html: "1.", title: "olTitle" },
  { name: "nested", html: "↳•", title: "nestedTitle" },
  { name: "task", html: "☑", title: "taskTitle" },
  { sep: true },
  { name: "link", html: "🔗", title: "linkTitle" },
  { name: "image", html: "🖼", title: "imageTitle" },
  { name: "codeblock", html: "```", title: "codeBlockTitle" },
  { name: "table", html: "▦", title: "tableTitle" },
  { name: "hr", html: "—", title: "hrTitle" },
  { sep: true },
  { name: "undo", html: "↶", title: "undoTitle" },
  { name: "redo", html: "↷", title: "redoTitle" },
];

const state = {
  dialog: null, textarea: null, preview: null, status: null, saveButton: null,
  undoButton: null, redoButton: null,
  slug: "", relative: "", lang: "ru", original: "", saving: false,
  history: [], hIndex: -1, previewTimer: 0, previewSeq: 0,
};

/* ----------Finding notes on the page ---------- */

function makeEditButton(slug, labeled) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `note-edit-button${labeled ? "" : " mini"}`;
  button.dataset.zqwySlug = slug;
  button.title = tr("editTitle");
  button.setAttribute("aria-label", `${tr("edit")}: ${slug}`);
  button.innerHTML = labeled
    ? `<span aria-hidden="true">✎</span> <span>${esc(tr("edit"))}</span>`
    : `<span aria-hidden="true">✎</span>`;
  return button;
}

function scanPage() {
  if (state.dialog) return;
  const content = document.querySelector(".page-content") || document;

  // Single note page: put the button next to the note header.
  const header = content.querySelector(".note-header");
  if (header && !header.querySelector(".note-edit-button")) {
    const slug = slugFromLocation() || slugFromHref(window.location.href);
    if (slug) header.appendChild(makeEditButton(slug, true));
  }

  // Index page: a compact button next to every tree link.
  for (const link of content.querySelectorAll(".note-tree-link")) {
    const slug = slugFromHref(link.getAttribute("href"));
    if (!slug) continue;
    const next = link.nextElementSibling;
    if (next?.classList?.contains("note-edit-button") && next.dataset.zqwySlug === slug) continue;
    link.insertAdjacentElement("afterend", makeEditButton(slug, false));
  }

  // Index page: a labelled button in every chronological preview.
  for (const section of content.querySelectorAll(".note-preview[id^='note-']")) {
    if (section.querySelector(".note-edit-button")) continue;
    const slug = safeDecode(section.id.slice("note-".length));
    if (!slug) continue;
    const anchor = section.querySelector("h2") || section.firstElementChild;
    if (anchor) section.insertBefore(makeEditButton(slug, true), anchor);
    else section.appendChild(makeEditButton(slug, true));
  }
}

/* ----------Editor lifecycle ---------- */

async function openEditor(slug) {
  if (state.dialog || !slug) return;
  let data;
  try {
    const lang = LANG || "ru";
    const response = await fetch(`${API}/note?slug=${encodeURIComponent(slug)}&lang=${encodeURIComponent(lang)}`, { cache: "no-store" });
    data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
  } catch (error) {
    window.alert(`${tr("loadError")}: ${error?.message || error}`);
    return;
  }
  buildDialog(data);
}

function toolbarHtml() {
  return TOOLBAR.map((item) => {
    if (item.sep) return '<span class="ze-sep" aria-hidden="true"></span>';
    return `<button type="button" class="ze-tool" data-ze-action="${item.name}" title="${esc(tr(item.title))}">${item.html}</button>`;
  }).join("");
}

function buildDialog(data) {
  const backdrop = document.createElement("div");
  backdrop.className = "ze-backdrop";
  backdrop.innerHTML = `
    <section class="ze-dialog" role="dialog" aria-modal="true" aria-label="${esc(tr("editor"))}">
      <header class="ze-header">
        <div class="ze-title">
          <span class="ze-badge">DEV</span>
          <strong>${esc(tr("editor"))}</strong>
          <span class="ze-path">${esc(data.path || data.relative || data.slug)}</span>
        </div>
        <span class="ze-spacer"></span>
        <button type="button" class="ze-tool" data-ze-action="close" title="${esc(tr("close"))}">✕</button>
      </header>
      <div class="ze-toolbar" role="toolbar" aria-label="Markdown">${toolbarHtml()}</div>
      <div class="ze-panes">
        <div class="ze-pane">
          <div class="ze-pane-label">Markdown</div>
          <textarea class="ze-textarea" spellcheck="false" aria-label="Markdown"></textarea>
        </div>
        <div class="ze-pane">
          <div class="ze-pane-label">${esc(tr("preview"))}</div>
          <div class="ze-preview note-i18n-body"></div>
        </div>
      </div>
      <footer class="ze-footer">
        <span class="ze-status">${esc(tr("devHint"))}</span>
        <span class="ze-spacer"></span>
        <button type="button" class="ze-button" data-ze-action="cancel">${esc(tr("cancel"))}</button>
        <button type="button" class="ze-button primary" data-ze-action="save">${esc(tr("save"))}</button>
      </footer>
    </section>`;

  document.body.appendChild(backdrop);
  state.dialog = backdrop;
  state.textarea = backdrop.querySelector(".ze-textarea");
  state.preview = backdrop.querySelector(".ze-preview");
  state.status = backdrop.querySelector(".ze-status");
  state.saveButton = backdrop.querySelector('[data-ze-action="save"]');
  state.undoButton = backdrop.querySelector('[data-ze-action="undo"]');
  state.redoButton = backdrop.querySelector('[data-ze-action="redo"]');
  state.slug = data.slug || "";
  state.relative = data.relative || "";
  state.lang = data.lang || "ru";
  state.original = String(data.text || "");
  state.saving = false;
  state.textarea.value = state.original;
  state.history = [{ value: state.original, start: 0, end: 0 }];
  state.hIndex = 0;
  state.previewSeq += 1;

  state.textarea.addEventListener("input", () => {
    pushHistory();
    schedulePreview();
  });
  backdrop.addEventListener("mousedown", (event) => {
    if (event.target === backdrop) closeEditor();
  });

  updateHistoryButtons();
  setStatus(data.fallback ? `${tr("fallbackHint")} ${tr("devHint")}` : tr("devHint"));
  state.textarea.focus();
  renderPreview();
}

function closeEditor(force = false) {
  if (!state.dialog) return;
  if (!force && state.textarea.value !== state.original && !window.confirm(tr("discard"))) return;
  window.clearTimeout(state.previewTimer);
  state.dialog.remove();
  state.dialog = null;
  state.textarea = null;
  state.preview = null;
  state.status = null;
  state.saveButton = null;
  state.undoButton = null;
  state.redoButton = null;
  state.slug = "";
  state.relative = "";
  state.lang = "ru";
  state.saving = false;
  scanPage();
}

function setStatus(message, error = false) {
  if (!state.status) return;
  state.status.textContent = message;
  state.status.classList.toggle("error", Boolean(error));
}

/* ----------Markdown editing ---------- */

function pushHistory() {
  if (!state.textarea) return;
  const entry = {
    value: state.textarea.value,
    start: state.textarea.selectionStart,
    end: state.textarea.selectionEnd,
  };
  const last = state.history[state.hIndex];
  if (last && last.value === entry.value && last.start === entry.start && last.end === entry.end) return;
  state.history = state.history.slice(0, state.hIndex + 1);
  state.history.push(entry);
  if (state.history.length > 200) state.history.shift();
  state.hIndex = state.history.length - 1;
  updateHistoryButtons();
}

function restoreHistory(index) {
  if (!state.textarea || index < 0 || index >= state.history.length) return;
  const entry = state.history[index];
  state.hIndex = index;
  state.textarea.value = entry.value;
  state.textarea.focus();
  state.textarea.setSelectionRange(entry.start, entry.end);
  updateHistoryButtons();
  schedulePreview();
}

function updateHistoryButtons() {
  if (state.undoButton) state.undoButton.disabled = state.hIndex <= 0;
  if (state.redoButton) state.redoButton.disabled = state.hIndex >= state.history.length - 1;
}

function undo() { restoreHistory(state.hIndex - 1); }
function redo() { restoreHistory(state.hIndex + 1); }

function replaceRange(text, selStart, selEnd) {
  const el = state.textarea;
  if (!el) return;
  el.setRangeText(text, el.selectionStart, el.selectionEnd, "end");
  el.focus();
  el.setSelectionRange(selStart, selEnd);
  pushHistory();
  schedulePreview();
}

function wrap(before, after, placeholder) {
  const el = state.textarea;
  if (!el) return;
  const start = el.selectionStart;
  const end = el.selectionEnd;
  const body = el.value.slice(start, end) || placeholder;
  replaceRange(before + body + after, start + before.length, start + before.length + body.length);
}

function prefixLines(makePrefix) {
  const el = state.textarea;
  if (!el) return;
  const value = el.value;
  const startLine = value.lastIndexOf("\n", Math.max(0, el.selectionStart - 1)) + 1;
  let endLine = value.indexOf("\n", el.selectionEnd);
  if (endLine === -1) endLine = value.length;
  const lines = value.slice(startLine, endLine).split("\n").map(makePrefix).join("\n");
  replaceRange(lines, startLine, startLine + lines.length);
}

const stripMarker = (line) => line.replace(/^(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+\.\s+|- \[[ xX]\]\s+)/, "");

function insertBlock(snippet) {
  const el = state.textarea;
  if (!el) return;
  const value = el.value;
  const start = el.selectionStart;
  const end = el.selectionEnd;
  const before = start === 0 || value[start - 1] === "\n" ? "" : "\n";
  const after = end >= value.length || value[end] === "\n" ? "" : "\n";
  replaceRange(before + snippet + after, start + before.length, start + before.length + snippet.length);
}

const ACTIONS = {
  bold: () => wrap("**", "**", tr("boldText")),
  italic: () => wrap("*", "*", tr("italicText")),
  strike: () => wrap("~~", "~~", tr("strikeText")),
  code: () => wrap("`", "`", tr("codeText")),
  h1: () => prefixLines((line) => `# ${stripMarker(line)}`),
  h2: () => prefixLines((line) => `## ${stripMarker(line)}`),
  h3: () => prefixLines((line) => `### ${stripMarker(line)}`),
  quote: () => prefixLines((line) => `> ${stripMarker(line)}`),
  ul: () => prefixLines((line) => `- ${stripMarker(line)}`),
  ol: () => prefixLines((line, index) => `${index + 1}. ${stripMarker(line)}`),
  nested: () => prefixLines((line) => `  - ${stripMarker(line)}`),
  task: () => prefixLines((line) => `- [ ] ${stripMarker(line)}`),
  link: () => wrap("[", "](https://)", tr("linkText")),
  image: () => wrap("![", "](https://)", tr("imageText")),
  codeblock: () => insertBlock(`\`\`\`\n${tr("codeHere")}\n\`\`\``),
  table: () => insertBlock(`| ${tr("column")} | ${tr("column")} |\n| --- | --- |\n| | |`),
  hr: () => insertBlock("---"),
  undo,
  redo,
};

async function renderPreview() {
  if (!state.textarea || !state.preview) return;
  const seq = ++state.previewSeq;
  const text = state.textarea.value;
  try {
    const response = await fetch(`${API}/preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    const data = await response.json().catch(() => ({}));
    if (seq !== state.previewSeq || !state.preview) return;
    state.preview.innerHTML = response.ok ? (data.html || "") : esc(tr("previewError"));
  } catch {
    if (seq === state.previewSeq && state.preview) state.preview.textContent = tr("previewError");
  }
}

function schedulePreview() {
  window.clearTimeout(state.previewTimer);
  state.previewTimer = window.setTimeout(renderPreview, 180);
}

async function save() {
  if (!state.dialog || state.saving) return;
  state.saving = true;
  if (state.saveButton) state.saveButton.disabled = true;
  setStatus(tr("saving"));
  try {
    const response = await fetch(`${API}/note`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        slug: state.slug,
        relative: state.relative,
        lang: state.lang,
        text: state.textarea.value,
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
    setStatus(tr("saved"));
    state.original = state.textarea.value;
    window.setTimeout(() => {
      closeEditor(true);
      window.location.reload();
    }, 350);
  } catch (error) {
    state.saving = false;
    if (state.saveButton) state.saveButton.disabled = false;
    setStatus(`${tr("saveError")}: ${error?.message || error}`, true);
  }
}

/* ----------Global bindings ---------- */

let bound = false;
function bindOnce() {
  if (bound) return;
  bound = true;

  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const editButton = target.closest("[data-zqwy-slug]");
    if (editButton) {
      event.preventDefault();
      event.stopPropagation();
      void openEditor(editButton.dataset.zqwySlug);
      return;
    }
    const actionButton = target.closest("[data-ze-action]");
    if (actionButton && state.dialog) {
      event.preventDefault();
      event.stopPropagation();
      const action = actionButton.dataset.zeAction;
      if (action === "close" || action === "cancel") closeEditor();
      else if (action === "save") void save();
      else ACTIONS[action]?.();
    }
  }, true);

  // Capture phase: menu.js registers its own document keydown handler earlier
  // and would otherwise steal Ctrl+F (and plain typing) from the editor.
  document.addEventListener("keydown", (event) => {
    if (!state.dialog) return;
    const target = event.target;
    if (!(target instanceof Node) || !state.dialog.contains(target)) return;
    event.stopPropagation();
    const mod = event.ctrlKey || event.metaKey;
    const key = String(event.key || "").toLowerCase();
    if (event.key === "Escape") { event.preventDefault(); closeEditor(); return; }
    if (mod && key === "s") { event.preventDefault(); void save(); return; }
    if (mod && key === "b") { event.preventDefault(); ACTIONS.bold(); return; }
    if (mod && key === "i") { event.preventDefault(); ACTIONS.italic(); return; }
    if (mod && key === "k") { event.preventDefault(); ACTIONS.link(); return; }
    if (mod && key === "z") { event.preventDefault(); (event.shiftKey ? redo : undo)(); return; }
    if (mod && key === "y") { event.preventDefault(); redo(); return; }
    if (event.key === "Tab" && document.activeElement === state.textarea) {
      event.preventDefault();
      replaceRange("  ", state.textarea.selectionStart + 2, state.textarea.selectionStart + 2);
    }
  }, true);

  // SPA-навигация меняет .page-content, но не перезапускает модуль.
  window.addEventListener("zqwy:pagechange", () => {
    if (!state.dialog) window.setTimeout(scanPage, 0);
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scanPage);
  else scanPage();
}

bindOnce();

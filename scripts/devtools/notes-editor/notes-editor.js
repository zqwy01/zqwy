/*
 * notes-editor.js — dev-only markdown editor for zqwy notes.
 * Marker: data-zqwy-dev-editor
 *
 * Lives in scripts/devtools/notes-editor/; served by scripts/dev-server.mjs
 * from /__dev/notes-editor.js and injected into /dev/modules/wiki/zqwy/ and
 * /dev/modules/wiki/kanban/ HTML responses. It is never part of dist/.
 */
const API = "/__dev/api";
const LANG = (() => { const l = String(document.documentElement.lang || "ru").toLowerCase(); return ["en","et","de","myv","ru"].includes(l) ? l : l.slice(0,2); })();
const DEV_CONFIG = (window.__ZQWY_DEV__ && typeof window.__ZQWY_DEV__ === "object") ? window.__ZQWY_DEV__ : {};
const WRITE_ENABLED = DEV_CONFIG.writeEnabled === true;
const WRITE_TOKEN = typeof DEV_CONFIG.writeToken === "string" ? DEV_CONFIG.writeToken : "";

function writeHeaders(extra = {}) {
  const headers = { ...extra };
  if (WRITE_TOKEN) headers["X-Zqwy-Dev-Token"] = WRITE_TOKEN;
  return headers;
}

function assertWriteEnabled() {
  if (!WRITE_ENABLED) throw new Error(tr("writeDisabled"));
}

const I18N = {
  ru: {
    editor: "Редактор заметки", edit: "Редактировать", editTitle: "Редактировать исходный markdown",
    preview: "Предпросмотр", save: "Сохранить", saving: "Сохраняю…", saved: "Сохранено, обновляю страницу…",
    cancel: "Отмена", close: "Закрыть", discard: "Отменить несохранённые правки?",
    devHint: "DEV: правка пишется в исходный .md и пересобирает страницы.",
    fallbackHint: "Перевод отсутствует — редактируется канонический RU-файл.",
    loadError: "Не удалось загрузить заметку", saveError: "Не удалось сохранить",
    writeDisabled: "Запись выключена: запустите dev-сервер с DEV_ALLOW_WRITE=1.",
    previewError: "Предпросмотр недоступен",
    copy: "Копировать MD", copyTitle: "Копировать markdown в буфер", copied: "Markdown скопирован",
    copyError: "Не удалось скопировать", download: "Скачать .md", downloadTitle: "Скачать исходный .md",
    fullscreen: "На весь экран", fullscreenTitle: "Открыть заметку на весь экран",
    enterFullscreen: "Развернуть на весь экран", exitFullscreen: "Свернуть окно",
    delete: "Удалить", deleteTitle: "Удалить заметку со всеми переводами",
    deleteConfirm: "Удалить заметку «{title}»?\nИсходники ({path}) и все переводы будут удалены безвозвратно.",
    deleted: "Заметка удалена", deleteError: "Не удалось удалить заметку",
    create: "Новая заметка", createTitle: "Создать новую заметку", newNote: "Создание заметки",
    createHint: "Заголовок становится именем файла; его не нужно дублировать в тексте.",
    section: "Раздел (папка)", title: "Заголовок", titleRequired: "Введите заголовок заметки",
    sectionPlaceholder: "например, animals/birds", titlePlaceholder: "Название заметки",
    textPlaceholder: "Текст в markdown…", createError: "Не удалось создать заметку",
    created: "Заметка создана", titleField: "Заголовок", sectionField: "Раздел",
    createdField: "Дата создания", modifiedField: "Дата изменения",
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
    writeDisabled: "Writing is disabled: start the dev server with DEV_ALLOW_WRITE=1.",
    previewError: "Preview unavailable",
    copy: "Copy MD", copyTitle: "Copy markdown to clipboard", copied: "Markdown copied",
    copyError: "Could not copy", download: "Download .md", downloadTitle: "Download the source .md",
    fullscreen: "Full screen", fullscreenTitle: "Open note full screen",
    enterFullscreen: "Expand to full screen", exitFullscreen: "Exit full screen",
    delete: "Delete", deleteTitle: "Delete the note with all translations",
    deleteConfirm: "Delete note “{title}”?\nThe sources ({path}) and all translations will be removed permanently.",
    deleted: "Note deleted", deleteError: "Could not delete the note",
    create: "New note", createTitle: "Create a new note", newNote: "Create note",
    createHint: "The title becomes the file name; do not repeat it in the text.",
    section: "Section (folder)", title: "Title", titleRequired: "Enter a note title",
    sectionPlaceholder: "e.g. animals/birds", titlePlaceholder: "Note title",
    textPlaceholder: "Markdown text…", createError: "Could not create the note",
    created: "Note created", titleField: "Title", sectionField: "Section",
    createdField: "Created date", modifiedField: "Modified date",
    boldTitle: "Bold (Ctrl+B)", italicTitle: "Italic (Ctrl+I)", strikeTitle: "Strikethrough",
    codeTitle: "Inline code", h1Title: "Heading 1", h2Title: "Heading 2", h3Title: "Heading 3",
    quoteTitle: "Quote", ulTitle: "Bullet list", olTitle: "Numbered list",
    nestedTitle: "Nested list", taskTitle: "Task list", linkTitle: "Link (Ctrl+K)",
    imageTitle: "Image", codeBlockTitle: "Code block", tableTitle: "Table",
    hrTitle: "Divider", undoTitle: "Undo (Ctrl+Z)", redoTitle: "Redo (Ctrl+Y)",
    boldText: "bold", italicText: "italic", strikeText: "strikethrough", codeText: "code",
    linkText: "link text", imageText: "description", column: "Column", codeHere: "code here",
  },
  et: {
    editor: "Märkme redaktor", edit: "Muuda", editTitle: "Muuda lähtemarkdowni",
    preview: "Eelvaade", save: "Salvesta", saving: "Salvestamine…", saved: "Salvestatud, lehe laadimine…",
    cancel: "Loobu", close: "Sulge", discard: "Kas loobuda salvestamata muudatustest?",
    devHint: "DEV: muudatused kirjutatakse lähtefaili .md ja lehed ehitatakse uuesti.",
    fallbackHint: "Tõlget veel pole — muudetakse algset RU-faili.",
    loadError: "Märkme laadimine ebaõnnestus", saveError: "Märkme salvestamine ebaõnnestus",
    writeDisabled: "Kirjutamine on väljas: käivitage dev-server valikuga DEV_ALLOW_WRITE=1.",
    previewError: "Eelvaade pole saadaval",
    copy: "Kopeeri MD", copyTitle: "Kopeeri markdown lõikelauale", copied: "Markdown kopeeritud",
    copyError: "Kopeerimine ebaõnnestus", download: "Laadi alla .md", downloadTitle: "Laadi alla lähtefail .md",
    fullscreen: "Täisekraan", fullscreenTitle: "Ava märge täisekraanil",
    enterFullscreen: "Laienda täisekraanile", exitFullscreen: "Välju täisekraanist",
    delete: "Kustuta", deleteTitle: "Kustuta märge koos kõigi tõlgetega",
    deleteConfirm: "Kas kustutada märge „{title}“?\nAllikad ({path}) ja kõik tõlked kustutatakse jäädavalt.",
    deleted: "Märge kustutatud", deleteError: "Märkme kustutamine ebaõnnestus",
    create: "Uus märge", createTitle: "Loo uus märge", newNote: "Märke loomine",
    createHint: "Pealkiri saab faili nimeks; tekstis seda korrata ei pea.",
    section: "Jaotis (kaust)", title: "Pealkiri", titleRequired: "Sisesta märkme pealkiri",
    sectionPlaceholder: "nt animals/birds", titlePlaceholder: "Märkme pealkiri",
    textPlaceholder: "Markdown-tekst…", createError: "Märkme loomine ebaõnnestus",
    created: "Märge loodud", titleField: "Pealkiri", sectionField: "Jaotis",
    createdField: "Loomise kuupäev", modifiedField: "Muutmise kuupäev",
    boldTitle: "Paks (Ctrl+B)", italicTitle: "Kursiiv (Ctrl+I)", strikeTitle: "Ülekriipsutatud",
    codeTitle: "Kood reas", h1Title: "Pealkiri 1", h2Title: "Pealkiri 2", h3Title: "Pealkiri 3",
    quoteTitle: "Tsitaat", ulTitle: "Loend", olTitle: "Nummerdatud loend",
    nestedTitle: "Pesastatud loend", taskTitle: "Ülesannete loend", linkTitle: "Link (Ctrl+K)",
    imageTitle: "Pilt", codeBlockTitle: "Koodiplokk", tableTitle: "Tabel",
    hrTitle: "Eraldaja", undoTitle: "Võta tagasi (Ctrl+Z)", redoTitle: "Korda uuesti (Ctrl+Y)",
    boldText: "paks", italicText: "kursiiv", strikeText: "ülekriipsutatud", codeText: "kood",
    linkText: "lingi tekst", imageText: "kirjeldus", column: "Veerg", codeHere: "kood siia",
  },
  de: {
    editor: "Notiz-Editor", edit: "Bearbeiten", editTitle: "Markdown-Quelle bearbeiten",
    preview: "Vorschau", save: "Speichern", saving: "Speichern…", saved: "Gespeichert, Seite wird neu geladen…",
    cancel: "Abbrechen", close: "Schließen", discard: "Nicht gespeicherte Änderungen verwerfen?",
    devHint: "DEV: Änderungen werden in die .md-Quelle geschrieben und die Seiten neu gebaut.",
    fallbackHint: "Keine Übersetzung vorhanden — die kanonische RU-Datei wird bearbeitet.",
    loadError: "Notiz konnte nicht geladen werden", saveError: "Notiz konnte nicht gespeichert werden",
    writeDisabled: "Schreiben ist deaktiviert: dev-Server mit DEV_ALLOW_WRITE=1 starten.",
    previewError: "Vorschau nicht verfügbar",
    copy: "MD kopieren", copyTitle: "Markdown in die Zwischenablage kopieren", copied: "Markdown kopiert",
    copyError: "Kopieren fehlgeschlagen", download: ".md herunterladen", downloadTitle: "Quell-.md herunterladen",
    fullscreen: "Vollbild", fullscreenTitle: "Notiz im Vollbild öffnen",
    enterFullscreen: "Auf Vollbild erweitern", exitFullscreen: "Vollbild beenden",
    delete: "Löschen", deleteTitle: "Notiz mit allen Übersetzungen löschen",
    deleteConfirm: "Notiz „{title}“ löschen?\nDie Quellen ({path}) und alle Übersetzungen werden dauerhaft entfernt.",
    deleted: "Notiz gelöscht", deleteError: "Notiz konnte nicht gelöscht werden",
    create: "Neue Notiz", createTitle: "Neue Notiz erstellen", newNote: "Notiz erstellen",
    createHint: "Der Titel wird zum Dateinamen; im Text muss er nicht wiederholt werden.",
    section: "Abschnitt (Ordner)", title: "Titel", titleRequired: "Bitte einen Titel eingeben",
    sectionPlaceholder: "z. B. animals/birds", titlePlaceholder: "Titel der Notiz",
    textPlaceholder: "Text in Markdown…", createError: "Notiz konnte nicht erstellt werden",
    created: "Notiz erstellt", titleField: "Titel", sectionField: "Abschnitt",
    createdField: "Erstellungsdatum", modifiedField: "Änderungsdatum",
    boldTitle: "Fett (Strg+B)", italicTitle: "Kursiv (Strg+I)", strikeTitle: "Durchgestrichen",
    codeTitle: "Inline-Code", h1Title: "Überschrift 1", h2Title: "Überschrift 2", h3Title: "Überschrift 3",
    quoteTitle: "Zitat", ulTitle: "Aufzählung", olTitle: "Nummerierte Liste",
    nestedTitle: "Verschachtelte Liste", taskTitle: "Aufgabenliste", linkTitle: "Link (Strg+K)",
    imageTitle: "Bild", codeBlockTitle: "Codeblock", tableTitle: "Tabelle",
    hrTitle: "Trennlinie", undoTitle: "Rückgängig (Strg+Z)", redoTitle: "Wiederholen (Strg+Y)",
    boldText: "fett", italicText: "kursiv", strikeText: "durchgestrichen", codeText: "Code",
    linkText: "Linktext", imageText: "Beschreibung", column: "Spalte", codeHere: "Code hier",
  },
  myv: {
    editor: "Сёрмадовксонь витнема", edit: "Витнемс", editTitle: "Витнемс лисьмапря markdown",
    preview: "Икелепелев ваннома", save: "Ванстомс", saving: "Ванстови…", saved: "Ванстозь, лопась одов тонгови…",
    cancel: "Лоткавтомс", close: "Пекстамс", discard: "Лоткавтомс апак вансто полавтоматнень?",
    devHint: "DEV: полавтоматне сёрмадовить лисьмапря .md-с ды одов теить лопатнень.",
    fallbackHint: "Ютавтозь арась — витневи канонической RU-файлась.",
    loadError: "Эзь лисе тонгомс сёрмадовксонть", saveError: "Эзь лисе ванстомс",
    writeDisabled: "Сёрмадомась апак нолда: нолдак dev-сервернть DEV_ALLOW_WRITE=1 марто.",
    previewError: "Икелепелев ванномась а саты",
    copy: "Копиямс MD", copyTitle: "Копиямс markdown буферс", copied: "Markdown копиязь",
    copyError: "Эзь лисе копиямс", download: "Таргамс .md", downloadTitle: "Таргамс лисьмапря .md",
    fullscreen: "Весе экранс", fullscreenTitle: "Панжомс сёрмадовксонть весе экранс",
    enterFullscreen: "Панжомс весе экранс", exitFullscreen: "Лоткавтомс весе экрансто",
    delete: "Нардамс", deleteTitle: "Нардамс сёрмадовксонть весе ютавтозь марто",
    deleteConfirm: "Нардамс сёрмадовксонть «{title}»?\nЛисьмапрят ({path}) ды весе ютавтозь нардазь свал.",
    deleted: "Сёрмадовксось нардазь", deleteError: "Эзь лисе нардамс сёрмадовксонть",
    create: "Од сёрмадовкс", createTitle: "Теемс од сёрмадовкс", newNote: "Сёрмадовксонь теема",
    createHint: "Лемесь лиси файлань лемекс; сонзэ а эряви таго сёрмадомс текстсэ.",
    section: "Пелькс (папка)", title: "Лем", titleRequired: "Сёрмадык сёрмадовксонь лементь",
    sectionPlaceholder: "саемга, animals/birds", titlePlaceholder: "Сёрмадовксонь лем",
    textPlaceholder: "Текст markdown-сэ…", createError: "Эзь лисе теемс сёрмадовксонть",
    created: "Сёрмадовксось теезь", titleField: "Лем", sectionField: "Пелькс",
    createdField: "Сёрмадомань чи", modifiedField: "Полавтомань чи",
    boldTitle: "Эчке (Ctrl+B)", italicTitle: "Наклонной (Ctrl+I)", strikeTitle: "Чачк-петкадозь",
    codeTitle: "Код киксэ", h1Title: "Прявт лем 1", h2Title: "Прявт лем 2", h3Title: "Прявт лем 3",
    quoteTitle: "Цитата", ulTitle: "Тешкст марто лув", olTitle: "Ловома марто лув",
    nestedTitle: "Путозь лув", taskTitle: "Тевень лув", linkTitle: "Сюлмавкс (Ctrl+K)",
    imageTitle: "Артовкс", codeBlockTitle: "Кодонь блок", tableTitle: "Таблица",
    hrTitle: "Явома", undoTitle: "Велявтомс (Ctrl+Z)", redoTitle: "Теемс таго (Ctrl+Y)",
    boldText: "эчке", italicText: "наклонной", strikeText: "чачк-петкадозь", codeText: "код",
    linkText: "сюлмавксонь текст", imageText: "чарькодема", column: "Столбец", codeHere: "тесэ код",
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

const NOTE_ACTIONS = [
  { name: "edit", glyph: "✎", title: "editTitle", label: "edit" },
  { name: "copy", glyph: "⧉", title: "copyTitle", label: "copy" },
  { name: "download", glyph: "↓", title: "downloadTitle", label: "download" },
  { name: "delete", glyph: "🗑", title: "deleteTitle", label: "delete" },
];

const state = {
  dialog: null, textarea: null, preview: null, status: null, saveButton: null,
  undoButton: null, redoButton: null, titleInput: null, sectionInput: null,
  createdInput: null, modifiedInput: null,
  defaultCreated: "", defaultModified: "", createInitial: "",
  fullscreen: false, toggleAnim: null,
  mode: "edit",
  slug: "", relative: "", lang: "ru", original: "",
  originalCreated: "", originalModified: "", dateFieldsTouched: false, saving: false,
  history: [], hIndex: -1, previewTimer: 0, previewSeq: 0,
};

const FRONTMATTER_RE = /^\uFEFF?\s*---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
const isoDateField = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || "")) ? String(value) : "";

function frontmatterFields(value) {
  const match = FRONTMATTER_RE.exec(String(value || ""));
  const fields = {};
  if (!match) return fields;
  for (const line of match[1].split(/\r?\n/)) {
    const field = /^\s*([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line);
    if (field) fields[field[1].toLowerCase()] = field[2].trim().replace(/^["']|["']$/g, "");
  }
  return fields;
}

function localIsoDate(ms = Date.now()) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function normalizeClientSection(value) {
  return String(value || "")
    .replace(/\\/g, "/")
    .split("/")
    .map((part) => part.replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-+|-+$/g, ""))
    .filter(Boolean)
    .join("/");
}

/** Updates front matter keys in the textarea while keeping the order of the other lines and the body. */
function buildFrontmatter(value, updates = {}) {
  const match = FRONTMATTER_RE.exec(value);
  // Extra blank lines after `---` must not accumulate when syncing fields.
  const body = match ? value.slice(match[0].length).replace(/^(?:\r?\n)+/, "") : value;
  const lines = match ? match[1].split(/\r?\n/) : [];
  const seen = new Set();
  const head = [];
  for (const line of lines) {
    const field = /^(\s*)([A-Za-z0-9_-]+)(\s*:\s*)(.*)$/.exec(line);
    if (!field) { head.push(line); continue; }
    const key = field[2].toLowerCase();
    if (Object.hasOwn(updates, key)) {
      seen.add(key);
      const val = String(updates[key] ?? "").trim();
      if (val) head.push(`${field[1]}${field[2]}${field[3]}${val}`);
    } else head.push(line);
  }
  for (const [key, val] of Object.entries(updates)) {
    if (!seen.has(key) && String(val ?? "").trim()) head.push(`${key}: ${String(val).trim()}`);
  }
  return `---\n${head.join("\n")}\n---\n\n${body}`;
}

function updateFrontmatterFields(updates) {
  const el = state.textarea;
  if (!el) return;
  const next = buildFrontmatter(el.value, updates);
  if (next === el.value) return;
  const start = el.selectionStart;
  const end = el.selectionEnd;
  el.value = next;
  try { el.setSelectionRange(start, end); } catch { /* selection is optional */ }
  pushHistory();
  schedulePreview();
}

/** Syncs form fields with manual front matter edits in the textarea. */
function syncMetaInputsFromFrontmatter() {
  if (!state.textarea) return;
  const fields = frontmatterFields(state.textarea.value);
  const created = isoDateField(fields.created || fields.date);
  const modified = isoDateField(fields.modified || fields.updated);
  if (created && state.createdInput && state.createdInput.value !== created) state.createdInput.value = created;
  if (modified && state.modifiedInput && state.modifiedInput.value !== modified) state.modifiedInput.value = modified;
  if (state.mode === "create") {
    const section = fields.section || "";
    if (state.sectionInput && state.sectionInput.value !== section) state.sectionInput.value = section;
  } else if (
    (created && created !== state.originalCreated) ||
    (modified && modified !== state.originalModified)
  ) {
    state.dateFieldsTouched = true;
  }
}

/* ----------Finding notes on the page ---------- */

function makeNoteButton(action, slug, labeled) {
  const meta = NOTE_ACTIONS.find((item) => item.name === action);
  if (!WRITE_ENABLED && action === "delete") return null;
  const button = document.createElement("button");
  button.type = "button";
  button.className = `note-action-button note-${action}-button${labeled ? "" : " mini"}`;
  button.dataset.zqwyAction = action;
  if (slug) button.dataset.zqwySlug = slug;
  button.title = tr(meta.title);
  button.setAttribute("aria-label", `${tr(meta.label)}: ${slug}`);
  button.innerHTML = labeled
    ? `<span aria-hidden="true">${meta.glyph}</span> <span>${esc(tr(meta.label))}</span>`
    : `<span aria-hidden="true">${meta.glyph}</span>`;
  return button;
}

function actionGroup(slug, labeled) {
  const group = document.createElement("span");
  group.className = `note-dev-actions${labeled ? "" : " mini"}`;
  group.dataset.zqwySlug = slug;
  for (const item of NOTE_ACTIONS) {
    const button = makeNoteButton(item.name, slug, labeled);
    if (button) group.appendChild(button);
  }
  return group;
}

function makeCreateButton(extraClass = "") {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `note-action-button note-create-button${extraClass ? ` ${extraClass}` : ""}`;
  button.dataset.zqwyAction = "create";
  button.title = tr("createTitle");
  button.innerHTML = `<span aria-hidden="true">＋</span> <span>${esc(tr("create"))}</span>`;
  return button;
}

const NEW_NOTE_STORAGE_KEY = "zqwy.newNoteSlug.v1";
const INLINE_OPEN_MS = 260;
const INLINE_CLOSE_MS = 200;

const inlineComposer = {
  root: null, title: null, section: null, date: null, text: null, status: null,
  saving: false, sections: null, open: false, anim: null,
};

function setInlineToggle(expanded) {
  const toggle = document.querySelector("[data-zqwy-inline-toggle]");
  if (toggle) toggle.setAttribute("aria-expanded", expanded ? "true" : "false");
}

function stopInlineAnimation() {
  if (inlineComposer.anim) {
    inlineComposer.anim.cancel();
    inlineComposer.anim = null;
  }
  inlineComposer.root?.classList.remove("is-animating");
}

/** Animates the inline composer height/opacity; calls `done` when collapsed. */
function animateInlineBox(opening, done) {
  const box = inlineComposer.root;
  if (!box) { done?.(); return; }
  stopInlineAnimation();
  if (reducedMotion() || typeof box.animate !== "function") { done?.(); return; }
  const height = Math.max(box.offsetHeight, box.scrollHeight);
  const openFrame = {
    height: `${height}px`, opacity: 1, transform: "translateY(0)",
    marginTop: "10px", marginBottom: "16px",
    paddingTop: "12px", paddingBottom: "12px",
    borderTopWidth: "1px", borderBottomWidth: "1px",
  };
  const closedFrame = {
    height: "0px", opacity: 0, transform: "translateY(-8px)",
    marginTop: "0px", marginBottom: "0px",
    paddingTop: "0px", paddingBottom: "0px",
    borderTopWidth: "0px", borderBottomWidth: "0px",
  };
  box.classList.add("is-animating");
  const anim = box.animate(opening ? [closedFrame, openFrame] : [openFrame, closedFrame], {
    duration: opening ? INLINE_OPEN_MS : INLINE_CLOSE_MS,
    easing: opening ? "cubic-bezier(0.22, 1, 0.36, 1)" : "ease-in",
    fill: "forwards",
  });
  inlineComposer.anim = anim;
  const finish = () => {
    if (inlineComposer.anim !== anim) return;
    inlineComposer.anim = null;
    anim.cancel();
    box.classList.remove("is-animating");
    done?.();
  };
  anim.addEventListener("finish", finish, { once: true });
  anim.addEventListener("cancel", finish, { once: true });
}

function setInlineStatus(message, isError = false) {
  if (!inlineComposer.status) return;
  inlineComposer.status.textContent = message || "";
  inlineComposer.status.classList.toggle("error", !!isError);
}

function localDate() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function loadSections() {
  if (Array.isArray(inlineComposer.sections)) return inlineComposer.sections;
  try {
    const response = await fetch(`${API}/sections`, { cache: "no-store" });
    const data = await response.json().catch(() => ({}));
    if (response.ok && Array.isArray(data.sections)) {
      inlineComposer.sections = data.sections;
      return inlineComposer.sections;
    }
  } catch { /* ignore */ }
  inlineComposer.sections = [];
  return inlineComposer.sections;
}

function closeInlineComposer() {
  if (!inlineComposer.root || !inlineComposer.open) return;
  inlineComposer.open = false;
  setInlineToggle(false);
  setInlineStatus("");
  animateInlineBox(false, () => {
    if (!inlineComposer.open && inlineComposer.root) inlineComposer.root.hidden = true;
  });
}

function openInlineComposer() {
  if (!inlineComposer.root) return;
  const firstOpen = inlineComposer.root.hidden;
  inlineComposer.open = true;
  setInlineToggle(true);
  if (firstOpen) {
    inlineComposer.root.hidden = false;
    animateInlineBox(true);
  }
  if (inlineComposer.date && !inlineComposer.date.value) inlineComposer.date.value = localDate();
  void loadSections().then((sections) => {
    const list = inlineComposer.root?.querySelector("#ze-inline-section-list");
    if (list) list.innerHTML = sections.map((s) => `<option value="${esc(s)}"></option>`).join("");
  });
  inlineComposer.title?.focus();
}

function toggleInlineComposer() {
  if (inlineComposer.open) closeInlineComposer(); else openInlineComposer();
}

/** Marks a freshly created note so the rebuilt blog card animates into view. */
function rememberNewNote(slug) {
  if (!slug) return;
  try { sessionStorage.setItem(NEW_NOTE_STORAGE_KEY, String(slug)); } catch { /* private mode */ }
}

function revealNewNote() {
  let slug = "";
  try {
    slug = sessionStorage.getItem(NEW_NOTE_STORAGE_KEY) || "";
    sessionStorage.removeItem(NEW_NOTE_STORAGE_KEY);
  } catch { return; }
  if (!slug) return;
  const card = document.getElementById(`note-${slug}`);
  if (!card) return;
  card.classList.add("note-preview-new");
  card.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "center" });
  window.setTimeout(() => card.classList.remove("note-preview-new"), 1300);
}

function openFullEditorFromInline() {
  // Open the full create dialog prefilled with inline values.
  void openCreateDialog().then(() => {
    if (!state.dialog || state.mode !== "create") return;
    if (state.titleInput && inlineComposer.title) state.titleInput.value = inlineComposer.title.value;
    if (state.sectionInput && inlineComposer.section) state.sectionInput.value = inlineComposer.section.value;
    if (state.createdInput && inlineComposer.date?.value) state.createdInput.value = inlineComposer.date.value;
    if (state.modifiedInput && inlineComposer.date?.value) state.modifiedInput.value = inlineComposer.date.value;
    if (state.textarea && inlineComposer.text) {
      const body = inlineComposer.text.value.trim();
      const front = buildFrontmatter(body ? body + "\n" : "", {
        section: normalizeClientSection(state.sectionInput?.value || ""),
        created: state.createdInput?.value || "",
        modified: state.modifiedInput?.value || state.createdInput?.value || "",
      });
      state.textarea.value = front;
      state.createInitial = front;
      state.original = front;
      state.history = [{ value: front, start: front.length, end: front.length }];
      state.hIndex = 0;
      updateHistoryButtons();
      renderPreview();
    }
    closeInlineComposer();
  });
}

async function createInlineNote() {
  if (!inlineComposer.root || inlineComposer.saving) return;
  const title = (inlineComposer.title?.value || "").trim();
  if (!title) { setInlineStatus(tr("titleRequired"), true); inlineComposer.title?.focus(); return; }
  inlineComposer.saving = true;
  const submit = inlineComposer.root.querySelector("[data-zqwy-inline-create]");
  if (submit) submit.disabled = true;
  setInlineStatus(tr("saving"));
  try {
    assertWriteEnabled();
    const response = await fetch(`${API}/note/create`, {
      method: "POST",
      headers: writeHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        title,
        section: inlineComposer.section?.value || "",
        created: inlineComposer.date?.value || "",
        text: (inlineComposer.text?.value || "").trim(),
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
    setInlineStatus(`${tr("created")}: ${data.path || data.relative || title}`);
    rememberNewNote(data.slug);
    window.setTimeout(() => { window.location.reload(); }, 350);
  } catch (error) {
    inlineComposer.saving = false;
    if (submit) submit.disabled = false;
    setInlineStatus(`${tr("createError")}: ${error?.message || error}`, true);
  }
}

function bindInlineComposer(box) {
  box.id = "note-inline-composer";
  inlineComposer.root = box;
  inlineComposer.title = box.querySelector("[data-zqwy-inline-title]");
  inlineComposer.section = box.querySelector("[data-zqwy-inline-section]");
  inlineComposer.date = box.querySelector("[data-zqwy-inline-date]");
  inlineComposer.text = box.querySelector("[data-zqwy-inline-text]");
  inlineComposer.status = box.querySelector(".note-inline-composer-status");
  if (inlineComposer.date && !inlineComposer.date.value) inlineComposer.date.value = localDate();

  box.querySelector("[data-zqwy-inline-close]")?.addEventListener("click", closeInlineComposer);
  box.querySelector("[data-zqwy-inline-create]")?.addEventListener("click", () => { void createInlineNote(); });
  box.querySelector("[data-zqwy-inline-expand]")?.addEventListener("click", openFullEditorFromInline);
  box.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && String(event.key).toLowerCase() === "enter") {
      event.preventDefault();
      void createInlineNote();
    }
    if (event.key === "Escape") { event.preventDefault(); closeInlineComposer(); }
  });
}

function ensureInlineComposer(blogHead) {
  if (!WRITE_ENABLED || !blogHead || document.querySelector(".kanban-page")) return;
  const existing = document.querySelector(".note-inline-composer");
  if (existing) {
    if (inlineComposer.root !== existing) bindInlineComposer(existing);
    return;
  }
  const box = document.createElement("section");
  box.className = "note-inline-composer";
  box.hidden = true;
  box.setAttribute("aria-label", tr("newNote"));
  box.innerHTML = `
    <div class="note-inline-composer-head">
      <p class="note-inline-composer-title">${esc(tr("newNote"))}</p>
      <button type="button" class="note-action-button mini" data-zqwy-inline-close title="${esc(tr("close"))}" aria-label="${esc(tr("close"))}"><span aria-hidden="true">×</span></button>
    </div>
    <div class="note-inline-composer-grid">
      <label class="ze-field"><span>${esc(tr("titleField"))}</span>
        <input class="ze-input" data-zqwy-inline-title type="text" placeholder="${esc(tr("titlePlaceholder"))}" autocomplete="off">
      </label>
      <label class="ze-field"><span>${esc(tr("sectionField"))}</span>
        <input class="ze-input" data-zqwy-inline-section type="text" list="ze-inline-section-list" placeholder="${esc(tr("sectionPlaceholder"))}" autocomplete="off">
        <datalist id="ze-inline-section-list"></datalist>
      </label>
      <label class="ze-field ze-date-field"><span>${esc(tr("createdField"))}</span>
        <input class="ze-input" data-zqwy-inline-date type="date">
      </label>
    </div>
    <label class="ze-field"><span>${esc(tr("editor"))}</span>
      <textarea class="ze-inline-textarea" data-zqwy-inline-text rows="4" placeholder="${esc(tr("textPlaceholder"))}"></textarea>
    </label>
    <div class="note-inline-composer-actions">
      <button type="button" class="note-action-button note-create-button" data-zqwy-inline-create><span aria-hidden="true">＋</span> <span>${esc(tr("create"))}</span></button>
      <button type="button" class="note-action-button note-inline-expand" data-zqwy-inline-expand><span aria-hidden="true">⤢</span> <span>${esc(tr("editor"))}</span></button>
    </div>
    <div class="note-inline-composer-status" aria-live="polite"></div>`;
  blogHead.insertAdjacentElement("afterend", box);
  bindInlineComposer(box);
}

function scanPage() {
  if (state.dialog) return;
  const content = document.querySelector(".page-content") || document;

  // Blog Timeline: place "New note" button inside the blog-head block.
  const blogHead = content.querySelector(".blog-head");
  if (WRITE_ENABLED && blogHead && !document.querySelector(".kanban-page")) {
    let actions = blogHead.querySelector(".blog-head-actions");
    const first = blogHead.firstElementChild;
    if (!blogHead.querySelector(".blog-head-copy")) {
      const copy = document.createElement("div");
      copy.className = "blog-head-copy";
      for (const node of [...blogHead.childNodes]) copy.appendChild(node);
      blogHead.appendChild(copy);
    }
    if (!actions) {
      actions = document.createElement("div");
      actions.className = "blog-head-actions";
      blogHead.appendChild(actions);
    }
    if (!actions.querySelector("[data-zqwy-inline-toggle]")) {
      const btn = makeCreateButton();
      delete btn.dataset.zqwyAction;
      btn.dataset.zqwyInlineToggle = "true";
      btn.setAttribute("aria-expanded", "false");
      btn.setAttribute("aria-controls", "note-inline-composer");
      btn.addEventListener("click", (event) => {
        event.preventDefault();
        toggleInlineComposer();
      });
      actions.appendChild(btn);
    }
    ensureInlineComposer(blogHead);
    const composer = content.querySelector(".note-inline-composer");
    if (composer) composer.id = "note-inline-composer";
  }

  // Fallback: keep create button on pages without blog-head (e.g. other wiki pages) but not kanban.
  const head = content.querySelector(".home-head");
  if (WRITE_ENABLED && head && !blogHead && !head.querySelector(".note-create-button") && !document.querySelector(".kanban-page")) {
    head.appendChild(makeCreateButton());
  }

  // Single note page: actions next to the note header.
  const header = content.querySelector(".note-header");
  if (header && !header.querySelector(".note-dev-actions")) {
    const slug = slugFromLocation() || slugFromHref(window.location.href);
    if (slug) header.appendChild(actionGroup(slug, true));
  }

  // Index page: compact actions next to every tree link.
  for (const link of content.querySelectorAll(".note-tree-link")) {
    const slug = slugFromHref(link.getAttribute("href"));
    if (!slug) continue;
    const next = link.nextElementSibling;
    if (next?.classList?.contains("note-dev-actions") && next.dataset.zqwySlug === slug) continue;
    link.insertAdjacentElement("afterend", actionGroup(slug, false));
  }

  // Index page: labelled actions in every chronological preview.
  for (const section of content.querySelectorAll(".note-preview[id^='note-']")) {
    if (section.querySelector(".note-dev-actions")) continue;
    const slug = safeDecode(section.id.slice("note-".length));
    if (!slug) continue;
    const anchor = section.querySelector("h2") || section.firstElementChild;
    const group = actionGroup(slug, true);
    if (anchor) section.insertBefore(group, anchor);
    else section.appendChild(group);
  }
}

/* ----------Dialog lifecycle ---------- */

function fetchNote(slug) {
  const lang = LANG || "ru";
  return fetch(`${API}/note?slug=${encodeURIComponent(slug)}&lang=${encodeURIComponent(lang)}`, { cache: "no-store" })
    .then(async (response) => {
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
      return data;
    });
}

async function openEditor(slug) {
  if (state.dialog || !slug) return;
  let data;
  try { data = await fetchNote(slug); }
  catch (error) { window.alert(`${tr("loadError")}: ${error?.message || error}`); return; }
  buildDialog(data);
}

async function renderMarkdown(text) {
  try {
    const response = await fetch(`${API}/preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: String(text || "") }),
    });
    const data = await response.json().catch(() => ({}));
    return response.ok ? (data.html || "") : `<p>${esc(tr("previewError"))}</p>`;
  } catch {
    return `<p>${esc(tr("previewError"))}</p>`;
  }
}

const FULL_CLIP = "inset(0px 0px 0px 0px round 0px)";
const TOGGLE_MS = 280;

function reducedMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

function animateClip(el, keyframes, options) {
  if (reducedMotion() || typeof el?.animate !== "function") return null;
  try { return el.animate(keyframes, options); } catch { return null; }
}

function insetFromRect(rect) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const left = Math.max(0, Math.min(vw, Math.floor(rect.left) - 6));
  const top = Math.max(0, Math.min(vh, Math.floor(rect.top) - 6));
  const right = Math.max(0, Math.min(vw - left, Math.ceil(vw - rect.right) - 6));
  const bottom = Math.max(0, Math.min(vh - top, Math.ceil(vh - rect.bottom) - 6));
  return `inset(${top}px ${right}px ${bottom}px ${left}px round 12px)`;
}

function updateFullscreenButton(fullscreen) {
  const button = state.dialog?.querySelector('[data-ze-action="fullscreen"]');
  if (!button) return;
  button.setAttribute("aria-pressed", String(fullscreen));
  button.textContent = fullscreen ? "⤡" : "⛶";
  button.title = tr(fullscreen ? "exitFullscreen" : "enterFullscreen");
}

function syncOverlayLock() {
  const locked = !!state.dialog || !!document.querySelector(".ze-backdrop, .ze-dialog");
  document.documentElement.classList.toggle("ze-overlay-open", locked);
  document.body.classList.toggle("ze-overlay-open", locked);
}

async function toggleFullscreen() {
  const backdrop = state.dialog;
  if (!backdrop) return;
  const dialog = backdrop.querySelector(".ze-dialog");
  state.toggleAnim?.cancel();
  state.toggleAnim = null;
  const expanding = !state.fullscreen;
  const before = dialog?.getBoundingClientRect();

  if (expanding) {
    backdrop.classList.add("is-fullscreen");
    dialog?.classList.add("is-fullscreen");
    state.fullscreen = true;
    updateFullscreenButton(true);
    // Reveal from the previous dialog rect; boundingBox is already full viewport.
    if (dialog && before) {
      state.toggleAnim = animateClip(dialog,
        [{ clipPath: insetFromRect(before) }, { clipPath: FULL_CLIP }],
        { duration: TOGGLE_MS, easing: "cubic-bezier(.22, .85, .2, 1)", fill: "backwards" });
      if (state.toggleAnim) dialog.dataset.zeReveal = "expand";
    }
    return;
  }

  // Collapse: measure the compact target rect without painting it, then clip down to it.
  let targetClip = "";
  if (dialog) {
    backdrop.classList.remove("is-fullscreen");
    dialog.classList.remove("is-fullscreen");
    const after = dialog.getBoundingClientRect();
    backdrop.classList.add("is-fullscreen");
    dialog.classList.add("is-fullscreen");
    targetClip = insetFromRect(after);
  }
  state.fullscreen = false;
  updateFullscreenButton(false);
  const applyCollapsed = () => {
    backdrop.classList.remove("is-fullscreen");
    dialog?.classList.remove("is-fullscreen");
    delete dialog?.dataset.zeReveal;
    state.toggleAnim = null;
  };
  if (!dialog || !targetClip || reducedMotion()) { applyCollapsed(); return; }
  const anim = animateClip(dialog,
    [{ clipPath: FULL_CLIP }, { clipPath: targetClip }],
    { duration: Math.round(TOGGLE_MS * 0.85), easing: "cubic-bezier(.4, 0, .8, 1)", fill: "forwards" });
  if (!anim) { applyCollapsed(); return; }
  dialog.dataset.zeReveal = "collapse";
  state.toggleAnim = anim;
  try { await anim.finished; } catch { /* superseded by a newer toggle */ }
  if (state.toggleAnim === anim) applyCollapsed();
}

function toolbarHtml() {
  return TOOLBAR.map((item) => {
    if (item.sep) return '<span class="ze-sep" aria-hidden="true"></span>';
    return `<button type="button" class="ze-tool" data-ze-action="${item.name}" title="${esc(tr(item.title))}">${item.html}</button>`;
  }).join("");
}

function dialogHeader(title, path) {
  return `
       <header class="ze-header">
         <div class="ze-title">
           <span class="ze-badge">DEV</span>
           <strong>${esc(title)}</strong>
           <span class="ze-path">${esc(path)}</span>
         </div>
         <span class="ze-spacer"></span>
         <button type="button" class="ze-tool" data-ze-action="fullscreen" aria-pressed="false" title="${esc(tr("enterFullscreen"))}">⛶</button>
         <button type="button" class="ze-tool" data-ze-action="close" title="${esc(tr("close"))}">✕</button>
       </header>`;
}

function dialogPanes() {
  return `
       <div class="ze-toolbar" role="toolbar" aria-label="Markdown">${toolbarHtml()}</div>
       <div class="ze-panes">
         <div class="ze-pane">
           <div class="ze-pane-label">Markdown</div>
           <textarea class="ze-textarea" spellcheck="false" aria-label="Markdown" placeholder="${esc(tr("textPlaceholder"))}"></textarea>
         </div>
         <div class="ze-pane">
           <div class="ze-pane-label">${esc(tr("preview"))}</div>
           <div class="ze-preview note-i18n-body"></div>
         </div>
       </div>`;
}

function dateFieldsHtml(created, modified) {
  return `
        <label class="ze-field ze-date-field"><span>${esc(tr("createdField"))}</span>
          <input class="ze-input ze-created-input" type="date" value="${esc(created)}">
        </label>
        <label class="ze-field ze-date-field"><span>${esc(tr("modifiedField"))}</span>
          <input class="ze-input ze-modified-input" type="date" value="${esc(modified)}">
        </label>`;
}

function syncDateInputsToFrontmatter() {
  const created = isoDateField(state.createdInput?.value);
  const modified = isoDateField(state.modifiedInput?.value);
  if (created || modified) {
    state.dateFieldsTouched = true;
    updateFrontmatterFields({
      ...(created ? { created } : {}),
      ...(modified ? { modified } : {}),
    });
  }
}

function attachDialog(backdrop) {
  document.body.appendChild(backdrop);
  state.dialog = backdrop;
  syncOverlayLock();
  state.textarea = backdrop.querySelector(".ze-textarea");
  state.preview = backdrop.querySelector(".ze-preview");
  state.status = backdrop.querySelector(".ze-status");
  state.saveButton = backdrop.querySelector(".ze-submit");
  state.undoButton = backdrop.querySelector('[data-ze-action="undo"]');
  state.redoButton = backdrop.querySelector('[data-ze-action="redo"]');
  state.titleInput = backdrop.querySelector(".ze-title-input");
  state.sectionInput = backdrop.querySelector(".ze-section-input");
  state.createdInput = backdrop.querySelector(".ze-created-input");
  state.modifiedInput = backdrop.querySelector(".ze-modified-input");
  if (!WRITE_ENABLED && state.saveButton) {
    state.saveButton.disabled = true;
    state.saveButton.title = tr("writeDisabled");
  }
  state.saving = false;
  state.history = [{ value: state.textarea.value, start: 0, end: 0 }];
  state.hIndex = 0;
  state.previewSeq += 1;
  state.textarea.addEventListener("input", () => {
    pushHistory();
    syncMetaInputsFromFrontmatter();
    schedulePreview();
  });
  state.sectionInput?.addEventListener("input", () => {
    updateFrontmatterFields({ section: normalizeClientSection(state.sectionInput.value) });
  });
  for (const input of [state.createdInput, state.modifiedInput]) {
    input?.addEventListener("input", syncDateInputsToFrontmatter);
    input?.addEventListener("change", syncDateInputsToFrontmatter);
  }
  backdrop.addEventListener("mousedown", (event) => {
    if (event.target === backdrop) closeEditor();
  });
  updateHistoryButtons();
  renderPreview();
}

function buildDialog(data) {
  const footerButtons = `
        <button type="button" class="ze-button" data-ze-action="copy">${esc(tr("copy"))}</button>
        <button type="button" class="ze-button" data-ze-action="download">${esc(tr("download"))}</button>
        ${data.slug && WRITE_ENABLED ? `<button type="button" class="ze-button danger" data-ze-action="delete">${esc(tr("delete"))}</button>` : ""}
        <button type="button" class="ze-button" data-ze-action="cancel">${esc(tr("cancel"))}</button>
        <button type="button" class="ze-button primary ze-submit" data-ze-action="save">${esc(tr("save"))}</button>`;
  const fields = frontmatterFields(data.text);
  const created = isoDateField(fields.created || fields.date) || isoDateField(data.created) || localIsoDate();
  const modified = isoDateField(fields.modified || fields.updated) || isoDateField(data.modified) || created;
  const backdrop = document.createElement("div");
  backdrop.className = "ze-backdrop";
  backdrop.innerHTML = `
    <section class="ze-dialog" role="dialog" aria-modal="true" aria-label="${esc(tr("editor"))}">
      ${dialogHeader(tr("editor"), data.path || data.relative || data.slug)}
      <div class="ze-create-fields">${dateFieldsHtml(created, modified)}
      </div>
      ${dialogPanes()}
      <footer class="ze-footer">
        <span class="ze-status"></span>
        <span class="ze-spacer"></span>${footerButtons}
      </footer>
    </section>`;
  attachDialog(backdrop);
  state.mode = "edit";
  state.slug = data.slug || "";
  state.relative = data.relative || "";
  state.lang = data.lang || "ru";
  state.original = String(data.text || "");
  state.originalCreated = created;
  state.originalModified = modified;
  state.dateFieldsTouched = false;
  state.textarea.value = state.original;
  state.history = [{ value: state.original, start: 0, end: 0 }];
  state.hIndex = 0;
  updateHistoryButtons();
  setStatus(data.fallback ? `${tr("fallbackHint")} ${tr("devHint")}` : tr("devHint"));
  void renderPreview();
  state.textarea.focus();
}

async function openCreateDialog() {
  if (state.dialog) return;
  let sections = [];
  try {
    const response = await fetch(`${API}/sections`, { cache: "no-store" });
    const data = await response.json().catch(() => ({}));
    if (response.ok) sections = data.sections || [];
  } catch { /* notes can still be created without the section list */ }
  const options = sections.map((section) => `<option value="${esc(section)}"></option>`).join("");
  const today = localIsoDate();
  const backdrop = document.createElement("div");
  backdrop.className = "ze-backdrop";
  backdrop.innerHTML = `
    <section class="ze-dialog" role="dialog" aria-modal="true" aria-label="${esc(tr("newNote"))}">
      ${dialogHeader(tr("newNote"), "src/notes/ru/…")}
      <div class="ze-create-fields">
        <label class="ze-field"><span>${esc(tr("titleField"))}</span>
          <input class="ze-input ze-title-input" type="text" placeholder="${esc(tr("titlePlaceholder"))}" autocomplete="off">
        </label>
        <label class="ze-field"><span>${esc(tr("sectionField"))}</span>
          <input class="ze-input ze-section-input" type="text" list="ze-section-list" placeholder="${esc(tr("sectionPlaceholder"))}" autocomplete="off">
          <datalist id="ze-section-list">${options}</datalist>
        </label>${dateFieldsHtml(today, today)}
      </div>
      ${dialogPanes()}
      <footer class="ze-footer">
        <span class="ze-status"></span>
        <span class="ze-spacer"></span>
        <button type="button" class="ze-button" data-ze-action="cancel">${esc(tr("cancel"))}</button>
        <button type="button" class="ze-button primary ze-submit" data-ze-action="create">${esc(tr("create"))}</button>
      </footer>
    </section>`;
  attachDialog(backdrop);
  state.mode = "create";
  state.slug = "";
  state.relative = "";
  state.lang = "ru";
  state.defaultCreated = today;
  state.defaultModified = today;
  state.originalCreated = today;
  state.originalModified = today;
  state.dateFieldsTouched = false;
  state.createInitial = buildFrontmatter("", { created: today, modified: today });
  state.original = state.createInitial;
  state.textarea.value = state.createInitial;
  state.history = [{ value: state.textarea.value, start: 0, end: 0 }];
  state.hIndex = 0;
  state.titleInput.value = "";
  state.sectionInput.value = "";
  state.createdInput.value = today;
  state.modifiedInput.value = today;
  updateHistoryButtons();
  void renderPreview();
  setStatus(tr("createHint"));
  state.titleInput.focus();
}

function isDirty() {
  if (!state.dialog) return false;
  if (state.mode === "create") {
    return state.textarea.value !== state.createInitial ||
      Boolean(state.titleInput?.value || state.sectionInput?.value) ||
      state.createdInput?.value !== state.defaultCreated ||
      state.modifiedInput?.value !== state.defaultModified;
  }
  return state.textarea.value !== state.original;
}

function closeEditor(force = false) {
  if (!state.dialog) return;
  if (!force && isDirty() && !window.confirm(tr("discard"))) return;
  window.clearTimeout(state.previewTimer);
  state.toggleAnim?.cancel();
  state.toggleAnim = null;
  state.dialog.remove();
  state.dialog = null;
  state.textarea = null;
  state.preview = null;
  state.status = null;
  state.saveButton = null;
  state.undoButton = null;
  state.redoButton = null;
  state.titleInput = null;
  state.sectionInput = null;
  state.createdInput = null;
  state.modifiedInput = null;
  state.defaultCreated = "";
  state.defaultModified = "";
  state.createInitial = "";
  state.slug = "";
  state.relative = "";
  state.lang = "ru";
  state.original = "";
  state.originalCreated = "";
  state.originalModified = "";
  state.dateFieldsTouched = false;
  state.mode = "edit";
  state.saving = false;
  state.fullscreen = false;
  syncOverlayLock();
  scanPage();
}

function setStatus(message, error = false) {
  if (!state.status) return;
  state.status.textContent = message;
  state.status.classList.toggle("error", Boolean(error));
}

function flash(message, error = false) {
  const el = document.createElement("div");
  el.className = `ze-toast${error ? " error" : ""}`;
  el.textContent = message;
  document.body.appendChild(el);
  window.setTimeout(() => el.remove(), 2800);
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
  syncMetaInputsFromFrontmatter();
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
  const html = await renderMarkdown(state.textarea.value);
  if (seq !== state.previewSeq || !state.preview) return;
  state.preview.innerHTML = html;
}

function schedulePreview() {
  window.clearTimeout(state.previewTimer);
  state.previewTimer = window.setTimeout(renderPreview, 180);
}

/* ----------Copy / download / create / delete ---------- */

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const helper = document.createElement("textarea");
  helper.value = text;
  helper.style.position = "fixed";
  helper.style.opacity = "0";
  document.body.appendChild(helper);
  helper.select();
  const ok = document.execCommand("copy");
  helper.remove();
  if (!ok) throw new Error("copy failed");
}

async function copyNote(slug) {
  try {
    const data = await fetchNote(slug);
    await copyText(String(data.text || ""));
    flash(`${tr("copied")}: ${data.path || data.relative}`);
  } catch (error) {
    flash(`${tr("copyError")}: ${error?.message || error}`, true);
  }
}

function fileName(relative, slug) {
  const base = String(relative || slug || "note.md").split("/").pop();
  return base.endsWith(".md") ? base : `${base}.md`;
}

function downloadText(text, filename) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename || "note.md";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function downloadNote(slug) {
  try {
    const data = await fetchNote(slug);
    downloadText(String(data.text || ""), fileName(data.relative, slug));
  } catch (error) {
    flash(`${tr("downloadTitle")}: ${error?.message || error}`, true);
  }
}

async function deleteNote(slug) {
  if (!slug) return;
  let data;
  try { data = await fetchNote(slug); }
  catch (error) { window.alert(`${tr("loadError")}: ${error?.message || error}`); return; }
  const message = tr("deleteConfirm")
    .replace("{title}", data.title || slug)
    .replace("{path}", data.path || data.relative || slug);
  if (!window.confirm(message)) return;
  try {
    assertWriteEnabled();
    const response = await fetch(`${API}/note/delete`, {
      method: "POST",
      headers: writeHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ slug: data.slug || slug, relative: data.relative }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `HTTP ${response.status}`);
    flash(tr("deleted"));
    window.location.assign(new URL("./", window.location.href).href);
  } catch (error) {
    window.alert(`${tr("deleteError")}: ${error?.message || error}`);
  }
}

async function save() {
  if (!state.dialog || state.saving) return;
  state.saving = true;
  if (state.saveButton) state.saveButton.disabled = true;
  setStatus(tr("saving"));
  try {
    assertWriteEnabled();
    const response = await fetch(`${API}/note`, {
      method: "POST",
      headers: writeHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        slug: state.slug,
        relative: state.relative,
        lang: state.lang,
        text: state.textarea.value,
        keepModified: state.dateFieldsTouched,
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

async function createNote() {
  if (!state.dialog || state.saving) return;
  const title = state.titleInput.value.trim();
  if (!title) { setStatus(tr("titleRequired"), true); state.titleInput.focus(); return; }
  state.saving = true;
  if (state.saveButton) state.saveButton.disabled = true;
  setStatus(tr("saving"));
  try {
    assertWriteEnabled();
    const response = await fetch(`${API}/note/create`, {
      method: "POST",
      headers: writeHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        title,
        section: state.sectionInput.value,
        created: state.createdInput?.value || "",
        text: state.textarea.value,
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
    setStatus(`${tr("created")}: ${data.path || data.relative}`);
    rememberNewNote(data.slug);
    window.setTimeout(() => {
      closeEditor(true);
      window.location.reload();
    }, 350);
  } catch (error) {
    state.saving = false;
    if (state.saveButton) state.saveButton.disabled = false;
    setStatus(`${tr("createError")}: ${error?.message || error}`, true);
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
    const noteButton = target.closest("[data-zqwy-action]");
    if (noteButton && !noteButton.closest(".ze-dialog")) {
      event.preventDefault();
      event.stopPropagation();
      const action = noteButton.dataset.zqwyAction;
      const slug = noteButton.dataset.zqwySlug;
      if (action === "create") void openCreateDialog();
      else if (action === "edit") void openEditor(slug);
      else if (action === "copy") void copyNote(slug);
      else if (action === "download") void downloadNote(slug);
      else if (action === "delete") void deleteNote(slug);
      return;
    }
    const actionButton = target.closest("[data-ze-action]");
    if (actionButton && state.dialog) {
      event.preventDefault();
      event.stopPropagation();
      const action = actionButton.dataset.zeAction;
      if (action === "close" || action === "cancel") closeEditor();
      else if (action === "fullscreen") toggleFullscreen();
      else if (action === "save") void save();
      else if (action === "create") void createNote();
      else if (action === "copy") {
        void copyText(state.textarea.value)
          .then(() => flash(tr("copied")))
          .catch((error) => flash(`${tr("copyError")}: ${error?.message || error}`, true));
      } else if (action === "download") downloadText(state.textarea.value, fileName(state.relative, state.slug));
      else if (action === "delete") {
        const slug = state.slug;
        closeEditor(true);
        void deleteNote(slug);
      } else ACTIONS[action]?.();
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
    if (mod && key === "s") {
      event.preventDefault();
      if (state.mode === "create") void createNote(); else void save();
      return;
    }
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

  // The "✎" button in full-screen reading mode comes from note-fullscreen.js.
  document.addEventListener("zqwy:note-edit", (event) => {
    void openEditor(event.detail?.slug || "");
  });

  // SPA navigation changes .page-content without reloading the module.
  window.addEventListener("zqwy:pagechange", () => {
    if (!state.dialog) window.setTimeout(scanPage, 0);
  });

  const onReady = () => { scanPage(); revealNewNote(); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", onReady);
  else onReady();
}

bindOnce();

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
    modeGroup: "Режим предпросмотра", modeSplit: "Раздельно", modeLive: "Живой предпросмотр",
    modeSplitTitle: "Два поля: исходный Markdown и предпросмотр",
    modeLiveTitle: "Одно поле: markdown сразу отображается; курсор или выделение на строке показывает исходную разметку",
    splitResizeLabel: "Разделитель панелей Markdown и предпросмотра",
    splitResizeTitle: "Потяните, чтобы изменить размер панелей; двойной клик — поровну",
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
    modeGroup: "Preview mode", modeSplit: "Split", modeLive: "Live preview",
    modeSplitTitle: "Two panes: Markdown source and preview",
    modeLiveTitle: "Single field: markdown renders in place; placing the cursor or selecting a line shows its raw markup",
    splitResizeLabel: "Markdown and preview split divider",
    splitResizeTitle: "Drag to resize the panes; double-click to reset to 50/50",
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
    modeGroup: "Eelvaate režiim", modeSplit: "Jagatud", modeLive: "Otse-eelvaade",
    modeSplitTitle: "Kaks välja: Markdown-i lähtekood ja eelvaade",
    modeLiveTitle: "Üks väli: markdown kuvatakse kohe; kursor või valik reale näitab lähtemärget",
    splitResizeLabel: "Markdowni ja eelvaate eraldaja",
    splitResizeTitle: "Lohista paneelide suuruse muutmiseks; topeltklõps — võrdselt",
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
    modeGroup: "Vorschau-Modus", modeSplit: "Geteilt", modeLive: "Live-Vorschau",
    modeSplitTitle: "Zwei Felder: Markdown-Quelle und Vorschau",
    modeLiveTitle: "Ein Feld: Markdown wird direkt formatiert; Cursor oder Auswahl in einer Zeile zeigt den Quelltext",
    splitResizeLabel: "Trennlinie zwischen Markdown und Vorschau",
    splitResizeTitle: "Ziehen, um die Bereiche anzupassen; Doppelklick für 50/50",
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
    modeGroup: "Ванномань режим", modeSplit: "Кавто поле", modeLive: "Од поле",
    modeSplitTitle: "Кавто поле: markdown лисьмапрясь ды икелепелев ванномась",
    modeLiveTitle: "Од поле: markdown шуды ванови; курсор эли линиясь лувневи сонзэ исходный разметкась нееви",
    splitResizeLabel: "Markdown ды ваномась ютксо чутькс",
    splitResizeTitle: "Чудемс, мезе пелькстнень покшчисэ; кавто кликс — тапсо пелькссэ",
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
  panes: null, paneSource: null, panePreview: null, paneLive: null,
  splitter: null, splitX: 50, splitY: 50,
  live: null, livePlaceholder: null,
  viewMode: "split", viewModeAnims: [], viewModeGhosts: [], viewModeTimer: 0,
  liveLines: [], liveStarts: [],
  liveSel: { start: 0, end: 0, dir: "forward" },
  livePointerDown: false, liveComposing: false, liveSelTimer: 0,
  defaultCreated: "", defaultModified: "", createInitial: "",
  fullscreen: false, toggleAnim: null,
  openOrigin: null, openOriginRect: null, openAnims: [], openAnimTimer: 0,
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
  if (isLiveMode()) renderLive({ start, end, focus: false });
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
  const expandButton = inlineComposer.root?.querySelector("[data-zqwy-inline-expand]") || null;
  void openCreateDialog(expandButton).then(() => {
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
      if (isLiveMode()) renderLive({ start: front.length, end: front.length, focus: false });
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

async function openEditor(slug, origin = null) {
  if (state.dialog || !slug) return;
  let data;
  try { data = await fetchNote(slug); }
  catch (error) { window.alert(`${tr("loadError")}: ${error?.message || error}`); return; }
  buildDialog(data, origin);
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

const EDITOR_OPEN_MS = 320;
const EDITOR_CLOSE_MS = 210;
const EDITOR_OPEN_EASE = "cubic-bezier(.22, .85, .2, 1)";
const EDITOR_CLOSE_EASE = "cubic-bezier(.4, 0, .8, 1)";

function visibleOriginRect(origin) {
  if (!origin?.isConnected || typeof origin.getBoundingClientRect !== "function") return null;
  const r = origin.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return null;
  if (r.bottom <= 0 || r.top >= window.innerHeight || r.right <= 0 || r.left >= window.innerWidth) return null;
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
}

/** inset(...) of targetRect (viewport coords) relative to elRect, always valid and interpolable. */
function dialogClipBetween(elRect, targetRect, radiusPx = 12) {
  const clampX = (v) => Math.max(elRect.left, Math.min(elRect.right, v));
  const clampY = (v) => Math.max(elRect.top, Math.min(elRect.bottom, v));
  const l = clampX(targetRect.left);
  const r = Math.max(l, clampX(targetRect.right));
  const t = clampY(targetRect.top);
  const b = Math.max(t, clampY(targetRect.bottom));
  const top = Math.max(0, t - elRect.top);
  const right = Math.max(0, elRect.right - r);
  const bottom = Math.max(0, elRect.bottom - b);
  const left = Math.max(0, l - elRect.left);
  return `inset(${top.toFixed(2)}px ${right.toFixed(2)}px ${bottom.toFixed(2)}px ${left.toFixed(2)}px round ${radiusPx}px)`;
}

function rectsOverlap(a, b) {
  return a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
}

function cancelEditorOpenAnims(backdrop) {
  const anims = state.openAnims;
  state.openAnims = [];
  window.clearTimeout(state.openAnimTimer);
  state.openAnimTimer = 0;
  for (const anim of anims) {
    try { anim.cancel(); } catch { /* ignore */ }
  }
  const host = backdrop || state.dialog;
  if (host && host.dataset.zeMotion === "open") delete host.dataset.zeMotion;
}

function runEditorOpenAnimation(backdrop, origin) {
  const openOrigin = origin instanceof Element ? origin : null;
  state.openOrigin = openOrigin;
  state.openOriginRect = visibleOriginRect(openOrigin);
  if (reducedMotion() || typeof backdrop.animate !== "function") return;
  const dialog = backdrop.querySelector(".ze-dialog");
  if (!dialog) return;
  const dialogRect = dialog.getBoundingClientRect();
  if (dialogRect.width < 2 || dialogRect.height < 2) return;
  const originRect = state.openOriginRect;
  const startClip = originRect
    ? dialogClipBetween(dialogRect, originRect, 14)
    : "inset(18% 20% 18% 20% round 18px)";
  const endClip = dialogClipBetween(dialogRect, dialogRect, 12);

  const anims = [];
  const push = (el, frames, options) => {
    const anim = animateClip(el, frames, options);
    if (anim) anims.push(anim);
  };
  push(dialog, [{ clipPath: startClip }, { clipPath: endClip }], {
    duration: EDITOR_OPEN_MS, easing: EDITOR_OPEN_EASE, fill: "backwards",
  });
  push(backdrop, [{ opacity: 0 }, { opacity: 1 }], {
    duration: Math.round(EDITOR_OPEN_MS * 0.65), easing: "ease-out", fill: "backwards",
  });
  if (state.panes) {
    push(state.panes, [{ opacity: 0 }, { opacity: 1 }], {
      duration: Math.round(EDITOR_OPEN_MS * 0.55), delay: 70, easing: "ease-out", fill: "backwards",
    });
  }
  if (!anims.length) return;
  state.openAnims = anims;
  backdrop.dataset.zeMotion = "open";
  const clearOpen = () => {
    if (state.openAnims !== anims) return;
    for (const anim of anims) {
      try { anim.cancel(); } catch { /* ignore */ }
    }
    state.openAnims = [];
    window.clearTimeout(state.openAnimTimer);
    state.openAnimTimer = 0;
    if (backdrop.dataset.zeMotion === "open") delete backdrop.dataset.zeMotion;
  };
  state.openAnimTimer = window.setTimeout(clearOpen, EDITOR_OPEN_MS + 300);
  Promise.allSettled(anims.map((anim) => anim.finished)).then(clearOpen);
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

function toggleFullscreen() {
  const backdrop = state.dialog;
  if (!backdrop) return;
  const dialog = backdrop.querySelector(".ze-dialog");
  if (!dialog) return;

  // Sample live clip before cancelling running animations so reversals start
  // from what is actually on screen rather than jumping to a keyframe.
  const liveClip = getComputedStyle(dialog).clipPath;
  state.toggleAnim?.cancel();
  state.toggleAnim = null;
  cancelEditorOpenAnims(backdrop);

  const expanding = !state.fullscreen;
  const before = dialog.getBoundingClientRect();

  if (expanding) {
    backdrop.classList.add("is-fullscreen");
    dialog.classList.add("is-fullscreen");
    state.fullscreen = true;
    updateFullscreenButton(true);
    // Reveal from the previous windowed rect (expressed as insets relative to
    // the fullscreen dialog's own border box); layout box is already full size.
    const fullRect = dialog.getBoundingClientRect();
    const fromClip = liveClip.startsWith("inset(")
      ? liveClip
      : dialogClipBetween(fullRect, before, 12);
    const anim = animateClip(dialog,
      [{ clipPath: fromClip }, { clipPath: FULL_CLIP }],
      { duration: TOGGLE_MS, easing: "cubic-bezier(.22, .85, .2, 1)", fill: "backwards" });
    state.toggleAnim = anim;
    if (!anim) { delete dialog.dataset.zeReveal; return; }
    dialog.dataset.zeReveal = "expand";
    anim.finished.then(() => {
      if (state.toggleAnim !== anim) return;
      try { anim.cancel(); } catch { /* ignore */ }
      state.toggleAnim = null;
      if (dialog.dataset.zeReveal === "expand") delete dialog.dataset.zeReveal;
    }, () => { /* superseded by a newer toggle */ });
    return;
  }

  // Collapse: measure the compact target rect without painting the intermediate
  // layout, keep the fullscreen box underneath during the tween, and compute the
  // target clip relative to the fullscreen dialog (not the viewport).
  backdrop.classList.remove("is-fullscreen");
  dialog.classList.remove("is-fullscreen");
  const after = dialog.getBoundingClientRect();
  backdrop.classList.add("is-fullscreen");
  dialog.classList.add("is-fullscreen");
  const fullRect = dialog.getBoundingClientRect();
  const targetClip = dialogClipBetween(fullRect, after, 12);
  state.fullscreen = false;
  updateFullscreenButton(false);

  const applyCollapsed = (anim) => {
    if (anim && state.toggleAnim !== anim) return;
    // Swap layout classes and cancel the forwards-filled animation in the same
    // synchronous turn so no painted frame shows stale or double clipping.
    backdrop.classList.remove("is-fullscreen");
    dialog.classList.remove("is-fullscreen");
    if (anim) { try { anim.cancel(); } catch { /* ignore */ } }
    delete dialog.dataset.zeReveal;
    if (!anim || state.toggleAnim === anim) state.toggleAnim = null;
    state.fullscreen = false;
  };

  if (reducedMotion()) { applyCollapsed(null); return; }
  const fromClip = liveClip.startsWith("inset(") ? liveClip : FULL_CLIP;
  const anim = animateClip(dialog,
    [{ clipPath: fromClip }, { clipPath: targetClip }],
    { duration: Math.round(TOGGLE_MS * 0.85), easing: "cubic-bezier(.4, 0, .8, 1)", fill: "forwards" });
  if (!anim) { applyCollapsed(null); return; }
  dialog.dataset.zeReveal = "collapse";
  state.toggleAnim = anim;
  anim.finished.then(() => applyCollapsed(anim), () => { /* superseded by a newer toggle */ });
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
       <div class="ze-toolbar" role="toolbar" aria-label="Markdown">${toolbarHtml()}
         <span class="ze-spacer"></span>
         <div class="ze-modes" role="group" aria-label="${esc(tr("modeGroup"))}">
           <button type="button" class="ze-tool ze-mode-button" data-ze-mode="split" aria-pressed="true" title="${esc(tr("modeSplitTitle"))}">${esc(tr("modeSplit"))}</button>
           <button type="button" class="ze-tool ze-mode-button" data-ze-mode="live" aria-pressed="false" title="${esc(tr("modeLiveTitle"))}">${esc(tr("modeLive"))}</button>
         </div>
       </div>
       <div class="ze-panes" data-view-mode="split">
         <div class="ze-pane ze-pane-source">
           <div class="ze-pane-label">Markdown</div>
           <textarea class="ze-textarea" spellcheck="false" aria-label="Markdown" placeholder="${esc(tr("textPlaceholder"))}"></textarea>
         </div>
         <div class="ze-splitter" role="separator" tabindex="0" aria-orientation="vertical" aria-valuemin="20" aria-valuemax="80" aria-valuenow="50" aria-label="${esc(tr("splitResizeLabel"))}" title="${esc(tr("splitResizeTitle"))}" hidden></div>
         <div class="ze-pane ze-pane-preview">
           <div class="ze-pane-label">${esc(tr("preview"))}</div>
           <div class="ze-preview note-i18n-body"></div>
         </div>
         <div class="ze-pane ze-pane-live" hidden>
           <div class="ze-pane-label">${esc(tr("modeLive"))}</div>
           <div class="ze-live-wrap">
             <div class="ze-live note-i18n-body" contenteditable="true" role="textbox" aria-multiline="true" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="${esc(tr("modeLive"))}"></div>
             <div class="ze-live-placeholder" hidden>${esc(tr("textPlaceholder"))}</div>
           </div>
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
  state.panes = backdrop.querySelector(".ze-panes");
  state.paneSource = backdrop.querySelector(".ze-pane-source");
  state.panePreview = backdrop.querySelector(".ze-pane-preview");
  state.paneLive = backdrop.querySelector(".ze-pane-live");
  state.splitter = backdrop.querySelector(".ze-splitter");
  state.live = backdrop.querySelector(".ze-live");
  state.livePlaceholder = backdrop.querySelector(".ze-live-placeholder");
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
  state.livePointerDown = false;
  state.liveComposing = false;
  state.liveSel = { start: 0, end: 0, dir: "forward" };
  backdrop.querySelector(".ze-toolbar")?.addEventListener("mousedown", (event) => {
    if (event.target instanceof Element && event.target.closest(".ze-tool")) event.preventDefault();
  });
  bindLiveSurface(state.live);
  bindSplitter(state.splitter);
  loadSplitRatio();
  applyViewMode(loadViewMode());
  state.textarea.addEventListener("input", () => {
    if (isLiveMode()) {
      renderLive({ start: state.textarea.selectionStart, end: state.textarea.selectionEnd, focus: false });
    }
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

function buildDialog(data, origin = null) {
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
  if (isLiveMode()) {
    state.textarea.setSelectionRange(0, 0);
    renderLive({ start: 0, end: 0, focus: true });
  } else {
    state.textarea.focus();
  }
  void renderPreview();
  runEditorOpenAnimation(backdrop, origin);
}

async function openCreateDialog(origin = null) {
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
  if (isLiveMode()) {
    state.textarea.setSelectionRange(0, 0);
    renderLive({ start: 0, end: 0, focus: false });
  }
  void renderPreview();
  setStatus(tr("createHint"));
  state.titleInput.focus();
  runEditorOpenAnimation(backdrop, origin);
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
  if (!state.dialog) return Promise.resolve();
  if (isLiveMode()) flushLiveToTextarea();
  if (!force && isDirty() && !window.confirm(tr("discard"))) return Promise.resolve();

  const backdrop = state.dialog;
  const dialog = backdrop.querySelector(".ze-dialog");
  const origin = state.openOrigin;
  const originRectSnapshot = state.openOriginRect;
  // Sample the live clip before cancelling open/toggle animations so an
  // interrupted entrance/resize reverses smoothly without a visual jump.
  const runningClip = dialog ? getComputedStyle(dialog).clipPath : "none";

  cancelEditorOpenAnims(backdrop);
  stopSplitDrag();
  cleanupViewModeTransition();
  window.clearTimeout(state.previewTimer);
  window.clearTimeout(state.liveSelTimer);
  state.liveSelTimer = 0;
  state.toggleAnim?.cancel();
  state.toggleAnim = null;

  // Detach logically right away so typing/Escape/open clicks go to the page;
  // the backdrop stays in the DOM (inert, non-interactive) only for the exit tween.
  state.dialog = null;
  state.textarea = null;
  state.preview = null;
  state.panes = null;
  state.paneSource = null;
  state.panePreview = null;
  state.paneLive = null;
  state.splitter = null;
  state.live = null;
  state.livePlaceholder = null;
  state.liveLines = [];
  state.liveStarts = [];
  state.livePointerDown = false;
  state.liveComposing = false;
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
  state.openOrigin = null;
  state.openOriginRect = null;

  if (backdrop.contains(document.activeElement)) {
    try { document.activeElement.blur(); } catch { /* ignore */ }
  }
  backdrop.classList.add("is-closing");
  backdrop.dataset.zeMotion = "close";
  backdrop.style.pointerEvents = "none";
  backdrop.setAttribute("aria-hidden", "true");
  backdrop.inert = true;
  // Keep the page scroll lock while the exit animation is still on screen.
  syncOverlayLock();
  scanPage();

  const anims = [];
  let resolveDone;
  const closed = new Promise((resolve) => { resolveDone = resolve; });
  let done = false;
  let safetyTimer = 0;
  const finish = () => {
    if (done) return;
    done = true;
    window.clearTimeout(safetyTimer);
    for (const anim of anims) {
      try { anim.cancel(); } catch { /* ignore */ }
    }
    backdrop.remove();
    syncOverlayLock();
    if (!state.dialog && origin?.isConnected) {
      try { origin.focus({ preventScroll: true }); } catch { /* ignore */ }
    }
    resolveDone();
  };

  if (!reducedMotion() && dialog && typeof backdrop.animate === "function") {
    const dialogRect = dialog.getBoundingClientRect();
    const fromClip = runningClip.startsWith("inset(")
      ? runningClip
      : `inset(0px 0px 0px 0px round ${backdrop.classList.contains("is-fullscreen") ? "0px" : "12px"})`;
    const targetRect = visibleOriginRect(origin) || originRectSnapshot;
    const toClip = targetRect && dialogRect.width > 2 && rectsOverlap(targetRect, dialogRect)
      ? dialogClipBetween(dialogRect, targetRect, 12)
      : "inset(38% 40% 38% 40% round 14px)";
    const clipAnim = animateClip(dialog, [{ clipPath: fromClip }, { clipPath: toClip }], {
      duration: EDITOR_CLOSE_MS, easing: EDITOR_CLOSE_EASE, fill: "forwards",
    });
    const fadeAnim = animateClip(backdrop, [{ opacity: 1 }, { opacity: 0 }], {
      duration: EDITOR_CLOSE_MS, easing: "ease-in", fill: "forwards",
    });
    if (clipAnim) anims.push(clipAnim);
    if (fadeAnim) anims.push(fadeAnim);
  }
  if (!anims.length) { finish(); return closed; }
  safetyTimer = window.setTimeout(finish, EDITOR_CLOSE_MS + 350);
  Promise.allSettled(anims.map((anim) => anim.finished)).then(finish);
  return closed;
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
  state.textarea.setSelectionRange(entry.start, entry.end);
  if (isLiveMode()) renderLive({ start: entry.start, end: entry.end, focus: true });
  else { state.textarea.focus(); state.textarea.setSelectionRange(entry.start, entry.end); }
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
  syncTextareaSelectionFromLive();
  el.setRangeText(text, el.selectionStart, el.selectionEnd, "end");
  el.setSelectionRange(selStart, selEnd);
  if (isLiveMode()) renderLive({ start: selStart, end: selEnd, focus: true });
  else { el.focus(); el.setSelectionRange(selStart, selEnd); }
  pushHistory();
  schedulePreview();
}

function wrap(before, after, placeholder) {
  const el = state.textarea;
  if (!el) return;
  syncTextareaSelectionFromLive();
  const start = el.selectionStart;
  const end = el.selectionEnd;
  const body = el.value.slice(start, end) || placeholder;
  replaceRange(before + body + after, start + before.length, start + before.length + body.length);
}

function prefixLines(makePrefix) {
  const el = state.textarea;
  if (!el) return;
  syncTextareaSelectionFromLive();
  const value = el.value;
  const selStart = el.selectionStart;
  const selEnd = el.selectionEnd;
  const startLine = value.lastIndexOf("\n", Math.max(0, selStart - 1)) + 1;
  const effectiveEnd = selEnd > selStart && value[selEnd - 1] === "\n" ? selEnd - 1 : selEnd;
  let endLine = value.indexOf("\n", effectiveEnd);
  if (endLine === -1) endLine = value.length;
  const lines = value.slice(startLine, endLine).split("\n").map(makePrefix).join("\n");
  el.setRangeText(lines, startLine, endLine, "end");
  const nextEnd = startLine + lines.length;
  el.setSelectionRange(startLine, nextEnd);
  if (isLiveMode()) renderLive({ start: startLine, end: nextEnd, focus: true });
  else { el.focus(); el.setSelectionRange(startLine, nextEnd); }
  pushHistory();
  schedulePreview();
}

const stripMarker = (line) => line.replace(/^(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+\.\s+|- \[[ xX]\]\s+)/, "");

function insertBlock(snippet) {
  const el = state.textarea;
  if (!el) return;
  syncTextareaSelectionFromLive();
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
  if (!state.textarea || !state.preview || isLiveMode()) return;
  const seq = ++state.previewSeq;
  const html = await renderMarkdown(state.textarea.value);
  if (seq !== state.previewSeq || !state.preview || isLiveMode()) return;
  state.preview.innerHTML = html;
}

function schedulePreview() {
  window.clearTimeout(state.previewTimer);
  if (isLiveMode()) return;
  state.previewTimer = window.setTimeout(renderPreview, 180);
}

/* ----------Split pane resize divider (split view only) ---------- */

const SPLIT_RATIO_KEY = "zqwy.notesEditor.splitRatio.v1";
const SPLIT_MIN_PCT = 20;
const SPLIT_MAX_PCT = 80;
const SPLIT_STACKED_QUERY = "(max-width: 820px)";

function isStackedSplitLayout() {
  return Boolean(state.panes && state.panes.getBoundingClientRect().width > 0 &&
    window.matchMedia(SPLIT_STACKED_QUERY).matches);
}

function clampSplitPct(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 50;
  return Math.max(SPLIT_MIN_PCT, Math.min(SPLIT_MAX_PCT, n));
}

function loadSplitRatio() {
  state.splitX = 50;
  state.splitY = 50;
  try {
    const raw = JSON.parse(localStorage.getItem(SPLIT_RATIO_KEY) || "null");
    if (raw && typeof raw === "object") {
      if (Number.isFinite(raw.x)) state.splitX = clampSplitPct(raw.x);
      if (Number.isFinite(raw.y)) state.splitY = clampSplitPct(raw.y);
    }
  } catch { /* private mode or invalid JSON */ }
}

function persistSplitRatio() {
  try {
    const x = Math.round(state.splitX * 10) / 10;
    const y = Math.round(state.splitY * 10) / 10;
    localStorage.setItem(SPLIT_RATIO_KEY, JSON.stringify({ x, y }));
  } catch { /* private mode */ }
}

function applySplitRatio(persist = false) {
  state.splitX = clampSplitPct(state.splitX);
  state.splitY = clampSplitPct(state.splitY);
  if (state.panes && !isLiveMode()) {
    const stacked = isStackedSplitLayout();
    if (stacked) {
      state.panes.style.gridTemplateColumns = "";
      state.panes.style.gridTemplateRows = `minmax(0, ${state.splitY}fr) 10px minmax(0, ${100 - state.splitY}fr)`;
    } else {
      state.panes.style.gridTemplateRows = "";
      state.panes.style.gridTemplateColumns = `minmax(0, ${state.splitX}fr) 10px minmax(0, ${100 - state.splitX}fr)`;
    }
    if (state.splitter) {
      state.splitter.setAttribute("aria-orientation", stacked ? "horizontal" : "vertical");
      state.splitter.setAttribute("aria-valuenow", String(Math.round(stacked ? state.splitY : state.splitX)));
    }
  }
  if (persist) persistSplitRatio();
}

function stopSplitDrag() {
  const stop = state.splitter && state.splitter._zeStopSplitDrag;
  if (typeof stop === "function") stop();
  state.panes?.classList.remove("is-split-dragging");
  document.body.classList.remove("ze-split-dragging", "ze-split-drag-y");
}

function handleSplitterKey(event) {
  if (!state.splitter || event.target !== state.splitter || state.viewMode !== "split") return false;
  const stacked = isStackedSplitLayout();
  const step = event.shiftKey ? 10 : 3;
  if (!stacked) {
    if (event.key === "ArrowLeft") state.splitX -= step;
    else if (event.key === "ArrowRight") state.splitX += step;
    else if (event.key === "Home") state.splitX = SPLIT_MIN_PCT;
    else if (event.key === "End") state.splitX = SPLIT_MAX_PCT;
    else return false;
  } else {
    if (event.key === "ArrowUp") state.splitY -= step;
    else if (event.key === "ArrowDown") state.splitY += step;
    else if (event.key === "Home") state.splitY = SPLIT_MIN_PCT;
    else if (event.key === "End") state.splitY = SPLIT_MAX_PCT;
    else return false;
  }
  event.preventDefault();
  applySplitRatio(true);
  return true;
}

function bindSplitter(el) {
  if (!el) return;
  let activePointer = null;
  let startClientX = 0;
  let startClientY = 0;
  let startX = 50;
  let startY = 50;
  const stopDrag = () => {
    if (activePointer === null) return;
    const id = activePointer;
    activePointer = null;
    try { if (el.hasPointerCapture(id)) el.releasePointerCapture(id); } catch { /* ignore */ }
    state.panes?.classList.remove("is-split-dragging");
    document.body.classList.remove("ze-split-dragging", "ze-split-drag-y");
    applySplitRatio(true);
  };
  el._zeStopSplitDrag = stopDrag;

  el.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || isLiveMode() || !state.panes) return;
    event.preventDefault();
    event.stopPropagation();
    stopDrag();
    activePointer = event.pointerId;
    startClientX = event.clientX;
    startClientY = event.clientY;
    startX = state.splitX;
    startY = state.splitY;
    try { el.setPointerCapture(event.pointerId); } catch { /* ignore */ }
    const axisY = isStackedSplitLayout();
    state.panes.classList.add("is-split-dragging");
    document.body.classList.add("ze-split-dragging");
    document.body.classList.toggle("ze-split-drag-y", axisY);
    try { el.focus({ preventScroll: true }); } catch { /* ignore */ }
  });
  el.addEventListener("pointermove", (event) => {
    if (activePointer === null || event.pointerId !== activePointer || !state.panes) return;
    const rect = state.panes.getBoundingClientRect();
    const bar = el.getBoundingClientRect();
    if (isStackedSplitLayout()) {
      const trackSpan = rect.height - bar.height;
      if (trackSpan > 0) state.splitY = clampSplitPct(startY + ((event.clientY - startClientY) / trackSpan) * 100);
    } else {
      const trackSpan = rect.width - bar.width;
      if (trackSpan > 0) state.splitX = clampSplitPct(startX + ((event.clientX - startClientX) / trackSpan) * 100);
    }
    applySplitRatio(false);
  });
  el.addEventListener("pointerup", (event) => {
    if (activePointer !== null && event.pointerId === activePointer) stopDrag();
  });
  el.addEventListener("pointercancel", stopDrag);
  el.addEventListener("lostpointercapture", stopDrag);
  el.addEventListener("dblclick", (event) => {
    event.preventDefault();
    if (isStackedSplitLayout()) state.splitY = 50;
    else state.splitX = 50;
    applySplitRatio(true);
  });
}

/* ----------Live preview (single-field rendered markdown) ---------- */

const VIEW_MODE_KEY = "zqwy.notesEditor.viewMode.v1";

function isLiveMode() {
  return Boolean(state.dialog && state.viewMode === "live" && state.live);
}

function isLiveFocused() {
  return Boolean(isLiveMode() && document.activeElement &&
    (document.activeElement === state.live || state.live.contains(document.activeElement)));
}

function loadViewMode() {
  try {
    const saved = localStorage.getItem(VIEW_MODE_KEY);
    if (saved === "live" || saved === "split") return saved;
  } catch { /* private mode */ }
  return state.viewMode === "live" ? "live" : "split";
}

function applyViewMode(mode, persist = false) {
  state.viewMode = mode === "live" ? "live" : "split";
  const live = state.viewMode === "live";
  if (persist) {
    try { localStorage.setItem(VIEW_MODE_KEY, state.viewMode); } catch { /* private mode */ }
  }
  if (state.panes) state.panes.dataset.viewMode = state.viewMode;
  state.dialog?.querySelector(".ze-dialog")?.setAttribute("data-view-mode", state.viewMode);
  if (state.paneSource) state.paneSource.hidden = live;
  if (state.panePreview) state.panePreview.hidden = live;
  if (state.paneLive) state.paneLive.hidden = !live;
  if (state.splitter) state.splitter.hidden = live;
  if (live) {
    stopSplitDrag();
    if (state.panes) {
      state.panes.style.gridTemplateColumns = "";
      state.panes.style.gridTemplateRows = "";
    }
  } else {
    applySplitRatio();
  }
  state.dialog?.querySelectorAll("[data-ze-mode]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.zeMode === state.viewMode));
  });
  if (state.livePlaceholder) state.livePlaceholder.hidden = true;
}

function setViewMode(mode) {
  if (!state.dialog || !state.textarea) return;
  cleanupViewModeTransition();
  const next = mode === "live" ? "live" : "split";
  if (next === state.viewMode) {
    if (next === "live") renderLive({ ...state.liveSel, focus: true });
    else state.textarea.focus();
    return;
  }
  if (state.viewMode === "live") flushLiveToTextarea();
  const before = snapshotViewModeTransition(next);
  const start = state.textarea.selectionStart;
  const end = state.textarea.selectionEnd;
  applyViewMode(next, true);
  if (next === "live") {
    state.previewSeq += 1;
    renderLive({ start, end, dir: "forward", focus: true });
  } else {
    state.textarea.focus();
    try { state.textarea.setSelectionRange(start, end); } catch { /* ignore */ }
    void renderPreview();
  }
  runViewModeTransition(next, before);
}

const VIEW_MODE_MS = 280;
const VIEW_MODE_EASE = "cubic-bezier(.22, 1, .36, 1)";
const VIEW_MODE_FADE_EASE = "cubic-bezier(.4, 0, .2, 1)";

function cleanupViewModeTransition() {
  window.clearTimeout(state.viewModeTimer);
  state.viewModeTimer = 0;
  for (const anim of state.viewModeAnims) {
    try { anim.cancel(); } catch { /* ignore */ }
  }
  for (const ghost of state.viewModeGhosts) ghost.remove();
  state.viewModeAnims = [];
  state.viewModeGhosts = [];
  if (state.panes) delete state.panes.dataset.viewTransition;
}

function syncCloneScroll(src, dst) {
  if (!src || !dst) return;
  if (src.scrollTop) dst.scrollTop = src.scrollTop;
  if (src.scrollLeft) dst.scrollLeft = src.scrollLeft;
  const sKids = src.children;
  const dKids = dst.children;
  for (let i = 0; i < sKids.length && i < dKids.length; i += 1) {
    syncCloneScroll(sKids[i], dKids[i]);
  }
}

let ghostCssTextCache = null;
function ghostCssText() {
  if (ghostCssTextCache !== null) return ghostCssTextCache;
  const chunks = [];
  const readRules = (rules) => {
    for (const rule of Array.from(rules || [])) {
      if (rule.type === 3 && rule.styleSheet) readRules(rule.styleSheet.cssRules); // @import
      else chunks.push(rule.cssText);
    }
  };
  for (const sheet of Array.from(document.styleSheets || [])) {
    try {
      if (sheet.cssRules && sheet.cssRules.length) readRules(sheet.cssRules);
    } catch { /* cross-origin sheet without CSSOM access */ }
  }
  ghostCssTextCache = chunks.join("\n");
  return ghostCssTextCache;
}

function preparePaneGhost(sourceEl) {
  if (!sourceEl) return null;
  const isSplitter = sourceEl.classList.contains("ze-splitter");
  // Distinct class names keep .ze-pane-source / .ze-pane-preview / .ze-pane-live /
  // .ze-splitter selectors pointing only at the real panes.
  if (isSplitter) {
    const splitterGhost = sourceEl.cloneNode(true);
    splitterGhost.className = "ze-splitter-ghost";
    splitterGhost.removeAttribute("hidden");
    splitterGhost.removeAttribute("tabindex");
    splitterGhost.setAttribute("aria-hidden", "true");
    splitterGhost.inert = true;
    return splitterGhost;
  }
  // Render pane snapshots inside a closed shadow root with an inline <style> copy
  // of the page rules: appearance matches exactly (including ::before bullets and
  // media queries), while inner .ze-textarea / .ze-preview / .ze-live / .ze-live-line
  // / [data-line] never collide with real editor or page selectors.
  const ghost = document.createElement("div");
  ghost.className = "ze-pane-ghost";
  ghost.setAttribute("aria-hidden", "true");
  ghost.setAttribute("inert", "");
  ghost.inert = true;

  const inner = sourceEl.cloneNode(true);
  inner.removeAttribute("hidden");
  inner.removeAttribute("tabindex");
  inner.removeAttribute("id");
  inner.style.width = "100%";
  inner.style.height = "100%";
  inner.style.flex = "1 1 auto";
  inner.querySelectorAll("[id]").forEach((node) => node.removeAttribute("id"));
  inner.querySelectorAll("[contenteditable]").forEach((node) => node.setAttribute("contenteditable", "false"));
  const sourceTextarea = sourceEl.querySelector?.(".ze-textarea");
  if (sourceTextarea) {
    const ghostTextarea = inner.querySelector(".ze-textarea");
    if (ghostTextarea) ghostTextarea.value = sourceTextarea.value;
  }

  const shadow = ghost.attachShadow({ mode: "closed" });
  const styleEl = document.createElement("style");
  styleEl.textContent = ghostCssText();
  shadow.appendChild(styleEl);
  shadow.appendChild(inner);
  syncCloneScroll(sourceEl, inner);
  return ghost;
}

function snapshotViewModeTransition(nextMode) {
  if (reducedMotion() || !state.panes || typeof state.panes.animate !== "function") return null;
  const rect = (el) => (el ? el.getBoundingClientRect() : null);
  if (nextMode === "live") {
    return {
      panes: rect(state.panes),
      source: rect(state.paneSource),
      preview: rect(state.panePreview),
      splitter: rect(state.splitter),
      sourceGhost: preparePaneGhost(state.paneSource),
      previewGhost: preparePaneGhost(state.panePreview),
      splitterGhost: preparePaneGhost(state.splitter),
    };
  }
  return {
    panes: rect(state.panes),
    live: rect(state.paneLive),
    liveGhostA: preparePaneGhost(state.paneLive),
    liveGhostB: preparePaneGhost(state.paneLive),
  };
}

function clipInsetFor(elRect, r) {
  const cx = (v) => Math.max(0, Math.min(elRect.width, v));
  const cy = (v) => Math.max(0, Math.min(elRect.height, v));
  const top = cy(r.top - elRect.top);
  const right = cx(elRect.right - r.right);
  const bottom = cy(elRect.bottom - r.bottom);
  const left = cx(r.left - elRect.left);
  return `inset(${top.toFixed(2)}px ${right.toFixed(2)}px ${bottom.toFixed(2)}px ${left.toFixed(2)}px)`;
}

function runViewModeTransition(nextMode, before) {
  if (!before || !before.panes || !state.panes) return;
  const panes = state.panes;
  const panesRect = panes.getBoundingClientRect();
  if (panesRect.width < 2 || panesRect.height < 2) return;

  const anims = [];
  const ghosts = [];
  const run = (el, keyframes, options) => {
    const anim = animateClip(el, keyframes, options);
    if (anim) anims.push(anim);
  };
  const mountGhost = (ghost, rect, zIndex) => {
    if (!ghost || !rect) return null;
    ghost.style.left = `${(rect.left - before.panes.left).toFixed(2)}px`;
    ghost.style.top = `${(rect.top - before.panes.top).toFixed(2)}px`;
    ghost.style.width = `${rect.width.toFixed(2)}px`;
    ghost.style.height = `${rect.height.toFixed(2)}px`;
    ghost.style.zIndex = String(zIndex);
    panes.appendChild(ghost);
    ghosts.push(ghost);
    return ghost;
  };

  if (nextMode === "live" && state.paneLive && before.source && before.preview) {
    const sourceG = mountGhost(before.sourceGhost, before.source, 2);
    const previewG = mountGhost(before.previewGhost, before.preview, 3);
    const splitterG = mountGhost(before.splitterGhost, before.splitter, 4);
    if (splitterG) {
      run(splitterG, [{ opacity: 1 }, { opacity: 0 }], { duration: Math.round(VIEW_MODE_MS * 0.45), easing: "ease-out", fill: "forwards" });
    }
    const liveRect = state.paneLive.getBoundingClientRect();
    run(state.paneLive, [
      { clipPath: clipInsetFor(liveRect, before.source) },
      { clipPath: clipInsetFor(liveRect, liveRect) },
    ], { duration: VIEW_MODE_MS, easing: VIEW_MODE_FADE_EASE });
    if (sourceG) {
      run(sourceG, [
        { opacity: 1, offset: 0 },
        { opacity: 0.85, offset: 0.35 },
        { opacity: 0, offset: 1 },
      ], { duration: VIEW_MODE_MS, easing: VIEW_MODE_FADE_EASE, fill: "forwards" });
    }
    if (previewG) {
      const dx = (before.source.left - before.preview.left).toFixed(2);
      const dy = (before.source.top - before.preview.top).toFixed(2);
      const moved = `translate(${dx}px, ${dy}px)`;
      run(previewG, [
        { transform: "translate(0px, 0px)", opacity: 1, offset: 0 },
        { transform: moved, opacity: 0.85, offset: 0.45 },
        { transform: moved, opacity: 0, offset: 1 },
      ], { duration: VIEW_MODE_MS, easing: VIEW_MODE_EASE, fill: "forwards" });
    }
  } else if (nextMode === "split" && state.paneSource && state.panePreview && before.live) {
    const srcRect = state.paneSource.getBoundingClientRect();
    const prevRect = state.panePreview.getBoundingClientRect();
    const stacked = isStackedSplitLayout();
    const gA = mountGhost(before.liveGhostA, before.live, 3);
    const gB = mountGhost(before.liveGhostB, before.live, 3);
    if (gA && gB) {
      const gARect = gA.getBoundingClientRect();
      const gBRect = gB.getBoundingClientRect();
      if (stacked) {
        run(gA, [
          { clipPath: clipInsetFor(gARect, { left: before.live.left, right: before.live.right, top: before.live.top, bottom: srcRect.bottom }) },
          { clipPath: clipInsetFor(gARect, { left: before.live.left, right: before.live.right, top: before.live.top, bottom: before.live.top }) },
        ], { duration: VIEW_MODE_MS, easing: VIEW_MODE_FADE_EASE, fill: "forwards" });
        run(gB, [
          { clipPath: clipInsetFor(gBRect, { left: before.live.left, right: before.live.right, top: prevRect.top, bottom: before.live.bottom }) },
          { clipPath: clipInsetFor(gBRect, { left: before.live.left, right: before.live.right, top: before.live.bottom, bottom: before.live.bottom }) },
        ], { duration: VIEW_MODE_MS, easing: VIEW_MODE_FADE_EASE, fill: "forwards" });
      } else {
        run(gA, [
          { clipPath: clipInsetFor(gARect, { left: before.live.left, right: srcRect.right, top: before.live.top, bottom: before.live.bottom }) },
          { clipPath: clipInsetFor(gARect, { left: before.live.left, right: before.live.left, top: before.live.top, bottom: before.live.bottom }) },
        ], { duration: VIEW_MODE_MS, easing: VIEW_MODE_FADE_EASE, fill: "forwards" });
        run(gB, [
          { clipPath: clipInsetFor(gBRect, { left: srcRect.right, right: before.live.right, top: before.live.top, bottom: before.live.bottom }) },
          { clipPath: clipInsetFor(gBRect, { left: before.live.right, right: before.live.right, top: before.live.top, bottom: before.live.bottom }) },
        ], { duration: VIEW_MODE_MS, easing: VIEW_MODE_FADE_EASE, fill: "forwards" });
      }
    }
    if (state.splitter) {
      run(state.splitter, [
        { opacity: 0, offset: 0 },
        { opacity: 0, offset: 0.3 },
        { opacity: 1, offset: 1 },
      ], { duration: VIEW_MODE_MS, easing: "ease-out" });
    }
  }

  if (!anims.length) {
    for (const ghost of ghosts) ghost.remove();
    return;
  }
  state.viewModeAnims = anims;
  state.viewModeGhosts = ghosts;
  panes.dataset.viewTransition = nextMode === "live" ? "split-to-live" : "live-to-split";
  window.clearTimeout(state.viewModeTimer);
  state.viewModeTimer = window.setTimeout(() => {
    if (state.viewModeAnims === anims) cleanupViewModeTransition();
  }, VIEW_MODE_MS + 300);
  Promise.all(anims.map((anim) => anim.finished.catch(() => {}))).then(() => {
    if (state.viewModeAnims === anims) cleanupViewModeTransition();
  });
}

function splitSourceLines(value) {
  const text = String(value || "").replace(/\r\n?/g, "\n");
  const lines = text.split("\n");
  const starts = new Array(lines.length);
  let pos = 0;
  for (let i = 0; i < lines.length; i += 1) { starts[i] = pos; pos += lines[i].length + 1; }
  return { text, lines, starts };
}

function lineIndexAtOffset(starts, offset) {
  if (!starts.length) return 0;
  let lo = 0, hi = starts.length - 1, ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (starts[mid] <= offset) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}

function safeUrlClient(url) {
  const value = String(url || "").trim();
  return /^(https?:\/\/|mailto:|\/|\.{1,2}\/|#)/i.test(value) ? esc(value) : "#";
}

const INLINE_TOKEN_RES = [
  ["code", /`([^`]+)`/y],
  ["bold", /\*\*([^*]+)\*\*/y],
  ["italic", /\*([^*]+)\*/y],
  ["link", /\[([^\]]+)\]\(([^)]+)\)/y],
];

/** Inline markdown -> HTML (same tags as inlineMarkdown) plus a plain-char -> raw-column map. */
function parseInline(text, baseOffset = 0, depth = 0) {
  let html = "";
  const rawPositions = [];
  let i = 0;
  while (i < text.length) {
    let match = null;
    let kind = "";
    if (depth < 4) {
      for (const [k, re] of INLINE_TOKEN_RES) {
        re.lastIndex = i;
        const m = re.exec(text);
        if (m) { match = m; kind = k; break; }
      }
    }
    if (!match) {
      html += esc(text[i]);
      rawPositions.push(baseOffset + i);
      i += 1;
      continue;
    }
    if (kind === "code") {
      const inner = match[1];
      html += `<code>${esc(inner)}</code>`;
      for (let k = 0; k < inner.length; k += 1) rawPositions.push(baseOffset + i + 1 + k);
    } else if (kind === "link") {
      const inner = parseInline(match[1], baseOffset + i + 1, depth + 1);
      html += `<a href="${safeUrlClient(match[2])}" target="_blank" rel="noopener noreferrer">${inner.html}</a>`;
      rawPositions.push(...inner.rawPositions);
    } else {
      const openLen = kind === "bold" ? 2 : 1;
      const inner = parseInline(match[1], baseOffset + i + openLen, depth + 1);
      const tag = kind === "bold" ? "strong" : "em";
      html += `<${tag}>${inner.html}</${tag}>`;
      rawPositions.push(...inner.rawPositions);
    }
    i += match[0].length;
  }
  return { html, rawPositions };
}

function lineInlineData(line, type) {
  if (type === "heading") {
    const m = /^(#{1,4})\s+(.*)$/.exec(line);
    const off = m ? m[0].length - m[2].length : 0;
    const inner = parseInline(m ? m[2] : line, off);
    return { html: inner.html, map: [...inner.rawPositions, line.length] };
  }
  if (type === "list") {
    const m = /^\s*[-*+]\s+/.exec(line);
    const off = m ? m[0].length : 0;
    const inner = parseInline(line.slice(off), off);
    return { html: inner.html, map: [...inner.rawPositions, line.length] };
  }
  const off = (/\S/.exec(line) || { index: 0 }).index;
  const inner = parseInline(line.trim(), off);
  return { html: inner.html, map: [...inner.rawPositions, line.length] };
}

const splitTableRow = (line) => String(line || "").trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
const isTableSeparator = (line) => /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(String(line || ""));
const isTableRow = (line) => { const t = String(line || "").trim(); return t.startsWith("|") && t.includes("|", 1); };

function frontmatterEndLine(text) {
  const m = FRONTMATTER_RE.exec(text);
  if (!m) return -1;
  const nl = (m[0].match(/\n/g) || []).length;
  return m[0].endsWith("\n") ? Math.max(0, nl - 1) : nl;
}

/** Classifies every source line (strictly 1 DOM line block per source line). */
function classifyLines(text, lines) {
  const count = lines.length;
  const types = new Array(count).fill("para");
  const groupStart = new Array(count);
  const groupEnd = new Array(count);
  const fmEnd = frontmatterEndLine(text);
  let i = 0;
  while (i < count && i <= fmEnd) {
    types[i] = "fm"; groupStart[i] = i; groupEnd[i] = i; i += 1;
  }
  while (i < count) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      let j = i + 1;
      while (j < count && !/^\s*```/.test(lines[j])) j += 1;
      const end = j < count ? j : count - 1;
      for (let k = i; k <= end; k += 1) {
        types[k] = k === i || k === end ? "fence" : "code";
        groupStart[k] = i; groupEnd[k] = end;
      }
      i = j + 1;
      continue;
    }
    if (isTableRow(line) && isTableSeparator(lines[i + 1] || "")) {
      let j = i + 2;
      while (j < count && isTableRow(lines[j])) j += 1;
      for (let k = i; k < j; k += 1) {
        types[k] = "table";
        groupStart[k] = i; groupEnd[k] = j - 1;
      }
      i = j;
      continue;
    }
    groupStart[i] = groupEnd[i] = i;
    if (/^(#{1,4})\s+/.test(line)) types[i] = "heading";
    else if (/^\s*[-*+]\s+/.test(line)) types[i] = "list";
    else if (!line.trim()) types[i] = "blank";
    else types[i] = "para";
    i += 1;
  }
  return { types, groupStart, groupEnd };
}

function tableAligns(lines, groupFirst) {
  return splitTableRow(lines[groupFirst + 1] || "").map((cell) => {
    const left = cell.startsWith(":");
    const right = cell.endsWith(":");
    if (left && right) return "center";
    if (right) return "right";
    if (left) return "left";
    return "";
  });
}

/** Renders one non-raw source line. Returns { html, cls, collapsed }. */
function renderLineInner(lines, info, L) {
  const line = lines[L] || "";
  const type = info.types[L];
  const s = info.groupStart[L];
  const e = info.groupEnd[L];
  if (type === "heading") {
    const m = /^(#{1,4})\s+/.exec(line);
    const hashes = m ? m[1].length : 4;
    return { html: lineInlineData(line, "heading").html, cls: `is-heading is-h${hashes}`, collapsed: false };
  }
  if (type === "list") {
    return { html: lineInlineData(line, "list").html, cls: "is-list", collapsed: false };
  }
  if (type === "fence") {
    return { html: "<br>", cls: "is-fence", collapsed: true };
  }
  if (type === "code") {
    const firstCode = L === s + 1 ? " is-code-first" : "";
    const lastCode = (e === s + 1 || L === e - 1) ? " is-code-last" : "";
    return { html: line ? esc(line) : "<br>", cls: `is-code${firstCode}${lastCode}`, collapsed: false };
  }
  if (type === "table") {
    const role = L === s ? "head" : (L === s + 1 ? "sep" : "body");
    if (role === "sep") return { html: "<br>", cls: "is-table-sep", collapsed: true, cols: 0 };
    const aligns = tableAligns(lines, s);
    const cells = splitTableRow(line);
    const count = Math.max(cells.length, aligns.length, 1);
    let html = "";
    for (let c = 0; c < count; c += 1) {
      const align = aligns[c] || "";
      html += `<span class="ze-live-cell"${align ? ` style="text-align:${align}"` : ""}>${lineInlineData(cells[c] || "", "para").html}</span>`;
    }
    return { html, cls: `is-table-row is-table-${role}`, collapsed: false, cols: count };
  }
  if (type === "blank") return { html: "<br>", cls: "is-blank", collapsed: false };
  return { html: lineInlineData(line, "para").html || "<br>", cls: "is-para", collapsed: false };
}

function renderRawLine(line) {
  return line ? esc(line) : "<br>";
}

function computeRawFlags(info, lines, starts, start, end) {
  const selStartLine = lineIndexAtOffset(starts, start);
  let selEndLine = lineIndexAtOffset(starts, end);
  if (end > start && selEndLine > selStartLine && starts[selEndLine] === end) selEndLine -= 1;
  const flags = new Array(lines.length).fill(false);
  for (let L = 0; L < lines.length; L += 1) {
    const type = info.types[L];
    if (type === "fm") { flags[L] = true; continue; }
    if (type === "fence" || type === "code" || type === "table") {
      flags[L] = info.groupEnd[L] >= selStartLine && info.groupStart[L] <= selEndLine;
    } else {
      flags[L] = L >= selStartLine && L <= selEndLine;
    }
  }
  return flags;
}

function renderLive(options = {}) {
  if (!state.live || !state.textarea) return;
  const value = state.textarea.value;
  const { lines, starts } = splitSourceLines(value);
  state.liveLines = lines;
  state.liveStarts = starts;

  const maxPos = value.length;
  const start = Math.max(0, Math.min(maxPos, options.start ?? state.liveSel?.start ?? 0));
  const end = Math.max(start, Math.min(maxPos, options.end ?? start));
  const dir = options.dir === "backward" ? "backward" : "forward";
  state.liveSel = { start, end, dir };

  const info = classifyLines(value, lines);
  if (state.livePlaceholder) {
    const fmEnd = frontmatterEndLine(value);
    const bodyText = fmEnd >= 0 ? lines.slice(fmEnd + 1).join("\n") : value;
    state.livePlaceholder.hidden = bodyText.trim().length > 0;
    if (!state.livePlaceholder.hidden) {
      const lastFm = fmEnd >= 0 ? state.live.children[fmEnd] : null;
      if (lastFm) {
        const r = lastFm.getBoundingClientRect();
        const pr = state.livePlaceholder.parentElement.getBoundingClientRect();
        state.livePlaceholder.style.top = `${r.bottom - pr.top + 4}px`;
      } else {
        state.livePlaceholder.style.top = "12px";
      }
    }
  }
  const rawFlags = computeRawFlags(info, lines, starts, start, end);

  const caretLine = lineIndexAtOffset(starts, start);
  for (let L = 0; L < lines.length; L += 1) {
    let el = state.live.children[L];
    if (!el || !el.classList?.contains("ze-live-line")) {
      el = document.createElement("div");
      el._zeInner = null;
      state.live.insertBefore(el, state.live.children[L] || null);
    }
    el.dataset.line = String(L);
    if (rawFlags[L]) {
      const inner = renderRawLine(lines[L]);
      const cls = `ze-live-line is-raw${info.types[L] === "fm" ? " is-fm" : ""}${L === caretLine ? " is-caret-line" : ""}`;
      if (el.className !== cls) el.className = cls;
      if (el.style.gridTemplateColumns) el.style.gridTemplateColumns = "";
      if (el.dataset.rendered !== "raw" || (el.textContent || "") !== lines[L]) el.innerHTML = inner;
      el._zeInner = inner;
      el.dataset.rendered = "raw";
      el.dataset.zeType = info.types[L];
    } else {
      const r = renderLineInner(lines, info, L);
      const cls = `ze-live-line is-rendered ${r.cls}${r.collapsed ? " is-collapsed" : ""}`;
      if (el.className !== cls) el.className = cls;
      if (r.cols) el.style.gridTemplateColumns = `repeat(${r.cols}, minmax(0, 1fr))`;
      else if (el.style.gridTemplateColumns) el.style.gridTemplateColumns = "";
      if (el._zeInner !== r.html || el.dataset.rendered !== "html") {
        el.innerHTML = r.html;
        el._zeInner = r.html;
      }
      el.dataset.rendered = "html";
      el.dataset.zeType = info.types[L];
    }
  }
  while (state.live.children.length > lines.length) state.live.lastElementChild.remove();

  if (options.focus) state.live.focus({ preventScroll: true });
  if (options.restoreSelection !== false && (options.focus || isLiveFocused())) {
    setLiveDomSelection(start, end, dir, lines, starts);
  }
}

/* --- DOM selection <-> markdown source offsets --- */

function textLengthOf(n) {
  if (!n || n.nodeName === "BR") return 0;
  if (n.nodeType === Node.TEXT_NODE) return n.nodeValue.length;
  let sum = 0;
  for (const ch of n.childNodes) sum += textLengthOf(ch);
  return sum;
}

function textOffsetInRoot(root, targetNode, targetOffset) {
  if (!root || !targetNode || (root !== targetNode && !root.contains(targetNode))) return 0;
  let found = false;
  let total = 0;
  const visit = (n) => {
    if (found) return;
    if (n === targetNode) {
      if (n.nodeType === Node.TEXT_NODE) total += Math.max(0, Math.min(targetOffset, n.nodeValue.length));
      else for (let i = 0; i < targetOffset && i < n.childNodes.length; i += 1) total += textLengthOf(n.childNodes[i]);
      found = true;
      return;
    }
    if (n.nodeType === Node.TEXT_NODE) { total += n.nodeValue.length; return; }
    if (n.nodeName === "BR") return;
    for (const ch of n.childNodes) visit(ch);
  };
  visit(root);
  return found ? total : 0;
}

function lineElAt(node) {
  if (!state.live || !node) return null;
  const el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
  const lineEl = el?.closest?.(".ze-live-line");
  if (lineEl && lineEl.parentElement === state.live) return lineEl;
  return null;
}

function rawColumnToRenderedDom(lineEl, map, col) {
  let plain = 0;
  while (plain < map.length - 1 && map[plain] < col) plain += 1;
  const walker = document.createTreeWalker(lineEl, NodeFilter.SHOW_TEXT);
  let node;
  let acc = 0;
  while ((node = walker.nextNode())) {
    const len = node.nodeValue.length;
    if (plain <= acc + len) return { node, offset: plain - acc };
    acc += len;
  }
  return { node: lineEl, offset: 0 };
}

function sourcePointToDom(pos, lines, starts) {
  const L = Math.max(0, Math.min(lines.length - 1, lineIndexAtOffset(starts, pos)));
  const lineEl = state.live?.children[L];
  if (!lineEl) return { node: state.live, offset: 0 };
  const col = Math.max(0, Math.min(pos - starts[L], lines[L].length));
  if (lineEl.classList.contains("is-raw")) {
    const walker = document.createTreeWalker(lineEl, NodeFilter.SHOW_TEXT);
    let node;
    let acc = 0;
    while ((node = walker.nextNode())) {
      const len = node.nodeValue.length;
      if (col <= acc + len) return { node, offset: col - acc };
      acc += len;
    }
    return { node: lineEl, offset: 0 };
  }
  const type = lineEl.dataset.zeType || "para";
  const map = lineInlineData(lines[L], type === "heading" ? "heading" : type === "list" ? "list" : "para").map;
  return rawColumnToRenderedDom(lineEl, map, col);
}

function domPointToSource(node, offset, lines, starts) {
  if (!state.live || !node) return 0;
  if (node === state.live) {
    const kids = state.live.children;
    if (!kids.length || offset <= 0) return 0;
    if (offset >= kids.length) {
      const last = lines.length - 1;
      return starts[last] + (lines[last]?.length || 0);
    }
    return starts[Math.min(lines.length - 1, offset)] || 0;
  }
  const lineEl = lineElAt(node);
  if (!lineEl) return state.liveSel?.start || 0;
  const L = Math.max(0, Math.min(lines.length - 1, Number(lineEl.dataset.line) || 0));
  if (lineEl.classList.contains("is-raw")) {
    const col = Math.min(lines[L].length, textOffsetInRoot(lineEl, node, offset));
    return starts[L] + col;
  }
  const type = lineEl.dataset.zeType || "para";
  if (type === "code") {
    const plain = textOffsetInRoot(lineEl, node, offset);
    return starts[L] + Math.min(lines[L].length, plain);
  }
  const plain = textOffsetInRoot(lineEl, node, offset);
  const map = lineInlineData(lines[L], type === "heading" ? "heading" : type === "list" ? "list" : "para").map;
  const col = map[Math.min(plain, map.length - 1)] ?? 0;
  return starts[L] + Math.min(col, lines[L].length);
}

function domSelectionToSource(lines, starts) {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || !state.live || !sel.anchorNode || !sel.focusNode ||
      (!state.live.contains(sel.anchorNode) && sel.anchorNode !== state.live)) {
    return { ...state.liveSel };
  }
  const a = domPointToSource(sel.anchorNode, sel.anchorOffset, lines, starts);
  const b = (state.live.contains(sel.focusNode) || sel.focusNode === state.live)
    ? domPointToSource(sel.focusNode, sel.focusOffset, lines, starts)
    : a;
  return { start: Math.min(a, b), end: Math.max(a, b), dir: a <= b ? "forward" : "backward" };
}

function setLiveDomSelection(start, end, dir, lines, starts) {
  const sel = window.getSelection();
  if (!sel) return;
  const aPos = dir === "backward" ? end : start;
  const bPos = dir === "backward" ? start : end;
  const a = sourcePointToDom(aPos, lines, starts);
  const b = sourcePointToDom(bPos, lines, starts);
  if (sel.rangeCount && sel.anchorNode === a.node && sel.anchorOffset === a.offset &&
      sel.focusNode === b.node && sel.focusOffset === b.offset) return;
  try { sel.setBaseAndExtent(a.node, a.offset, b.node, b.offset); } catch { /* ignore */ }
}

/* --- Live DOM -> canonical markdown text --- */

function cleanRawText(value) {
  return String(value || "").replace(/\u00a0/g, " ").replace(/[\u200b\uFEFF]/g, "");
}

function rawTextOfNode(el) {
  if (el.nodeType !== Node.ELEMENT_NODE) return cleanRawText(el.nodeValue || "");
  if (!el.querySelector("br, div, p, li, pre")) return cleanRawText(el.textContent || "");
  return cleanRawText(el.innerText ?? el.textContent ?? "").replace(/\r\n?/g, "\n").replace(/\n$/, "");
}

/** Reads current DOM into canonical markdown + matching selection offsets. */
function readLiveSnapshot() {
  if (!state.live || !state.textarea) return { text: state.textarea ? state.textarea.value : "", sel: { ...state.liveSel } };
  const children = Array.from(state.live.childNodes).filter((n) =>
    n.nodeType === Node.ELEMENT_NODE || (n.nodeType === Node.TEXT_NODE && n.nodeValue));
  if (!children.length) {
    const raw = cleanRawText(state.live.textContent || "");
    return { text: raw, sel: { start: 0, end: 0, dir: "forward" } };
  }
  const sel = window.getSelection();
  const hasDomSel = Boolean(sel && sel.rangeCount && sel.anchorNode && sel.focusNode &&
    (sel.anchorNode === state.live || state.live.contains(sel.anchorNode)));
  const pieces = children.map((el) => {
    if (el.nodeType === Node.ELEMENT_NODE && el.classList.contains("is-rendered") &&
        el.dataset.rendered === "html" && el.innerHTML === el._zeInner &&
        el.dataset.line !== undefined && state.liveLines[Number(el.dataset.line)] !== undefined) {
      return state.liveLines[Number(el.dataset.line)];
    }
    return rawTextOfNode(el);
  });
  const offsetsIn = (node, offset) => {
    if (node === state.live) {
      let acc = 0;
      for (let i = 0; i < Math.min(offset, pieces.length - 1); i += 1) acc += pieces[i].length + 1;
      return offset >= pieces.length ? acc + pieces[pieces.length - 1].length : acc;
    }
    for (let i = 0; i < children.length; i += 1) {
      const c = children[i];
      if (c === node || c.contains?.(node)) {
        let before = 0;
        for (let j = 0; j < i; j += 1) before += pieces[j].length + 1;
        return before + Math.min(pieces[i].length, textOffsetInRoot(c, node, offset));
      }
    }
    return null;
  };
  const fallbackPos = domSelectionToSource(state.liveLines, state.liveStarts).start;
  const a = hasDomSel ? (offsetsIn(sel.anchorNode, sel.anchorOffset) ?? fallbackPos) : state.liveSel.start;
  const b = hasDomSel ? (offsetsIn(sel.focusNode, sel.focusOffset) ?? a) : state.liveSel.end;
  return {
    text: pieces.join("\n"),
    sel: { start: Math.min(a, b), end: Math.max(a, b), dir: a <= b ? "forward" : "backward" },
  };
}

function currentLiveSelection() {
  if (!state.live || !state.textarea) return { ...state.liveSel };
  const sel = window.getSelection();
  if (sel?.rangeCount && sel.anchorNode && (sel.anchorNode === state.live || state.live.contains(sel.anchorNode))) {
    return domSelectionToSource(state.liveLines, state.liveStarts);
  }
  return { ...state.liveSel };
}

function syncTextareaSelectionFromLive() {
  if (!isLiveMode() || state.liveComposing) return;
  const sel = currentLiveSelection();
  state.liveSel = sel;
  try { state.textarea.setSelectionRange(sel.start, sel.end); } catch { /* ignore */ }
}

function flushLiveToTextarea() {
  if (!state.live || !state.textarea) return;
  const snap = readLiveSnapshot();
  const { lines, starts } = splitSourceLines(snap.text);
  state.liveLines = lines;
  state.liveStarts = starts;
  state.textarea.value = snap.text;
  state.liveSel = snap.sel;
  try { state.textarea.setSelectionRange(snap.sel.start, snap.sel.end); } catch { /* ignore */ }
}

function commitLiveChange(next, start, end, dir = "forward", focus = true) {
  if (!state.textarea || !state.live) return;
  state.textarea.value = next;
  try { state.textarea.setSelectionRange(start, end); } catch { /* ignore */ }
  renderLive({ start, end, dir, focus });
  syncMetaInputsFromFrontmatter();
  pushHistory();
}

function liveInsertText(text) {
  if (!isLiveMode() || !text) return;
  const sel = currentLiveSelection();
  const start = Math.min(sel.start, sel.end);
  const end = Math.max(sel.start, sel.end);
  const value = state.textarea.value;
  commitLiveChange(value.slice(0, start) + text + value.slice(end), start + text.length, start + text.length, "forward", true);
}

function liveDelete(forward, byWord = false, toLineEdge = false) {
  if (!isLiveMode()) return;
  const sel = currentLiveSelection();
  const value = state.textarea.value;
  let s = Math.min(sel.start, sel.end);
  let e = Math.max(sel.start, sel.end);
  if (s === e) {
    if (forward) {
      if (toLineEdge) {
        const nl = value.indexOf("\n", s);
        e = nl === -1 ? value.length : nl;
      } else {
        e = Math.min(value.length, s + 1);
        if (byWord) {
          while (e < value.length && /[ \t]/.test(value[e])) e += 1;
          while (e < value.length && !/\s/.test(value[e])) e += 1;
        }
      }
    } else {
      if (toLineEdge) {
        const nl = value.lastIndexOf("\n", Math.max(0, s - 1));
        s = nl + 1;
      } else {
        s = Math.max(0, s - 1);
        if (byWord) {
          let p = s;
          while (p > 0 && /[ \t]/.test(value[p])) p -= 1;
          while (p > 0 && !/\s/.test(value[p - 1])) p -= 1;
          s = Math.max(0, p);
        }
      }
    }
  }
  commitLiveChange(value.slice(0, s) + value.slice(e), s, s, "forward", true);
}

function isInsideCode(lines, targetLine) {
  let inCode = false;
  for (let i = 0; i < targetLine && i < lines.length; i += 1) {
    if (/^\s*```/.test(lines[i])) inCode = !inCode;
  }
  return inCode;
}

function liveEnter(shiftKey = false) {
  if (!isLiveMode()) return;
  const sel = currentLiveSelection();
  const start = Math.min(sel.start, sel.end);
  const end = Math.max(sel.start, sel.end);
  const value = state.textarea.value;
  const { lines, starts } = splitSourceLines(value);
  const L = lineIndexAtOffset(starts, start);
  const fmEnd = frontmatterEndLine(value);
  if (!shiftKey && start === end && L > fmEnd && !isInsideCode(lines, L)) {
    const m = /^(\s*)([-*+])(?:\s+\[([ xX])\])?(\s+)(.*)$/.exec(lines[L]);
    const lineStart = starts[L];
    const col = start - lineStart;
    if (m) {
      const prefixLen = m[0].length - m[5].length;
      if (m[5] === "" && col >= prefixLen - 1) {
        const next = value.slice(0, lineStart) + value.slice(lineStart + prefixLen);
        const caret = lineStart;
        commitLiveChange(next, caret, caret, "forward", true);
        return;
      }
      if (col >= prefixLen) {
        const prefix = `${m[1]}${m[2]}${m[3] !== undefined ? " [ ]" : ""} `;
        const next = value.slice(0, start) + "\n" + prefix + value.slice(end);
        const caret = start + 1 + prefix.length;
        commitLiveChange(next, caret, caret, "forward", true);
        return;
      }
    }
  }
  const next = value.slice(0, start) + "\n" + value.slice(end);
  commitLiveChange(next, start + 1, start + 1, "forward", true);
}

function liveIndent(outdent) {
  if (!isLiveMode()) return;
  const sel = currentLiveSelection();
  const start = Math.min(sel.start, sel.end);
  const end = Math.max(sel.start, sel.end);
  const value = state.textarea.value;
  const { lines, starts } = splitSourceLines(value);
  const ls = lineIndexAtOffset(starts, start);
  let le = lineIndexAtOffset(starts, end);
  if (end > start && end === starts[le] && le > ls) le -= 1;

  const deltas = {};
  const newLines = lines.slice();
  for (let k = ls; k <= le; k += 1) {
    if (outdent) {
      const removed = (/^ {1,2}/.exec(lines[k]) || [""])[0].length;
      newLines[k] = lines[k].slice(removed);
      deltas[k] = -removed;
    } else {
      newLines[k] = "  " + lines[k];
      deltas[k] = 2;
    }
  }
  const next = newLines.join("\n");
  const newStarts = splitSourceLines(next).starts;
  const adjust = (pos) => {
    const k = lineIndexAtOffset(starts, pos);
    const col = pos - starts[k];
    const nextCol = k >= ls && k <= le ? Math.max(0, Math.min(newLines[k].length, col + deltas[k])) : col;
    return newStarts[k] + nextCol;
  };
  commitLiveChange(next, adjust(start), adjust(end), sel.dir || "forward", true);
}

function syncLiveSelectionFromDom() {
  if (!isLiveMode() || state.livePointerDown || state.liveComposing) return;
  const sel = window.getSelection();
  if (!sel?.rangeCount || !sel.anchorNode) return;
  if (sel.anchorNode !== state.live && !state.live.contains(sel.anchorNode)) return;
  const next = domSelectionToSource(state.liveLines, state.liveStarts);
  try { state.textarea.setSelectionRange(next.start, next.end); } catch { /* ignore */ }
  if (next.start === state.liveSel.start && next.end === state.liveSel.end) {
    state.liveSel = next;
    return;
  }
  renderLive({ start: next.start, end: next.end, dir: next.dir, focus: false });
}

function scheduleLiveSelectionSync() {
  if (!isLiveMode() || state.liveComposing || state.liveSelTimer) return;
  state.liveSelTimer = window.setTimeout(() => {
    state.liveSelTimer = 0;
    syncLiveSelectionFromDom();
  }, 0);
}

function onLiveInput(event) {
  if (!isLiveMode() || !state.textarea) return;
  const snap = readLiveSnapshot();
  const { lines } = splitSourceLines(snap.text);
  const prevCount = state.liveLines.length;
  const prevValue = state.textarea.value;
  state.textarea.value = snap.text;
  state.liveSel = snap.sel;
  try { state.textarea.setSelectionRange(snap.sel.start, snap.sel.end); } catch { /* ignore */ }
  if (state.liveComposing || event?.isComposing) return;
  renderLive({ start: snap.sel.start, end: snap.sel.end, dir: snap.sel.dir, focus: false });
  syncMetaInputsFromFrontmatter();
  if (snap.text !== prevValue || lines.length !== prevCount) pushHistory();
}

function bindLiveSurface(el) {
  if (!el) return;
  el.addEventListener("pointerdown", () => { state.livePointerDown = true; });
  el.addEventListener("beforeinput", (event) => {
    if (!isLiveMode() || state.liveComposing || event.isComposing) return;
    const type = event.inputType || "";
    if (type === "insertCompositionText" || type === "deleteCompositionText" || type === "compositionStart") return;
    if (type === "insertText" && typeof event.data === "string") {
      event.preventDefault();
      liveInsertText(event.data);
    } else if (type === "insertParagraph" || type === "insertLineBreak") {
      event.preventDefault();
      liveEnter(type === "insertLineBreak");
    } else if (type === "deleteContentBackward" || type === "deleteContentForward" ||
               type === "deleteWordBackward" || type === "deleteWordForward" ||
               type === "deleteSoftLineBackward" || type === "deleteHardLineBackward" ||
               type === "deleteSoftLineForward" || type === "deleteHardLineForward") {
      event.preventDefault();
      const forward = type.endsWith("Forward");
      const byWord = type.includes("Word");
      const toEdge = type.includes("Line");
      liveDelete(forward, byWord, toEdge);
    } else if (type === "formatBold" || type === "formatItalic") {
      event.preventDefault();
      if (type === "formatBold") ACTIONS.bold(); else ACTIONS.italic();
    } else if (type === "insertFromDrop" || type === "insertFromYank" || type === "insertTranspose") {
      // Keep native DOM from drifting from canonical markdown on exotic edits.
      window.setTimeout(() => {
        if (!isLiveMode()) return;
        const snap = readLiveSnapshot();
        renderLive({ ...snap.sel, focus: true });
      }, 0);
    }
  });
  el.addEventListener("input", onLiveInput);
  el.addEventListener("compositionstart", () => { state.liveComposing = true; });
  el.addEventListener("compositionend", () => {
    state.liveComposing = false;
    onLiveInput({ isComposing: false });
  });
  el.addEventListener("copy", (event) => {
    if (!isLiveMode() || !event.clipboardData) return;
    const sel = currentLiveSelection();
    if (sel.start === sel.end) return;
    event.preventDefault();
    event.clipboardData.setData("text/plain", state.textarea.value.slice(sel.start, sel.end));
  });
  el.addEventListener("cut", (event) => {
    if (!isLiveMode() || !event.clipboardData) return;
    const sel = currentLiveSelection();
    if (sel.start === sel.end) return;
    event.preventDefault();
    event.clipboardData.setData("text/plain", state.textarea.value.slice(sel.start, sel.end));
    commitLiveChange(state.textarea.value.slice(0, sel.start) + state.textarea.value.slice(sel.end), sel.start, sel.start);
  });
  el.addEventListener("paste", (event) => {
    if (!isLiveMode()) return;
    event.preventDefault();
    const raw = event.clipboardData?.getData("text/plain") || event.clipboardData?.getData("text") || "";
    liveInsertText(raw.replace(/\r\n?/g, "\n"));
  });
  el.addEventListener("drop", (event) => {
    if (!isLiveMode()) return;
    const text = event.dataTransfer?.getData("text/plain");
    if (text == null) return;
    event.preventDefault();
    const range = document.caretRangeFromPoint?.(event.clientX, event.clientY);
    const value = state.textarea.value;
    const pos = range ? domPointToSource(range.startContainer, range.startOffset, state.liveLines, state.liveStarts) : value.length;
    commitLiveChange(value.slice(0, pos) + text + value.slice(pos), pos + text.length, pos + text.length);
  });
  el.addEventListener("click", (event) => {
    const link = event.target instanceof Element ? event.target.closest("a") : null;
    if (link) event.preventDefault();
  });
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
  if (isLiveMode()) flushLiveToTextarea();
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
      void closeEditor(true).then(() => window.location.reload());
    }, 350);
  } catch (error) {
    state.saving = false;
    if (state.saveButton) state.saveButton.disabled = false;
    setStatus(`${tr("saveError")}: ${error?.message || error}`, true);
  }
}

async function createNote() {
  if (!state.dialog || state.saving) return;
  if (isLiveMode()) flushLiveToTextarea();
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
      void closeEditor(true).then(() => window.location.reload());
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
      if (action === "create") void openCreateDialog(noteButton);
      else if (action === "edit") void openEditor(slug, noteButton);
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
        if (isLiveMode()) flushLiveToTextarea();
        void copyText(state.textarea.value)
          .then(() => flash(tr("copied")))
          .catch((error) => flash(`${tr("copyError")}: ${error?.message || error}`, true));
      } else if (action === "download") {
        if (isLiveMode()) flushLiveToTextarea();
        downloadText(state.textarea.value, fileName(state.relative, state.slug));
      } else if (action === "delete") {
        const slug = state.slug;
        closeEditor(true);
        void deleteNote(slug);
      } else ACTIONS[action]?.();
      return;
    }
    const modeButton = target.closest("[data-ze-mode]");
    if (modeButton && state.dialog) {
      event.preventDefault();
      event.stopPropagation();
      setViewMode(modeButton.dataset.zeMode);
    }
  }, true);

  // Capture phase: menu.js registers its own document keydown handler earlier
  // and would otherwise steal Ctrl+F (and plain typing) from the editor.
  document.addEventListener("keydown", (event) => {
    if (!state.dialog) return;
    const target = event.target;
    if (!(target instanceof Node) || !state.dialog.contains(target)) return;
    event.stopPropagation();
    if (handleSplitterKey(event)) return;
    const mod = event.ctrlKey || event.metaKey;
    const key = String(event.key || "").toLowerCase();
    if (event.key === "Escape") {
      event.preventDefault();
      const innerDialog = state.dialog.querySelector(".ze-dialog");
      if (state.fullscreen || state.dialog.classList.contains("is-fullscreen") || innerDialog?.classList.contains("is-fullscreen")) {
        toggleFullscreen();
      } else {
        closeEditor();
      }
      return;
    }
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
      return;
    }
    if (event.key === "Tab" && isLiveFocused()) {
      event.preventDefault();
      const sel = currentLiveSelection();
      const { starts } = splitSourceLines(state.textarea.value);
      const multiLine = lineIndexAtOffset(starts, sel.start) !== lineIndexAtOffset(starts, sel.end);
      if (event.shiftKey || multiLine) liveIndent(Boolean(event.shiftKey));
      else liveInsertText("  ");
    }
  }, true);

  document.addEventListener("selectionchange", () => {
    if (!isLiveMode()) return;
    if (state.livePointerDown) return;
    scheduleLiveSelectionSync();
  });
  const endLivePointer = () => {
    if (!state.livePointerDown) return;
    state.livePointerDown = false;
    window.setTimeout(() => {
      if (isLiveMode()) syncLiveSelectionFromDom();
    }, 0);
  };
  window.addEventListener("pointerup", endLivePointer);
  window.addEventListener("pointercancel", endLivePointer);
  window.addEventListener("blur", () => {
    state.livePointerDown = false;
    stopSplitDrag();
  });
  window.matchMedia(SPLIT_STACKED_QUERY).addEventListener("change", () => {
    if (!state.panes || isLiveMode()) return;
    applySplitRatio();
  });

  // The "✎" button in full-screen reading mode comes from note-fullscreen.js.
  document.addEventListener("zqwy:note-edit", (event) => {
    void openEditor(event.detail?.slug || "", event.detail?.origin || null);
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

/* Kanban board for wiki/kanban. 
 * Cards are notes from src/notes (via data/wiki-notes.json) with a `status` in frontmatter.
 * In dev-server mode status changes are persisted to note frontmatter via /__dev/api/note.
 * In static mode the board is read-only (shows statuses from generated metadata). */
const NOTES_URL = new URL("../../../data/wiki-notes.json", import.meta.url).href;
const PING_URL = new URL("/__dev/api/ping", window.location.origin).href;
const NOTE_API = new URL("/__dev/api/note", window.location.origin).href;
const LANGUAGES = ["en", "et", "de", "myv", "ru"];
const COLORS = ["#6b7280", "#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#ec4899", "#14b8a6"];

const TEXT = {
  en: {
    addColumn: "Add column", reset: "Reset board", addCard: "+ Add card",
    editCard: "Note card", newCard: "Add note to board", title: "Title", desc: "Description",
    color: "Color", delete: "Remove status", close: "Close", save: "Save",
    titlePh: "Card title", descPh: "Details (optional)",
    untitled: "Untitled", untitledColumn: "Untitled column",
    confirmDeleteColumn: "Hide this column? Notes are not deleted.",
    confirmReset: "Reset board columns to default statuses?",
    colTodo: "To do", colDoing: "In progress", colDone: "Done",
    empty: "No notes", cards: "notes", loading: "Loading notes…",
    readonly: "Read-only mode: run the dev server to move notes between statuses.",
    noNotes: "No notes found. Create notes in src/notes/.", note: "Note", status: "Status",
    pickNote: "— pick a note —", noFreeNotes: "No free notes (all notes already have a status).",
    saveError: "Could not save note status.", saved: "Saved.", openNote: "Open note",
    viewNote: "Open note", editNote: "Edit note", loadingNote: "Loading note…",
    hideNote: "Hide from board", hiddenNote: "Note hidden from board.", showHidden: "Show hidden",
    hiddenTitle: "Hidden notes", showAllHidden: "Show all", noHidden: "No hidden notes.", unhide: "Show",
    unassigned: "No status", newColumnName: "Column name (status key)", newColumnPrompt: "New column status name",
  },
  ru: {
    addColumn: "Добавить колонку", reset: "Сбросить доску", addCard: "+ Добавить заметку",
    editCard: "Карточка заметки", newCard: "Добавить заметку на доску", title: "Название", desc: "Описание",
    color: "Цвет", delete: "Убрать статус", close: "Закрыть", save: "Сохранить",
    titlePh: "Название карточки", descPh: "Подробности (необязательно)",
    untitled: "Без названия", untitledColumn: "Без названия",
    confirmDeleteColumn: "Скрыть эту колонку? Заметки не удаляются.",
    confirmReset: "Сбросить колонки доски к статусам по умолчанию?",
    colTodo: "Нужно сделать", colDoing: "В работе", colDone: "Готово",
    empty: "Нет заметок", cards: "заметок", loading: "Загрузка заметок…",
    readonly: "Режим только чтения: запустите dev-сервер, чтобы менять статусы заметок.",
    noNotes: "Заметки не найдены. Создайте заметки в src/notes/.", note: "Заметка", status: "Статус",
    pickNote: "— выберите заметку —", noFreeNotes: "Нет свободных заметок (у всех уже есть статус).",
    saveError: "Не удалось сохранить статус заметки.", saved: "Сохранено.", openNote: "Открыть заметку",
    viewNote: "Открыть заметку", editNote: "Редактировать заметку", loadingNote: "Загрузка заметки…",
    hideNote: "Скрыть с доски", hiddenNote: "Заметка скрыта с доски.", showHidden: "Показать скрытые",
    hiddenTitle: "Скрытые заметки", showAllHidden: "Показать все", noHidden: "Скрытых заметок нет.", unhide: "Показать",
    unassigned: "Без статуса", newColumnName: "Название колонки (ключ статуса)", newColumnPrompt: "Название статуса новой колонки",
  },
  et: {
    addColumn: "Lisa veerg", reset: "Lähtesta laud", addCard: "+ Lisa märge",
    editCard: "Märkme kaart", newCard: "Lisa märge lauale", title: "Pealkiri", desc: "Kirjeldus",
    color: "Värv", delete: "Eemalda olek", close: "Sulge", save: "Salvesta",
    titlePh: "Kaardi pealkiri", descPh: "Üksikasjad (valikuline)",
    untitled: "Pealkirjata", untitledColumn: "Nimetu veerg",
    confirmDeleteColumn: "Peida see veerg? Märkmeid ei kustutata.",
    confirmReset: "Lähtesta veerud vaikestaatustele?",
    colTodo: "Tegemiseks", colDoing: "Töös", colDone: "Valmis",
    empty: "Märkmeid pole", cards: "märkmeid", loading: "Märkmete laadimine…",
    readonly: "Ainult lugemisrežiim: käivita dev-server, et muuta märkmete staatust.",
    noNotes: "Märkmeid ei leitud.", note: "Märge", status: "Olek",
    pickNote: "— vali märge —", noFreeNotes: "Vabu märkmeid pole.",
    saveError: "Märkme oleku salvestamine ebaõnnestus.", saved: "Salvestatud.", openNote: "Ava märge",
    viewNote: "Ava märge", editNote: "Muuda märget", loadingNote: "Märkme laadimine…",
    hideNote: "Peida laualt", hiddenNote: "Märge on laualt peidetud.", showHidden: "Näita peidetud",
    hiddenTitle: "Peidetud märkmed", showAllHidden: "Näita kõiki", noHidden: "Peidetud märkmeid pole.", unhide: "Näita",
    unassigned: "Olekuta", newColumnName: "Veeru nimi (oleku võti)", newColumnPrompt: "Uue veeru oleku nimi",
  },
  de: {
    addColumn: "Spalte hinzufügen", reset: "Board zurücksetzen", addCard: "+ Notiz hinzufügen",
    editCard: "Notizkarte", newCard: "Notiz zum Board hinzufügen", title: "Titel", desc: "Beschreibung",
    color: "Farbe", delete: "Status entfernen", close: "Schließen", save: "Speichern",
    titlePh: "Kartentitel", descPh: "Details (optional)",
    untitled: "Ohne Titel", untitledColumn: "Unbenannte Spalte",
    confirmDeleteColumn: "Diese Spalte ausblenden? Notizen werden nicht gelöscht.",
    confirmReset: "Spalten auf Standardstatus zurücksetzen?",
    colTodo: "Zu erledigen", colDoing: "In Arbeit", colDone: "Fertig",
    empty: "Keine Notizen", cards: "Notizen", loading: "Notizen werden geladen…",
    readonly: "Nur-Lesen-Modus: Starte den Dev-Server, um Notizstatus zu ändern.",
    noNotes: "Keine Notizen gefunden.", note: "Notiz", status: "Status",
    pickNote: "— Notiz wählen —", noFreeNotes: "Keine freien Notizen.",
    saveError: "Status konnte nicht gespeichert werden.", saved: "Gespeichert.", openNote: "Notiz öffnen",
    viewNote: "Notiz öffnen", editNote: "Notiz bearbeiten", loadingNote: "Notiz wird geladen…",
    hideNote: "Vom Board ausblenden", hiddenNote: "Notiz vom Board ausgeblendet.", showHidden: "Verborgene anzeigen",
    hiddenTitle: "Verborgene Notizen", showAllHidden: "Alle anzeigen", noHidden: "Keine verborgenen Notizen.", unhide: "Anzeigen",
    unassigned: "Ohne Status", newColumnName: "Spaltenname (Status-Schlüssel)", newColumnPrompt: "Name des neuen Status",
  },
  myv: {
    addColumn: "Поладомс столбец", reset: "Одоньчамомс досканть", addCard: "+ Поладомс сёрмадовкс",
    editCard: "Сёрмадовксонь карточка", newCard: "Поладомс сёрмадовкс доскантень", title: "Лемезэ", desc: "Сёрмадовкс",
    color: "Тюс", delete: "Нардамс статусонть", close: "Пекстамс", save: "Ванстомс",
    titlePh: "Карточкань лемезэ", descPh: "Деталть (мелень коряс)",
    untitled: "Лемтеме", untitledColumn: "Лемтеме столбец",
    confirmDeleteColumn: "Кекшемс те столбецэнть? Сёрмадовкстне а нардавить.",
    confirmReset: "Одоньчамомс столбецтнень?",
    colTodo: "Теемс", colDoing: "Тейни", colDone: "Аннок",
    empty: "Сёрмадовкст арасть", cards: "сёрмадовкст", loading: "Сёрмадовкст тонговить…",
    readonly: "Аньцек ловномань режим: нолдык dev-server статусонь полавтомга.",
    noNotes: "Сёрмадовкст эзть муеве.", note: "Сёрмадовкс", status: "Статус",
    pickNote: "— кочкак сёрмадовкс —", noFreeNotes: "Свободной сёрмадовкст арасть.",
    saveError: "Статусось эзь ванстово.", saved: "Ванстозь.", openNote: "Панжомс сёрмадовкс",
    viewNote: "Панжомс сёрмадовксонть", editNote: "Панжомс редактировамс", loadingNote: "Сёрмадовкс тонгови…",
    hideNote: "Кекшемс доскасто", hiddenNote: "Сёрмадовксось кекшезь доскасто.", showHidden: "Невтемс кекшезть",
    hiddenTitle: "Кекшезь сёрмадовкст", showAllHidden: "Невтемс весе", noHidden: "Кекшезь сёрмадовкст арасть.", unhide: "Невтемс",
    unassigned: "Статустэме", newColumnName: "Столбецэнь лем (статус ключ)", newColumnPrompt: "Од статусонь лем",
  },
};

function lang() {
  const value = document.documentElement.lang;
  return LANGUAGES.includes(value) ? value : "en";
}
function t(key) {
  const l = lang();
  const globalKey = "kanban" + key.charAt(0).toUpperCase() + key.slice(1);
  if (typeof window.zqwyT === "function") {
    const g = window.zqwyT(globalKey);
    if (g && g !== globalKey) return g;
  }
  return (TEXT[l] && TEXT[l][key]) || TEXT.en[key] || key;
}
function localizedTitle(note) {
  const l = lang();
  return (note.titleI18n && (note.titleI18n[l] || note.titleI18n.en)) || note.title || note.slug || t("untitled");
}

const STORAGE_UI_KEY = "zqwy.kanban.ui.v1"; // local-only UI prefs (colors, custom columns)

let notes = []; // from wiki-notes.json
let bySlug = new Map();
let devMode = false; // can write statuses
let devToken = "";
let columns = []; // {id, title, status}
let dragSlug = null;
let editingSlug = null;
let selectedColor = COLORS[0];
let colorMap = loadColorMap();
let hiddenCards = loadHiddenCards();

function loadColorMap() {
  try { return JSON.parse(localStorage.getItem(STORAGE_UI_KEY) || "{}").colors || {}; } catch { return {}; }
}
function saveColorMap() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_UI_KEY) || "{}");
    raw.colors = colorMap;
    localStorage.setItem(STORAGE_UI_KEY, JSON.stringify(raw));
  } catch {}
}
function loadHiddenCards() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_UI_KEY) || "{}");
    return Array.isArray(raw.hidden) ? new Set(raw.hidden) : new Set();
  } catch { return new Set(); }
}
function saveHiddenCards() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_UI_KEY) || "{}");
    raw.hidden = [...hiddenCards];
    localStorage.setItem(STORAGE_UI_KEY, JSON.stringify(raw));
  } catch {}
}

function loadColumnsConfig() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_UI_KEY) || "{}");
    if (Array.isArray(raw.columns) && raw.columns.length) return raw.columns;
  } catch {}
  return null;
}
function saveColumnsConfig() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_UI_KEY) || "{}");
    raw.columns = columns.map((c) => ({ id: c.id, title: c.title, status: c.status, custom: Boolean(c.custom) }));
    localStorage.setItem(STORAGE_UI_KEY, JSON.stringify(raw));
  } catch {}
}

function uid(prefix) {
  return prefix + "-" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

function defaultColumns() {
  return [
    { id: uid("col"), title: t("colTodo"), status: "todo" },
    { id: uid("col"), title: t("colDoing"), status: "doing" },
    { id: uid("col"), title: t("colDone"), status: "done" },
  ];
}

function normalizeStatus(s) {
  return String(s || "").trim().toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9_-]/g, "").slice(0, 40);
}

function statusLabel(status) {
  const l = lang();
  const map = {
    todo: { en: "To do", ru: "Нужно сделать", et: "Tegemiseks", de: "Zu erledigen", myv: "Теемс" },
    doing: { en: "In progress", ru: "В работе", et: "Töös", de: "In Arbeit", myv: "Тейни" },
    done: { en: "Done", ru: "Готово", et: "Valmis", de: "Fertig", myv: "Аннок" },
    backlog: { en: "Backlog", ru: "Бэклог", et: "Varu", de: "Backlog", myv: "Backlog" },
  };
  const key = normalizeStatus(status);
  return (map[key] && (map[key][l] || map[key].en)) || status || t("unassigned");
}

function ensureColumnsFromNotes() {
  const saved = loadColumnsConfig();
  if (saved && saved.length) {
    columns = saved.map((c) => ({
      id: c.id || uid("col"),
      title: c.custom ? (c.title || statusLabel(c.status)) : statusLabel(c.status),
      status: normalizeStatus(c.status),
      custom: Boolean(c.custom),
    }));
  } else {
    columns = defaultColumns();
  }
  const known = new Set(columns.map((c) => c.status));
  for (const n of notes) {
    const st = normalizeStatus(n.status);
    if (st && !known.has(st)) {
      known.add(st);
      columns.push({ id: uid("col"), title: statusLabel(st) || st, status: st, custom: false });
    }
  }
  if (!columns.length) columns = defaultColumns();
}

function visibleNotes() {
  return notes.filter((n) => !hiddenCards.has(n.slug));
}

function notesForStatus(status) {
  const st = normalizeStatus(status);
  return visibleNotes().filter((n) => normalizeStatus(n.status) === st)
    .sort((a, b) => String(b.modified || b.date || "").localeCompare(String(a.modified || a.date || "")) || localizedTitle(a).localeCompare(localizedTitle(b), lang()));
}

function unassignedNotes() {
  const known = new Set(columns.map((c) => normalizeStatus(c.status)));
  return visibleNotes().filter((n) => {
    const st = normalizeStatus(n.status);
    return !st || !known.has(st);
  });
}

const boardEl = () => document.getElementById("kanbanBoard");
const statusEl = () => document.getElementById("kanbanStatus");

function setStatus(msg, isError = false) {
  const el = statusEl();
  if (!el) return;
  el.textContent = msg || "";
  el.classList.toggle("is-error", Boolean(isError));
}

function readDevConfig() {
  try {
    const el = document.getElementById("zqwyKanbanDevConfig");
    if (el) {
      const cfg = JSON.parse(el.textContent || "{}");
      devToken = String(cfg.writeToken || "");
      return Boolean(cfg.writeEnabled && devToken);
    }
  } catch {}
  devToken = "";
  return false;
}

async function detectDevMode() {
  const hasToken = readDevConfig();
  try {
    const r = await fetch(PING_URL, { cache: "no-store" });
    if (!r.ok) return false;
    const data = await r.json();
    return Boolean(data && data.ok && data.writeEnabled && hasToken);
  } catch {
    return false;
  }
}

async function loadNotes() {
  const r = await fetch(NOTES_URL, { cache: "no-store" });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const data = await r.json();
  notes = Array.isArray(data.notes) ? data.notes : [];
  bySlug = new Map(notes.map((n) => [n.slug, n]));
}

function render() {
  const root = boardEl();
  if (!root) return;
  root.innerHTML = "";
  ensureColumnsFromNotes();
  for (const col of columns) {
    root.appendChild(renderColumn(col));
  }
  const free = unassignedNotes();
  if (free.length || columns.length === 0) {
    root.appendChild(renderUnassignedColumn(free));
  }
  updateHiddenButton();
}

function renderColumn(col) {
  const el = document.createElement("section");
  el.className = "kanban-column";
  el.dataset.colId = col.id;
  el.dataset.status = col.status;

  const header = document.createElement("div");
  header.className = "kanban-column-header";

  const title = document.createElement("input");
  title.className = "kanban-column-title";
  title.value = col.title || statusLabel(col.status) || t("untitledColumn");
  title.placeholder = t("untitledColumn");
  title.addEventListener("change", () => {
    col.title = title.value.trim() || statusLabel(col.status) || t("untitledColumn");
    col.custom = col.title !== statusLabel(col.status);
    title.value = col.title;
    saveColumnsConfig();
  });

  const items = notesForStatus(col.status);
  const count = document.createElement("span");
  count.className = "kanban-column-count";
  count.textContent = String(items.length);

  const del = document.createElement("button");
  del.type = "button";
  del.className = "kanban-icon-btn";
  del.title = t("delete");
  del.setAttribute("aria-label", t("delete"));
  del.textContent = "×";
  del.addEventListener("click", () => {
    if (!confirm(t("confirmDeleteColumn"))) return;
    columns = columns.filter((c) => c.id !== col.id);
    saveColumnsConfig();
    render();
  });

  header.append(title, count, del);

  const cardsWrap = document.createElement("div");
  cardsWrap.className = "kanban-cards";
  cardsWrap.dataset.status = col.status;

  if (!items.length) {
    const empty = document.createElement("div");
    empty.className = "kanban-empty";
    empty.textContent = notes.length ? t("empty") : t("noNotes");
    cardsWrap.appendChild(empty);
  } else {
    for (const note of items) cardsWrap.appendChild(renderCard(note, col.status));
  }

  const add = document.createElement("button");
  add.type = "button";
  add.className = "kanban-add-card";
  add.textContent = t("addCard");
  add.addEventListener("click", () => openNewCard(col.status));

  el.append(header, cardsWrap, add);
  wireColumnDnD(el, col.status);
  return el;
}

function renderUnassignedColumn(items) {
  const el = document.createElement("section");
  el.className = "kanban-column kanban-column-unassigned";
  el.dataset.status = "";

  const header = document.createElement("div");
  header.className = "kanban-column-header";
  const title = document.createElement("div");
  title.className = "kanban-column-title";
  title.style.cursor = "default";
  title.textContent = t("unassigned");
  const count = document.createElement("span");
  count.className = "kanban-column-count";
  count.textContent = String(items.length);
  header.append(title, count);

  const cardsWrap = document.createElement("div");
  cardsWrap.className = "kanban-cards";
  cardsWrap.dataset.status = "";
  if (!items.length) {
    const empty = document.createElement("div");
    empty.className = "kanban-empty";
    empty.textContent = t("empty");
    cardsWrap.appendChild(empty);
  } else {
    for (const note of items) cardsWrap.appendChild(renderCard(note, ""));
  }
  el.append(header, cardsWrap);
  wireColumnDnD(el, "");
  return el;
}

function renderCard(note, status) {
  const el = document.createElement("article");
  el.className = "kanban-card";
  el.tabIndex = 0;
  el.draggable = devMode;
  el.dataset.slug = note.slug;
  el.dataset.status = status;
  const color = colorMap[note.slug] || COLORS[0];
  el.style.setProperty("--kanban-card-color", color);

  const title = document.createElement("div");
  title.className = "kanban-card-title";
  title.textContent = localizedTitle(note);
  el.appendChild(title);

  if (note.section) {
    const desc = document.createElement("div");
    desc.className = "kanban-card-desc";
    desc.textContent = note.section;
    el.appendChild(desc);
  }

  const foot = document.createElement("div");
  foot.className = "kanban-card-foot";

  const meta = document.createElement("div");
  meta.className = "kanban-card-meta";
  const bits = [];
  if (note.relative) bits.push(note.relative);
  if (note.modified) bits.push(note.modified);
  meta.textContent = bits.join(" · ");
  if (meta.textContent) meta.title = meta.textContent;
  foot.appendChild(meta);

  const actions = document.createElement("div");
  actions.className = "kanban-card-actions";
  const viewBtn = makeCardAction("⛶", t("viewNote"), "view", () => void openNoteReader(note.slug, viewBtn));
  actions.appendChild(viewBtn);
  if (window.__ZQWY_DEV__) {
    actions.appendChild(makeCardAction("✎", t("editNote"), "edit", () => startNoteEdit(note.slug)));
  }
  actions.appendChild(makeCardAction("👁", t("hideNote"), "hide", () => hideCard(note.slug)));
  foot.appendChild(actions);
  el.appendChild(foot);

  el.addEventListener("dblclick", () => openEditCard(note.slug));
  el.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); openEditCard(note.slug); }
  });

  el.addEventListener("dragstart", (e) => {
    if (!devMode) { e.preventDefault(); return; }
    dragSlug = note.slug;
    el.classList.add("dragging");
    e.dataTransfer.effectAllowed = "move";
    try { e.dataTransfer.setData("text/plain", note.slug); } catch {}
  });
  el.addEventListener("dragend", () => {
    dragSlug = null;
    el.classList.remove("dragging");
    document.querySelectorAll(".drag-over").forEach((n) => n.classList.remove("drag-over"));
  });

  return el;
}

function wireColumnDnD(columnEl, status) {
  const cardsWrap = columnEl.querySelector(".kanban-cards");
  if (!cardsWrap) return;
  columnEl.addEventListener("dragover", (e) => {
    if (!dragSlug || !devMode) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    columnEl.classList.add("drag-over");
    cardsWrap.classList.add("drag-over");
  });
  columnEl.addEventListener("dragleave", (e) => {
    if (!columnEl.contains(e.relatedTarget)) {
      columnEl.classList.remove("drag-over");
      cardsWrap.classList.remove("drag-over");
    }
  });
  columnEl.addEventListener("drop", async (e) => {
    e.preventDefault();
    columnEl.classList.remove("drag-over");
    cardsWrap.classList.remove("drag-over");
    const slug = dragSlug || (() => { try { return e.dataTransfer.getData("text/plain"); } catch { return ""; } })();
    if (!slug || !devMode) return;
    await moveCardToStatus(slug, status);
  });
}

async function moveCardToStatus(slug, newStatus) {
  const note = bySlug.get(slug);
  if (!note) return;
  const target = normalizeStatus(newStatus);
  const current = normalizeStatus(note.status);
  if (target === current) return;
  const ok = await persistNoteStatus(note, target);
  if (!ok) return;
  note.status = target;
  render();
}

async function persistNoteStatus(note, status) {
  if (!devMode) { setStatus(t("readonly"), true); return false; }
  setStatus("...");
  try {
    const getUrl = new URL(NOTE_API);
    getUrl.searchParams.set("slug", note.slug);
    getUrl.searchParams.set("lang", "ru");
    const getRes = await fetch(getUrl, { cache: "no-store" });
    if (!getRes.ok) throw new Error(`GET ${getRes.status}`);
    const payload = await getRes.json();
    const postRes = await fetch(NOTE_API, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-zqwy-dev-token": devToken },
      body: JSON.stringify({
        slug: payload.slug,
        relative: payload.relative,
        lang: payload.lang || "ru",
        text: payload.text,
        status: status,
        keepModified: true,
      }),
    });
    const result = await postRes.json().catch(() => ({}));
    if (!postRes.ok) throw new Error(result.error || `POST ${postRes.status}`);
    setStatus(t("saved"));
    window.setTimeout(() => { if (statusEl()?.textContent === t("saved")) setStatus(""); }, 1500);
    return true;
  } catch (err) {
    console.error("kanban save error", err);
    setStatus(t("saveError") + " " + (err && err.message ? err.message : ""), true);
    return false;
  }
}

/* Modal */
const modal = {
  el: () => document.getElementById("kanbanModal"),
  title: () => document.getElementById("kanbanModalTitle"),
  noteSelect: () => document.getElementById("kanbanCardNote"),
  notePreview: () => document.getElementById("kanbanCardNotePreview"),
  statusSelect: () => document.getElementById("kanbanCardStatus"),
  meta: () => document.getElementById("kanbanCardNoteMeta"),
  colors: () => document.getElementById("kanbanCardColors"),
  saveBtn: () => document.getElementById("kanbanCardSave"),
  deleteBtn: () => document.getElementById("kanbanCardDelete"),
};

function escapeHtml(s){ return String(s||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }
function escapeAttr(s){ return escapeHtml(s).replace(/'/g,"&#39;"); }

function noteHref(note) {
  return note.path ? new URL(note.path.replace(/^\.\//, "../../../"), window.location.href).href : "";
}

function makeCardAction(icon, label, action, onClick) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "kanban-card-action";
  btn.dataset.kanbanAction = action;
  btn.title = label;
  btn.setAttribute("aria-label", label);
  btn.draggable = false;
  btn.textContent = icon;
  btn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); onClick(); });
  btn.addEventListener("dblclick", (e) => { e.preventDefault(); e.stopPropagation(); });
  btn.addEventListener("dragstart", (e) => { e.preventDefault(); e.stopPropagation(); });
  return btn;
}

/* Peek into the real note: load the rendered body embedded in its generated
 * page and show it in the shared full-screen READ overlay. */
const noteBodyCache = new Map();

async function loadNoteSource(note) {
  const l = lang();
  const cacheKey = `${l}:${note.slug}`;
  if (noteBodyCache.has(cacheKey)) return noteBodyCache.get(cacheKey);
  let html = "";
  const href = noteHref(note);
  if (href) {
    try {
      const res = await fetch(href, { cache: "no-store" });
      if (res.ok) {
        const doc = new DOMParser().parseFromString(await res.text(), "text/html");
        let payload = null;
        try { payload = JSON.parse(doc.getElementById("zqwy-note-i18n")?.textContent || "{}"); } catch {}
        const key = `noteBody.${note.slug}`;
        html = payload?.[l]?.[key] || payload?.en?.[key] || payload?.ru?.[key] || "";
      }
    } catch {}
  }
  const body = document.createElement("div");
  if (html) body.innerHTML = html;
  else {
    const pre = document.createElement("pre");
    pre.className = "kanban-note-plain";
    pre.textContent = (note.textI18n && (note.textI18n[l] || note.textI18n.en)) || note.text || "";
    body.appendChild(pre);
  }
  const section = note.sectionI18n && (note.sectionI18n[l] || note.sectionI18n.en) || note.section || "";
  const source = {
    title: localizedTitle(note),
    path: note.relative || note.slug,
    meta: [section, note.relative, note.modified].filter(Boolean).join(" · "),
    body,
  };
  noteBodyCache.set(cacheKey, source);
  return source;
}

async function openNoteReader(slug, origin) {
  const note = bySlug.get(slug);
  if (!note || typeof window.zqwyOpenFullscreenNote !== "function") return;
  setStatus(t("loadingNote"));
  try {
    const source = await loadNoteSource(note);
    window.zqwyOpenFullscreenNote(slug, origin, source);
    setStatus("");
  } catch (err) {
    console.error("kanban note read error", err);
    setStatus(t("saveError"), true);
  }
}

function startNoteEdit(slug) {
  if (!window.__ZQWY_DEV__) { setStatus(t("readonly"), true); return; }
  document.dispatchEvent(new CustomEvent("zqwy:note-edit", { detail: { slug } }));
}

function hideCard(slug) {
  const card = document.querySelector(`.kanban-card[data-slug="${CSS.escape(slug)}"]`);
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    || document.documentElement.dataset.motion === "off";
  const commit = () => {
    hiddenCards.add(slug);
    saveHiddenCards();
    render();
    updateHiddenButton();
    setStatus(t("hiddenNote"));
    window.setTimeout(() => {
      if (statusEl()?.textContent === t("hiddenNote")) setStatus("");
    }, 1500);
  };
  if (!card || reduce || card.classList.contains("is-hiding")) {
    commit();
    return;
  }
  card.classList.add("is-hiding");
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    card.removeEventListener("transitionend", onEnd);
    commit();
  };
  const onEnd = (e) => {
    if (e.target === card && (e.propertyName === "opacity" || e.propertyName === "transform")) finish();
  };
  card.addEventListener("transitionend", onEnd);
  window.setTimeout(finish, 220);
}

function updateHiddenButton() {
  const btn = document.getElementById("kanbanShowHidden");
  if (!btn) return;
  btn.hidden = hiddenCards.size === 0;
  btn.textContent = `${t("showHidden")} (${hiddenCards.size})`;
}

function renderNotePreview(note) {
  const preview = modal.notePreview();
  if (!preview) return;
  if (!note) { preview.innerHTML = ""; return; }
  const meta = [note.section, note.relative].filter(Boolean).join("\n");
  preview.innerHTML =
    `<div class="kanban-card-note-preview-title">${escapeHtml(localizedTitle(note))}</div>` +
    (meta ? `<div class="kanban-card-note-preview-meta">${escapeHtml(meta)}</div>` : "");
  const href = noteHref(note);
  modal.meta().innerHTML = href
    ? `<a href="${escapeAttr(href)}">${escapeHtml(t("openNote"))}: ${escapeHtml(note.relative || note.slug)}</a>`
    : escapeHtml(note.relative || "");
}

function renderColors() {
  const wrap = modal.colors();
  if (!wrap) return;
  wrap.innerHTML = "";
  for (const color of COLORS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "kanban-color" + (color === selectedColor ? " selected" : "");
    btn.style.background = color;
    btn.dataset.color = color;
    btn.title = color;
    btn.addEventListener("click", () => {
      selectedColor = color;
      wrap.querySelectorAll(".kanban-color").forEach((n) => n.classList.toggle("selected", n.dataset.color === color));
    });
    wrap.appendChild(btn);
  }
}

function fillStatusSelect(current) {
  const sel = modal.statusSelect();
  if (!sel) return;
  sel.innerHTML = "";
  const optEmpty = document.createElement("option");
  optEmpty.value = "";
  optEmpty.textContent = t("unassigned");
  sel.appendChild(optEmpty);
  for (const col of columns) {
    const opt = document.createElement("option");
    opt.value = col.status;
    opt.textContent = col.title || statusLabel(col.status);
    sel.appendChild(opt);
  }
  if (current && ![...sel.options].some((o) => o.value === current)) {
    const opt = document.createElement("option");
    opt.value = current;
    opt.textContent = statusLabel(current);
    sel.appendChild(opt);
  }
  sel.value = current || "";
}

function fillNoteSelect(currentSlug) {
  const sel = modal.noteSelect();
  if (!sel) return;
  sel.innerHTML = "";
  const ph = document.createElement("option");
  ph.value = "";
  ph.textContent = t("pickNote");
  sel.appendChild(ph);
  const available = notes.filter((n) => !normalizeStatus(n.status) || n.slug === currentSlug)
    .sort((a,b)=> localizedTitle(a).localeCompare(localizedTitle(b), lang()));
  for (const n of available) {
    const opt = document.createElement("option");
    opt.value = n.slug;
    opt.textContent = localizedTitle(n) + (n.section ? ` (${n.section})` : "");
    sel.appendChild(opt);
  }
  sel.value = currentSlug || "";
  sel.disabled = Boolean(currentSlug);
}

function openModal() {
  const el = modal.el();
  if (!el) return;
  el.hidden = false;
  document.body.style.overflow = "hidden";
  renderColors();
}
function closeModal() {
  const el = modal.el();
  if (!el) return;
  el.hidden = true;
  document.body.style.overflow = "";
  editingSlug = null;
}

function openNewCard(status) {
  editingSlug = null;
  selectedColor = COLORS[1];
  modal.title().textContent = t("newCard");
  fillStatusSelect(status || "");
  fillNoteSelect("");
  modal.noteSelect().disabled = false;
  renderNotePreview(null);
  modal.deleteBtn().style.display = "none";
  modal.saveBtn().style.display = "";
  openModal();
  modal.noteSelect().onchange = () => renderNotePreview(bySlug.get(modal.noteSelect().value));
}

function openEditCard(slug) {
  const note = bySlug.get(slug);
  if (!note) return;
  editingSlug = slug;
  selectedColor = colorMap[slug] || COLORS[0];
  modal.title().textContent = t("editCard");
  fillStatusSelect(normalizeStatus(note.status));
  fillNoteSelect(slug);
  modal.noteSelect().disabled = true;
  renderNotePreview(note);
  modal.deleteBtn().style.display = "";
  modal.deleteBtn().textContent = t("delete");
  modal.saveBtn().style.display = "";
  openModal();
}

async function saveCardFromModal() {
  const slug = editingSlug || modal.noteSelect().value;
  if (!slug) return;
  const note = bySlug.get(slug);
  if (!note) return;
  const newStatus = normalizeStatus(modal.statusSelect().value);
  colorMap[slug] = selectedColor;
  saveColorMap();
  if (normalizeStatus(note.status) !== newStatus) {
    const ok = await persistNoteStatus(note, newStatus);
    if (!ok) { render(); return; }
    note.status = newStatus;
  }
  render();
  closeModal();
}

async function unassignFromModal() {
  if (!editingSlug) return;
  const note = bySlug.get(editingSlug);
  if (!note) return;
  const ok = await persistNoteStatus(note, "");
  if (!ok) return;
  note.status = "";
  delete colorMap[editingSlug];
  saveColorMap();
  render();
  closeModal();
}

function addColumn() {
  const name = prompt(t("newColumnPrompt"), "");
  if (name === null) return;
  const status = normalizeStatus(name);
  if (!status) return;
  if (columns.some((c) => c.status === status)) return;
  const title = name.trim() || statusLabel(status);
  columns.push({ id: uid("col"), title, status, custom: title !== statusLabel(status) });
  saveColumnsConfig();
  render();
}

function resetBoard() {
  if (!confirm(t("confirmReset"))) return;
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_UI_KEY) || "{}");
    delete raw.columns;
    localStorage.setItem(STORAGE_UI_KEY, JSON.stringify(raw));
  } catch {}
  columns = [];
  ensureColumnsFromNotes();
  render();
}

function openHiddenModal() {
  const el = document.getElementById("kanbanHiddenModal");
  if (!el) return;
  renderHiddenList();
  el.hidden = false;
  document.body.style.overflow = "hidden";
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    || document.documentElement.dataset.motion === "off";
  if (reduce) {
    el.classList.add("is-open");
    return;
  }
  el.classList.remove("is-closing");
  el.classList.add("is-opening");
  requestAnimationFrame(() => {
    el.classList.add("is-open");
    el.classList.remove("is-opening");
  });
}
function closeHiddenModal() {
  const el = document.getElementById("kanbanHiddenModal");
  if (!el || el.hidden) return;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    || document.documentElement.dataset.motion === "off";
  const finish = () => {
    el.hidden = true;
    el.classList.remove("is-open", "is-closing", "is-opening");
    document.body.style.overflow = "";
  };
  if (reduce) { finish(); return; }
  if (el.classList.contains("is-closing")) return;
  el.classList.add("is-closing");
  el.classList.remove("is-open", "is-opening");
  let done = false;
  const onEnd = (e) => {
    if (e.target !== el && e.target !== el.querySelector(".kanban-modal-panel")) return;
    if (e.propertyName !== "opacity" && e.propertyName !== "transform") return;
    if (done) return;
    done = true;
    el.removeEventListener("transitionend", onEnd);
    finish();
  };
  el.addEventListener("transitionend", onEnd);
  window.setTimeout(() => {
    if (done) return;
    done = true;
    el.removeEventListener("transitionend", onEnd);
    finish();
  }, 260);
}
function renderHiddenList() {
  const root = document.getElementById("kanbanHiddenList");
  if (!root) return;
  const items = notes.filter((n) => hiddenCards.has(n.slug))
    .sort((a, b) => localizedTitle(a).localeCompare(localizedTitle(b), lang()));
  root.innerHTML = "";
  if (!items.length) {
    const empty = document.createElement("div");
    empty.className = "kanban-hidden-empty";
    empty.textContent = t("noHidden");
    root.appendChild(empty);
    return;
  }
  for (const note of items) {
    const row = document.createElement("div");
    row.className = "kanban-hidden-item";

    const main = document.createElement("div");
    main.className = "kanban-hidden-main";
    const title = document.createElement("div");
    title.className = "kanban-hidden-title";
    title.textContent = localizedTitle(note);
    const meta = document.createElement("div");
    meta.className = "kanban-hidden-meta";
    meta.textContent = [note.section, note.relative].filter(Boolean).join(" · ");
    main.append(title, meta);

    const actions = document.createElement("div");
    actions.className = "kanban-hidden-actions";
    const view = document.createElement("button");
    view.type = "button";
    view.className = "kanban-icon-btn";
    view.textContent = "⛶";
    view.title = t("viewNote");
    view.setAttribute("aria-label", t("viewNote"));
    view.addEventListener("click", () => void openNoteReader(note.slug, view));
    const restore = document.createElement("button");
    restore.type = "button";
    restore.className = "kanban-btn kanban-btn-muted";
    restore.textContent = t("unhide");
    restore.addEventListener("click", () => {
      hiddenCards.delete(note.slug);
      saveHiddenCards();
      renderHiddenList();
      render();
    });
    actions.append(view, restore);
    row.append(main, actions);
    root.appendChild(row);
  }
}

function showHiddenCards() {
  hiddenCards.clear();
  saveHiddenCards();
  render();
  closeHiddenModal();
}

function bind() {
  document.getElementById("kanbanAddColumn")?.addEventListener("click", addColumn);
  document.getElementById("kanbanReset")?.addEventListener("click", resetBoard);
  document.getElementById("kanbanShowHidden")?.addEventListener("click", openHiddenModal);
  document.getElementById("kanbanHiddenBackdrop")?.addEventListener("click", closeHiddenModal);
  document.getElementById("kanbanHiddenClose")?.addEventListener("click", closeHiddenModal);
  document.getElementById("kanbanHiddenDone")?.addEventListener("click", closeHiddenModal);
  document.getElementById("kanbanHiddenShowAll")?.addEventListener("click", showHiddenCards);
  document.getElementById("kanbanModalBackdrop")?.addEventListener("click", closeModal);
  document.getElementById("kanbanModalClose")?.addEventListener("click", closeModal);
  document.getElementById("kanbanModalCancel")?.addEventListener("click", closeModal);
  document.getElementById("kanbanCardSave")?.addEventListener("click", saveCardFromModal);
  document.getElementById("kanbanCardDelete")?.addEventListener("click", unassignFromModal);
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const hidden = document.getElementById("kanbanHiddenModal");
    if (hidden && !hidden.hidden) { closeHiddenModal(); return; }
    if (modal.el() && !modal.el().hidden) closeModal();
  });
}

function isKanbanPage() {
  return Boolean(document.querySelector(".kanban-page"));
}

let bound = false;
async function init() {
  if (!isKanbanPage()) return;
  if (!bound) { bind(); bound = true; }
  setStatus(t("loading"));
  try {
    devMode = await detectDevMode();
    await loadNotes();
    ensureColumnsFromNotes();
    setStatus(devMode ? "" : t("readonly"), false);
    render();
  } catch (err) {
    console.error(err);
    setStatus(t("saveError"), true);
  }
}

window.addEventListener("zqwy:pagechange", (event) => {
  const path = String(event.detail?.path || window.location.pathname).replace(/\/index\.html$/, "/");
  if (/\/wiki\/kanban\/?$/.test(path)) void init();
});

window.addEventListener("zqwy:languagechange", () => {
  if (isKanbanPage()) {
    ensureColumnsFromNotes();
    render();
  }
});

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => void init(), { once: true });
} else {
  void init();
}

/* Obsidian-style note browser: tree, preview and backlinks.
 * Built from the generated wiki-notes.json / note-graph.json, so it stays in
 * sync with the zqwy notes editor and works after an SPA transition. */
const SITE_ROOT = new URL("../../../", import.meta.url).href;
const NOTES_URL = new URL("../../../data/wiki-notes.json", import.meta.url).href;
const GRAPH_URL = new URL("../../../data/note-graph.json", import.meta.url).href;
const LANGUAGES = ["en", "et", "de", "myv", "ru"];

const TEXT = {
  ru: {
    loading: "Загрузка заметок…", error: "Заметки недоступны. Запустите npm run notes.",
    allSections: "— все разделы —", notes: "заметок", select: "Выберите заметку в дереве слева.",
    open: "Открыть заметку →", inGraph: "Показать в графе →", backlinks: "Обратные ссылки",
    noBacklinks: "Связей пока нет", reference: "ссылка", series: "серия", similar: "похожая",
  },
  en: {
    loading: "Loading notes…", error: "Notes unavailable. Run npm run notes.",
    allSections: "— all sections —", notes: "notes", select: "Pick a note from the tree on the left.",
    open: "Open note →", inGraph: "Show in graph →", backlinks: "Backlinks",
    noBacklinks: "No connections yet", reference: "reference", series: "series", similar: "similar",
  },
  et: {
    loading: "Märkmete laadimine…", error: "Märkmed pole saadaval. Käivita npm run notes.",
    allSections: "— kõik jaotised —", notes: "märkmed", select: "Vali vasakult puust märge.",
    open: "Ava märge →", inGraph: "Näita graafis →", backlinks: "Tagasisidemed",
    noBacklinks: "Seoseid veel pole", reference: "viide", series: "seeria", similar: "sarnane",
  },
  de: {
    loading: "Notizen werden geladen…", error: "Notizen nicht verfügbar. Führe npm run notes aus.",
    allSections: "— alle Bereiche —", notes: "Notizen", select: "Wähle links eine Notiz aus.",
    open: "Notiz öffnen →", inGraph: "Im Graphen anzeigen →", backlinks: "Rückverweise",
    noBacklinks: "Noch keine Verbindungen", reference: "Verweis", series: "Serie", similar: "ähnlich",
  },
  myv: {
    loading: "Сёрмадовкст тонговить…", error: "Сёрмадовкст а сатыть. Нолдык тевс npm run notes.",
    allSections: "— весе пелькст —", notes: "сёрмадовкст", select: "Кочкак сёрмадовкс керш ёнксонь чувтосто.",
    open: "Панжомс сёрмадовкс →", inGraph: "Невтемс графсо →", backlinks: "Мекев сюлмавкст",
    noBacklinks: "Зярс сюлмавкст арасть", reference: "невтема", series: "серия", similar: "малавикс",
  },
};

const state = { notes: [], nodes: new Map(), query: "", section: "", selected: "", owner: false, ready: false };

function lang() {
  const value = document.documentElement.lang;
  return LANGUAGES.includes(value) ? value : "ru";
}
function t(key) {
  const global = typeof window.zqwyT === "function" ? window.zqwyT(key) : null;
  if (global && global !== key) return global;
  return TEXT[lang()][key] || TEXT.ru[key] || key;
}
function localized(map, fallback = "") {
  return map?.[lang()] || map?.ru || fallback || "";
}
function isObsidianPage() {
  return Boolean(document.querySelector(".obsidian-page"));
}
function els() {
  return {
    search: document.getElementById("obsidianSearch"),
    section: document.getElementById("obsidianSection"),
    status: document.getElementById("obsidianStatus"),
    tree: document.getElementById("obsidianTree"),
    placeholder: document.getElementById("obsidianPlaceholder"),
    note: document.getElementById("obsidianNote"),
    noteTitle: document.getElementById("obsidianNoteTitle"),
    noteSection: document.getElementById("obsidianNoteSection"),
    noteDate: document.getElementById("obsidianNoteDate"),
    noteText: document.getElementById("obsidianNoteText"),
    open: document.getElementById("obsidianOpen"),
    graph: document.getElementById("obsidianGraph"),
    backlinks: document.getElementById("obsidianBacklinks"),
  };
}
function slugOf(note) {
  return String(note.path || "").split("/").pop().replace(/\.html$/, "");
}
function filtered() {
  const query = state.query.trim().toLocaleLowerCase();
  return state.notes.filter((note) => (!state.section || note.section === state.section)
    && (!query || localized(note.titleI18n, note.title).toLocaleLowerCase().includes(query)
      || String(note.text || "").toLocaleLowerCase().includes(query)));
}
function renderTree() {
  const e = els();
  if (!e.tree) return;
  const found = filtered();
  e.tree.replaceChildren();
  const groups = new Map();
  for (const note of found) {
    const section = note.section || "";
    if (!groups.has(section)) groups.set(section, []);
    groups.get(section).push(note);
  }
  for (const [section, notes] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0], lang()))) {
    const group = document.createElement("section");
    group.className = "obsidian-tree-group";
    const name = document.createElement("h3");
    name.textContent = section.split("/").join(" / ") || "—";
    group.append(name);
    for (const note of notes) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "obsidian-tree-link";
      button.dataset.path = note.path;
      button.classList.toggle("is-selected", note.path === state.selected);
      button.textContent = localized(note.titleI18n, note.title);
      button.addEventListener("click", () => select(note.path));
      group.append(button);
    }
    e.tree.append(group);
  }
  if (!found.length) {
    const empty = document.createElement("p");
    empty.className = "obsidian-placeholder";
    empty.textContent = TEXT[lang()].noBacklinks;
    e.tree.append(empty);
  }
  if (e.status) e.status.textContent = `${found.length} ${t("notes")}`;
}
function renderNote(note) {
  const e = els();
  if (!e.note || !note) return;
  const slug = slugOf(note);
  e.placeholder.hidden = true;
  e.note.hidden = false;
  e.noteTitle.textContent = localized(note.titleI18n, note.title);
  e.noteSection.textContent = localized(note.sectionI18n, note.section);
  e.noteDate.textContent = "";
  const node = state.nodes.get(slug);
  if (node?.date) e.noteDate.textContent = node.date;

  e.noteText.replaceChildren();
  const text = String(localized(note.textI18n, note.text) || "");
  for (const paragraph of text.split(/\n\s*\n/u).map((part) => part.trim()).filter(Boolean)) {
    const p = document.createElement("p");
    p.textContent = paragraph;
    e.noteText.append(p);
  }
  e.open.href = new URL(note.path, SITE_ROOT).href;
  if (e.graph) {
    const url = new URL("modules/wiki/graph/", SITE_ROOT);
    url.searchParams.set("note", slug);
    e.graph.href = url.href;
  }

  e.backlinks.replaceChildren();
  const links = (node?.links || []);
  if (!links.length) {
    const empty = document.createElement("li");
    empty.className = "obsidian-muted";
    empty.textContent = TEXT[lang()].noBacklinks;
    e.backlinks.append(empty);
  }
  for (const link of links) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = localized(link.titleI18n, link.title);
    const kind = document.createElement("span");
    kind.textContent = TEXT[lang()][link.kind] || link.kind;
    button.append(kind);
    button.addEventListener("click", () => {
      const target = state.notes.find((candidate) => slugOf(candidate) === link.slug);
      if (target) select(target.path);
    });
    item.append(button);
    e.backlinks.append(item);
  }
}
function select(path) {
  const note = state.notes.find((candidate) => candidate.path === path);
  if (!note) return;
  state.selected = path;
  renderTree();
  renderNote(note);
}
function bindPage() {
  const e = els();
  if (!e.tree || e.tree.dataset.bound === "1") return;
  e.tree.dataset.bound = "1";
  let timer = 0;
  e.search?.addEventListener("input", () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      state.query = e.search.value || "";
      renderTree();
    }, 120);
  });
  e.section?.addEventListener("change", () => {
    state.section = e.section.value || "";
    renderTree();
  });
}
function renderSections() {
  const e = els();
  if (!e.section) return;
  const sections = [...new Set(state.notes.map((note) => note.section || ""))]
    .sort((a, b) => a.localeCompare(b, lang()));
  e.section.replaceChildren();
  const all = document.createElement("option");
  all.value = "";
  all.textContent = t("allSections");
  e.section.append(all);
  for (const section of sections) {
    const option = document.createElement("option");
    option.value = section;
    option.textContent = section.split("/").join(" / ");
    e.section.append(option);
  }
  e.section.value = sections.includes(state.section) ? state.section : "";
  state.section = e.section.value;
}
function initView() {
  if (!isObsidianPage() || !state.ready) return;
  bindPage();
  renderSections();
  renderTree();
  const selected = state.notes.find((note) => note.path === state.selected)
    || (state.query || state.section ? null : state.notes[0]);
  if (selected) select(selected.path);
  else {
    const e = els();
    if (e.note) e.note.hidden = true;
    if (e.placeholder) e.placeholder.hidden = false;
  }
}
async function load() {
  const e = els();
  if (e.status) e.status.textContent = t("loading");
  try {
    const [notesResponse, graphResponse] = await Promise.all([
      fetch(NOTES_URL, { cache: "no-cache" }),
      fetch(GRAPH_URL, { cache: "no-cache" }),
    ]);
    if (!notesResponse.ok || !graphResponse.ok) throw new Error("HTTP error");
    const notesData = await notesResponse.json();
    const graphData = await graphResponse.json();
    if (!Array.isArray(notesData.notes)) throw new Error("bad notes data");
    state.notes = notesData.notes;
    state.nodes = new Map();
    for (const node of graphData.nodes || []) state.nodes.set(node.id, { ...node, links: [] });
    for (const link of graphData.links || []) {
      for (const [from, to] of [[link.source, link.target], [link.target, link.source]]) {
        const source = state.nodes.get(from);
        const target = state.nodes.get(to);
        if (!source || !target || link.kind === "word") continue;
        source.links.push({ slug: to, title: target.title, titleI18n: target.titleI18n, kind: link.kind });
      }
    }
    state.ready = true;
    return true;
  } catch (error) {
    console.error("Obsidian data error:", error);
    if (e.status) e.status.textContent = t("error");
    return false;
  }
}
async function init() {
  if (!isObsidianPage() || state.owner) return;
  state.owner = true;
  bindPage();
  if (!state.ready && !await load()) return;
  initView();
}
window.addEventListener("zqwy:pagechange", (event) => {
  const path = String(event.detail?.path || window.location.pathname).replace(/\/index\.html$/, "/");
  if (/\/wiki\/obsidian\/?$/.test(path)) void init();
  else state.owner = false;
});
window.addEventListener("zqwy:languagechange", () => { if (state.owner) initView(); });
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => void init(), { once: true });
} else {
  void init();
}

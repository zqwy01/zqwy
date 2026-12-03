/* Word dictionary page: reverse lookup "word → where it was used".
 * Uses the same generated JSON as the word graph and works after an SPA
 * transition (inline <head> scripts never run in that case). */
const SITE_ROOT = new URL("../../../", import.meta.url).href;
const DATA_URL = new URL("../../../data/wiki-dictionary.json", import.meta.url).href;
const PAGE_SIZE = 150;
const LANGUAGES = ["en", "et", "de", "myv", "ru"];

const TEXT = {
  ru: {
    loading: "Загрузка словаря…", error: "Словарь недоступен. Запустите npm run notes.",
    words: "слов", notes: "заметок", occurrences: "вхождений",
    searchHint: "Ничего не найдено", selected: "выбрано",
    detailEmpty: "Выберите слово в списке, чтобы увидеть, где оно использовано.",
    noteCount: "заметок", wordCount: "вхождений", inNotes: "Использовано в заметках",
    openGraph: "Найти связи в графе слов →", openNote: "Открыть заметку →",
    more: "Показать ещё", close: "Закрыть", retry: "Повторить", stopWord: "стоп-слово", shortWord: "короткое",
  },
  en: {
    loading: "Loading dictionary…", error: "Dictionary unavailable. Run npm run notes.",
    words: "words", notes: "notes", occurrences: "occurrences",
    searchHint: "Nothing found", selected: "selected",
    detailEmpty: "Pick a word to see where it was used.",
    noteCount: "notes", wordCount: "occurrences", inNotes: "Used in notes",
    openGraph: "Explore connections in the word graph →", openNote: "Open note →",
    more: "Show more", close: "Close", retry: "Retry", stopWord: "stop word", shortWord: "short",
  },
  et: {
    loading: "Sõnastiku laadimine…", error: "Sõnastik pole saadaval. Käivita npm run notes.",
    words: "sõnad", notes: "märkmed", occurrences: "esinemised",
    searchHint: "Midagi ei leitud", selected: "valitud",
    detailEmpty: "Vali sõna, et näha, kus seda kasutati.",
    noteCount: "märkmed", wordCount: "esinemised", inNotes: "Kasutatud märkmetes",
    openGraph: "Uuri seoseid sõnagraafis →", openNote: "Ava märge →",
    more: "Näita rohkem", close: "Sulge", retry: "Proovi uuesti", stopWord: "peatussõna", shortWord: "lühike",
  },
  de: {
    loading: "Wörterbuch wird geladen…", error: "Wörterbuch nicht verfügbar. Führe npm run notes aus.",
    words: "Wörter", notes: "Notizen", occurrences: "Vorkommen",
    searchHint: "Nichts gefunden", selected: "ausgewählt",
    detailEmpty: "Wähle ein Wort, um seine Verwendungen zu sehen.",
    noteCount: "Notizen", wordCount: "Vorkommen", inNotes: "Verwendet in Notizen",
    openGraph: "Verbindungen im Wortgraphen ansehen →", openNote: "Notiz öffnen →",
    more: "Mehr anzeigen", close: "Schließen", retry: "Erneut versuchen", stopWord: "Stoppwort", shortWord: "kurz",
  },
  myv: {
    loading: "Валксось тонгови…", error: "Валксось а саты. Нолдык тевс npm run notes.",
    words: "валт", notes: "сёрмадовкст", occurrences: "вастневикст",
    searchHint: "Мезеяк эзть муе", selected: "кочказь",
    detailEmpty: "Кочкак вал, штоб неемс, косо сон тевс нолдазь.",
    noteCount: "сёрмадовкст", wordCount: "вастневикст", inNotes: "Тевс нолдазь сёрмадовкстнэсэ",
    openGraph: "Ваномс сюлмавкстнэнь валтнэнь графсо →", openNote: "Панжомс сёрмадовкс →",
    more: "Невтемс седе ламо", close: "Пекстамс", retry: "Варштамс одов", stopWord: "стоп-вал", shortWord: "нурькине",
  },
};

const SETTINGS_KEY = "zqwy.dictionary.settings.v1";

const state = {
  data: null, byWord: new Map(), noteById: new Map(), words: [], query: "", sort: "count",
  limit: PAGE_SIZE, selected: "", owner: false, loading: false, noStopWords: readSetting(),
};

function readSetting() {
  try { return JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}").noStopWords === true; }
  catch { return false; }
}
function saveSetting() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ noStopWords: state.noStopWords })); }
  catch { /* private mode — the toggle still works for this page view */ }
}

function lang() {
  const value = document.documentElement.lang;
  return LANGUAGES.includes(value) ? value : "ru";
}

function t(key, vars) {
  const local = TEXT[lang()][key] || TEXT.ru[key] || key;
  const global = typeof window.zqwyT === "function" ? window.zqwyT(key) : null;
  let text = global && global !== key ? global : local;
  if (vars) for (const [name, value] of Object.entries(vars)) text = text.replaceAll(`{${name}}`, String(value));
  return text;
}

function localized(map, fallback = "") {
  return map?.[lang()] || map?.ru || fallback || "";
}

function isDictionaryPage() {
  return Boolean(document.querySelector("[data-dictionary-page]"));
}

function els() {
  return {
    list: document.getElementById("dictionaryList"),
    status: document.getElementById("dictionaryStatus"),
    search: document.getElementById("dictionarySearch"),
    sort: document.getElementById("dictionarySort"),
    noStopWords: document.getElementById("dictionaryNoStopWords"),
    more: document.getElementById("dictionaryMore"),
    error: document.getElementById("dictionaryError"),
    retry: document.getElementById("dictionaryRetry"),
    details: document.getElementById("dictionaryDetails"),
    detailBody: document.getElementById("dictionaryDetailBody"),
    detailClose: document.getElementById("dictionaryDetailClose"),
  };
}

function setError(error) {
  const e = els();
  if (e.error) e.error.hidden = false;
  if (e.status) e.status.textContent = t("error");
  if (e.list) e.list.replaceChildren();
  console.error("Dictionary data error:", error);
}

async function load({ force = false } = {}) {
  if (state.data && !force) return true;
  if (state.loading) return false;
  state.loading = true;
  const e = els();
  if (e.error) e.error.hidden = true;
  if (e.status) e.status.textContent = t("loading");
  const early = window.__zqwyDictionaryDataPromise;
  window.__zqwyDictionaryDataPromise = null;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 15000);
  try {
    const response = early ? await early : await fetch(DATA_URL, { cache: "no-cache", signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data.words)) throw new Error("bad dictionary data");
    state.data = data;
    state.byWord = new Map(data.words.map((word) => [word.word, word]));
    state.noteById = new Map((data.notes || []).map((note) => [note.id, note]));
    state.words = data.words;
    state.selected = "";
    return true;
  } catch (error) {
    setError(error);
    return false;
  } finally {
    window.clearTimeout(timer);
    state.loading = false;
  }
}

function filteredWords() {
  const query = state.query.trim().toLocaleLowerCase();
  const source = state.noStopWords ? state.words.filter((word) => !word.stopWord) : state.words;
  const found = !query ? source : source.filter((word) =>
    word.word.toLocaleLowerCase().includes(query)
    || word.notes.some((use) => {
      const note = state.noteById.get(use.id) || {};
      return localized(note.titleI18n, note.title).toLocaleLowerCase().includes(query)
        || String(note.section || "").toLocaleLowerCase().includes(query);
    }));
  return [...found].sort(state.sort === "alpha"
    ? (a, b) => a.word.localeCompare(b.word, lang())
    : (a, b) => b.count - a.count || a.word.localeCompare(b.word, lang()));
}

function renderList() {
  const e = els();
  if (!e.list || !state.data) return;
  const found = filteredWords();
  const visible = found.slice(0, state.limit);
  e.list.replaceChildren();
  for (const word of visible) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "dictionary-word";
    button.dataset.word = word.word;
    button.classList.toggle("is-selected", word.word === state.selected);
    const label = document.createElement("span");
    label.className = "dictionary-word-text";
    label.textContent = word.word;
    if (word.stopWord || word.short) {
      const badge = document.createElement("span");
      badge.className = `dictionary-word-badge${word.stopWord ? " is-stop" : ""}`;
      badge.textContent = word.stopWord ? t("stopWord") : t("shortWord");
      label.append(badge);
    }
    const meta = document.createElement("span");
    meta.className = "dictionary-word-meta";
    meta.textContent = `${word.count} · ${word.noteCount}`;
    button.append(label, meta);
    button.addEventListener("click", () => select(word.word));
    e.list.append(button);
  }
  if (!visible.length) {
    const empty = document.createElement("p");
    empty.className = "dictionary-empty";
    empty.textContent = t("searchHint");
    e.list.append(empty);
  }
  if (e.status) {
    e.status.textContent = `${found.length} ${t("words")} · ${state.data.stats.notes} ${t("notes")} · ${state.data.stats.occurrences} ${t("occurrences")}`;
  }
  if (e.more) e.more.hidden = visible.length >= found.length;
}

function renderDetails() {
  const e = els();
  if (!e.detailBody || !e.details) return;
  const word = state.byWord.get(state.selected);
  if (!word) {
    e.details.hidden = true;
    e.detailBody.replaceChildren();
    return;
  }
  e.details.hidden = false;
  e.details.setAttribute("aria-label", word.word);
  e.detailBody.replaceChildren();

  const title = document.createElement("h2");
  title.className = "dictionary-detail-title";
  title.textContent = word.word;
  const stats = document.createElement("p");
  stats.className = "dictionary-detail-stats";
  stats.textContent = `${word.count} ${t("wordCount")} · ${word.noteCount} ${t("noteCount")}`
    + (word.stopWord ? ` · ${t("stopWord")}` : word.short ? ` · ${t("shortWord")}` : "");

  const graphLink = document.createElement("a");
  graphLink.className = "dictionary-detail-graph";
  graphLink.href = `./graph/?word=${encodeURIComponent(word.word)}`;
  graphLink.textContent = t("openGraph");
  graphLink.hidden = Boolean(word.stopWord || word.short);

  const heading = document.createElement("h3");
  heading.textContent = `${t("inNotes")}: ${word.noteCount}`;
  const list = document.createElement("ul");
  list.className = "dictionary-note-list";
  for (const use of word.notes) {
    const note = state.noteById.get(use.id) || {};
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.className = "dictionary-note-link";
    link.href = new URL(note.path || `./modules/wiki/zqwy/${use.id}.html`, SITE_ROOT).href;
    link.textContent = localized(note.titleI18n, note.title || use.id);
    const meta = document.createElement("span");
    meta.className = "dictionary-note-meta";
    meta.textContent = `${localized(note.sectionI18n, note.section)} · ${use.count}`;
    const snippet = document.createElement("p");
    snippet.className = "dictionary-note-snippet";
    snippet.textContent = use.snippet || "";
    snippet.hidden = !use.snippet;
    item.append(link, meta, snippet);
    list.append(item);
  }
  e.detailBody.append(title, stats, graphLink, heading, list);
  e.details.scrollTop = 0;
}

function syncUrl(word) {
  try {
    const url = new URL(window.location.href);
    if (word) url.searchParams.set("word", word);
    else url.searchParams.delete("word");
    window.history.replaceState(window.history.state, "", url.href);
  } catch { /* private mode / file: URL — deep links are optional */ }
}

function select(word, { url = true } = {}) {
  if (!state.byWord.has(word)) return;
  state.selected = word;
  if (url) syncUrl(word);
  renderList();
  renderDetails();
}

function applyUrl() {
  const word = new URLSearchParams(window.location.search).get("word");
  const entry = word ? state.byWord.get(word) : null;
  if (entry && !(state.noStopWords && entry.stopWord)) select(word, { url: false });
}

function bindPage() {
  const e = els();
  if (!e.list || e.list.dataset.bound === "1") return;
  e.list.dataset.bound = "1";
  let searchTimer = 0;
  e.search?.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      state.query = e.search.value || "";
      state.limit = PAGE_SIZE;
      renderList();
    }, 120);
  });
  e.sort?.addEventListener("change", () => {
    state.sort = e.sort.value === "alpha" ? "alpha" : "count";
    state.limit = PAGE_SIZE;
    renderList();
  });
  e.noStopWords?.addEventListener("change", () => {
    state.noStopWords = Boolean(e.noStopWords.checked);
    saveSetting();
    if (state.noStopWords && state.byWord.get(state.selected)?.stopWord) {
      state.selected = "";
      syncUrl("");
      renderDetails();
    }
    state.limit = PAGE_SIZE;
    renderList();
  });
  e.more?.addEventListener("click", () => {
    state.limit += PAGE_SIZE;
    renderList();
  });
  e.retry?.addEventListener("click", () => { void load({ force: true }).then((ok) => { if (ok) initView(); }); });
  e.detailClose?.addEventListener("click", () => {
    state.selected = "";
    syncUrl("");
    renderList();
    renderDetails();
  });
}

function initView() {
  if (!isDictionaryPage()) return;
  bindPage();
  if (!state.data) return;
  const e = els();
  if (e.search) e.search.value = state.query;
  if (e.sort) e.sort.value = state.sort;
  if (e.noStopWords) e.noStopWords.checked = state.noStopWords;
  if (state.noStopWords && state.byWord.get(state.selected)?.stopWord) state.selected = "";
  renderList();
  renderDetails();
  if (!state.selected && e.details) {
    e.details.hidden = false;
    const empty = document.createElement("p");
    empty.className = "dictionary-detail-empty";
    empty.textContent = t("detailEmpty");
    e.detailBody.replaceChildren(empty);
  }
  applyUrl();
}

async function init() {
  if (!isDictionaryPage() || state.owner) return;
  state.owner = true;
  bindPage();
  const ok = await load();
  if (!ok || !state.owner) return;
  initView();
}

window.addEventListener("zqwy:pagechange", (event) => {
  const path = String(event.detail?.path || window.location.pathname).replace(/\/index\.html$/, "/");
  if (/\/wiki\/dictionary\/?$/.test(path)) void init();
  else state.owner = false;
});

window.addEventListener("zqwy:languagechange", () => {
  if (state.owner && state.data) initView();
});

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => void init(), { once: true });
} else {
  void init();
}

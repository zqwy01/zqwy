#!/usr/bin/env node
/*
 * Generate the "zqwy" notes mode from markdown files in src/notes/ru/.
 *
 * Source:  src/notes/ru/**\/*.md           (canonical Russian markdown)
 *          src/notes/en/**\/*.md           (optional English variants)
 *          src/notes/et/**\/*.md           (optional Estonian variants)
 *          src/notes/de/**\/*.md           (optional German variants)
 *          src/notes/i18n.json            (short title/section labels)
 * Output:  dev/modules/wiki/zqwy/index.html        (notes landing, SPA-compatible)
 *          dev/modules/wiki/zqwy/<slug>.html       (one page per note)
 *          dev/data/wiki-notes.json        (metadata for build_search_index.mjs)
 *          dev/data/note-graph.json        (nodes/links for the graph page)
 *
 * Notes are grouped by directory path inside src/notes/ru/ and shown as a
 * collapsible tree on the landing page so folders/categories can be expanded.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeFileSafe } from "./lib/write-file-safe.mjs";
import { buildNoteGraph } from "./lib/note-graph.mjs";
import { buildNoteDictionary } from "./lib/note-dictionary.mjs";
import { expandLiveTables } from "./lib/live-tables.mjs";
import {
  NOTES_RU_DIR,
  normalizeNotes,
  walkNotes as walk,
  escapeHtml,
  parseNote,
  sectionLabel,
  noteCategory,
} from "./lib/notes-source.mjs";
import {
  NOTE_LANGUAGES,
  loadNoteTranslationIndex,
  loadNoteVariants,
  sectionTranslationKey,
  sectionPaths,
  translatedSectionLabel,
  variantFor,
} from "./lib/note-translations.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROJECT = path.resolve(HERE, "..");
// A rebuild from the dev server passes a staging directory: the generator writes there,
// and publishing to dev/ happens only after all generators succeed.
const STAGE_DIR = String(process.env.ZQWY_REBUILD_STAGE || "").trim();
const OUTPUT_ROOT = STAGE_DIR ? path.join(path.resolve(STAGE_DIR), "dev") : path.join(PROJECT, "dev");
const OUT_DIR = path.join(OUTPUT_ROOT, "modules", "wiki", "zqwy");
const META_FILE = path.join(OUTPUT_ROOT, "data", "wiki-notes.json");
const GRAPH_FILE = path.join(OUTPUT_ROOT, "data", "note-graph.json");
const DICT_FILE = path.join(OUTPUT_ROOT, "data", "wiki-dictionary.json");

function shell({ title, description, body, depth, isIndex = false, titleKey = "", descKey = "", i18n = {} }) {
  const base = "../".repeat(depth);
  // Escaped for an inline JSON block: HTML bodies can contain `<` and `</script>`.
  const i18nJson = JSON.stringify(i18n)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
  const titleAttr = titleKey ? ` data-i18n="${escapeHtml(titleKey)}"` : "";
  const descAttr = descKey ? ` data-i18n-content="${escapeHtml(descKey)}"` : "";
  // Static markup is painted before menu.js applies translations. Use the
  // same English wording as the i18n dictionary so the first frame never
  // flashes Russian (and matches the site-wide default language).
  const en = i18n.en || {};
  const label = (key, fallback) => escapeHtml(en[key] || fallback);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title${titleAttr}>${label(titleKey, `zqwy — ${title}`)}</title>
  <meta name="description"${descAttr} content="${label(descKey, description)}">
  <link rel="icon" href="${base}src/icons/favicon.ico" type="image/x-icon">
  <link rel="stylesheet" href="${base}styles/menu/menu.css">
  <link rel="stylesheet" href="${base}styles/menu/menu_logo.css">
  <link rel="stylesheet" href="${base}styles/base.css">
  <link rel="stylesheet" href="${base}styles/home.css">
  <link rel="stylesheet" href="${base}modules/wiki/styles/notes.css">
  <link rel="stylesheet" href="${base}modules/wiki/styles/note-fullscreen.css">
  <link rel="stylesheet" href="${base}modules/music/styles/player.css">
  <script>
    (function () {
      try {
        var raw = localStorage.getItem("zqwy.site.settings.v1");
        var s = raw ? JSON.parse(raw) : null;
        var theme = s && s.theme ? s.theme : "dark";
        if (theme === "system") {
          theme = window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
        }
        document.documentElement.dataset.theme = theme === "light" ? "light" : "dark";
        var palettes = ["default", "sepia", "nord", "forest", "ocean", "rose", "custom"];
        var palette = s && palettes.indexOf(s.palette) >= 0 ? s.palette : "default";
        document.documentElement.dataset.palette = palette;
        var fonts = ["system", "sans", "serif", "mono", "wide", "andika", "humanist", "rounded", "geometric", "condensed", "slab", "classic"];
        document.documentElement.dataset.font = s && fonts.indexOf(s.font) >= 0 ? s.font : "system";
        if (palette === "custom") {
          var cv = s && s.customColorVars && s.customColorVars[theme];
          if (cv) {
            var cr = document.documentElement.style;
            for (var ck in cv) {
              if (Object.prototype.hasOwnProperty.call(cv, ck)) cr.setProperty(ck, cv[ck]);
            }
          }
        }
        var language = s && s.language ? s.language : "en";
        document.documentElement.lang = ["en", "et", "de", "myv", "ru"].indexOf(language) >= 0 ? language : "en";
        if (s && s.disableAnimations) document.documentElement.dataset.motion = "off";
      } catch (e) { document.documentElement.dataset.theme = "dark"; document.documentElement.dataset.palette = "default"; }
    })();
  </script>
  <script type="application/json" id="zqwy-note-i18n">${i18nJson}</script>
</head>
<body>
  <main class="page">
    <div class="page-content notes-page">
      <div class="container menu-button-container" id="menuButtonContainer">
        <div class="menu-trigger-row">
          <a class="menu-open-button" id="menuOpenButton" href="${base}" data-back aria-label="Back" data-i18n-aria-label="back">
            <img class="menu-open-image" src="${base}src/icons/favicon.ico" alt="" aria-hidden="true">
          </a>
          <form class="site-search" id="siteSearch" role="search" aria-label="Search" data-i18n-aria-label="siteSearch">
            <label class="visually-hidden" for="siteSearchInput" data-i18n="siteSearchLabel">Site-wide search</label>
            <input class="menu-search-input" id="siteSearchInput" name="search" type="search" placeholder="Search" autocomplete="off" enterkeyhint="search" aria-keyshortcuts="Control+F Meta+F" title="Site-wide search (Ctrl+F)" data-i18n-placeholder="searchPlaceholder" data-i18n-title="searchTitle">
          </form>
        </div>
      </div>
      <header class="home-head notes-head">
        <h1 class="home-title" data-i18n="notesPageTitle">${label("notesPageTitle", "zqwy — notes")}</h1>
        <p class="home-heading" data-i18n="notesHeading">Markdown notes collected from src/notes/.</p>
${isIndex ? "" : `        <a class="notes-back" href="${base}modules/wiki/zqwy/"><span aria-hidden="true">←</span> <span data-i18n="notesBack">${label("notesBack", "Back to notes")}</span></a>\n`}      </header>
      <article class="notes-article">
${body}
      </article>
    </div>
  </main>
  <script src="${base}scripts/transition.js" type="module"></script>
  <script src="${base}scripts/menu.js" type="module"></script>
  <script src="${base}modules/wiki/scripts/note-fullscreen.js" type="module"></script>
  <script src="${base}modules/wiki/scripts/notes-layout.js" type="module"></script>
  <script src="${base}modules/music/scripts/player.js" type="module"></script>
</body>
</html>
`;
}

function buildTree(notesList) {
  const root = { name: "", path: "", folders: new Map(), notes: [] };
  for (const note of notesList) {
    const parts = note.section ? note.section.split("/") : [];
    let node = root;
    let cur = "";
    for (const part of parts) {
      cur = cur ? `${cur}/${part}` : part;
      if (!node.folders.has(part)) node.folders.set(part, { name: part, path: cur, folders: new Map(), notes: [] });
      node = node.folders.get(part);
    }
    node.notes.push(note);
  }
  return root;
}

function sortedFolders(node) {
  return [...node.folders.values()].sort((a, b) => a.name.localeCompare(b.name, "ru"));
}
function sortedNotes(node) {
  return [...node.notes].sort((a, b) =>
    b.date.localeCompare(a.date) ||
    a.title.localeCompare(b.title, "ru") ||
    a.relative.localeCompare(b.relative, "ru"));
}

const FOLDER_ICONS = {
  aesthics: "🎨",
  bio: "🧬",
  dev: "💻",
  genres: "🎭",
  job: "💼",
  linux: "🐧",
  messangers: "💬",
  music: "🎵",
  music_albums: "💿",
  notes: "📝",
  phi: "🤔",
  rhymes: "✍️",
  sound_design: "🎚️",
  tiddly: "🧷",
  updates: "🗓️",
  zemic: "📜",
};
function folderIcon(name) {
  return FOLDER_ICONS[String(name).toLowerCase()] || "📁";
}

function sectionKey(section) {
  return sectionTranslationKey(section);
}

function renderTree(node, depth = 0) {
  const pad = "  ".repeat(depth);
  let html = "";
  for (const child of sortedFolders(node)) {
    const enLabel = translatedSectionLabel(child.path, "en", translationIndex) || child.name;
    html += `${pad}<details class="notes-folder">\n`;
    html += `${pad}  <summary><span class="notes-folder-icon" aria-hidden="true">${folderIcon(child.name)}</span><span class="notes-folder-name" data-i18n="noteSection.${escapeHtml(sectionKey(child.path))}">${escapeHtml(enLabel)}</span></summary>\n`;
    html += `${pad}  <div class="notes-folder-body">\n`;
    html += renderTree(child, depth + 2);
    html += `${pad}  </div>\n`;
    html += `${pad}</details>\n`;
  }
  for (const note of sortedNotes(node)) {
    const enTitle = variantFor(note.variants, "en").title || note.title;
    html += `${pad}<a class="note-tree-link" href="./${escapeHtml(note.slug)}.html"><span class="note-tree-title" data-i18n="noteTitle.${escapeHtml(note.slug)}">${escapeHtml(enTitle)}</span><span class="note-tree-date">${escapeHtml(note.date)}</span><span class="note-tree-path">${escapeHtml(note.relative)}</span></a>\n`;
  }
  return html;
}

function flattenTree(node) {
  const out = [];
  for (const child of sortedFolders(node)) out.push(...flattenTree(child));
  out.push(...sortedNotes(node));
  return out;
}

function countFolders(node) {
  let n = node.folders.size;
  for (const child of node.folders.values()) n += countFolders(child);
  return n;
}

const normalized = normalizeNotes(NOTES_RU_DIR);
if (normalized) console.log(`Normalized notes: ${normalized} → .md`);
const translationIndex = loadNoteTranslationIndex();
const notes = walk(NOTES_RU_DIR).map((file) => ({ file, ...parseNote(file, NOTES_RU_DIR) }));
for (const note of notes) {
  note.variants = loadNoteVariants(note, translationIndex);
  note.sectionI18n = Object.fromEntries(NOTE_LANGUAGES.map((lang) => [
    lang,
    translatedSectionLabel(note.section, lang, translationIndex),
  ]));
  note.text = note.variants.ru.text;
}

const graph = buildNoteGraph(notes);
// The dictionary must see the same token stream as the TF-IDF graph: build it
// before Live Tables expand note bodies with generated links/tables.
const dictionary = buildNoteDictionary(notes);
const liveTables = expandLiveTables(notes, graph);
if (liveTables) console.log(`Live Tables: expanded tables: ${liveTables}`);

fs.mkdirSync(OUT_DIR, { recursive: true });

for (const file of fs.readdirSync(OUT_DIR)) {
  if (file.endsWith(".html") && file !== "index.html") {
    fs.rmSync(path.join(OUT_DIR, file), { force: true });
  }
}

const tree = buildTree(notes);
// The chronological blog feed puts newer notes (by created, then modified)
// first, regardless of the alphabetical order of folders in the tree.
const blogNotes = [...notes].sort((a, b) =>
  b.date.localeCompare(a.date) ||
  b.modified.localeCompare(a.modified) ||
  a.title.localeCompare(b.title, "ru") ||
  a.relative.localeCompare(b.relative, "ru"));
const folderCount = countFolders(tree);

const allI18n = {
  ru: {
    notesPageTitle: "zqwy — заметки", notesPageDesc: "Заметки zqwy в формате markdown",
    notesDictionaryLink: "словарь", notesGraphLink: "граф", notesWordGraphLink: "граф слов",
  },
  en: {
    notesPageTitle: "zqwy — notes", notesPageDesc: "ZQWY notes in markdown",
    notesDictionaryLink: "Dictionary", notesGraphLink: "Graph", notesWordGraphLink: "Word graph",
  },
  et: {
    notesPageTitle: "zqwy — märkmed", notesPageDesc: "ZQWY märkmed markdown-vormingus",
    notesDictionaryLink: "Sõnastik", notesGraphLink: "Graaf", notesWordGraphLink: "Sõnagraaf",
  },
  de: {
    notesPageTitle: "zqwy — Notizen", notesPageDesc: "ZQWY-Notizen im Markdown-Format",
    notesDictionaryLink: "Wörterbuch", notesGraphLink: "Graph", notesWordGraphLink: "Wortgraph",
  },
  myv: {
    notesPageTitle: "zqwy — сёрмадовкст", notesPageDesc: "zqwy-нень markdown сёрмадовкст",
    notesDictionaryLink: "Валкс", notesGraphLink: "граф", notesWordGraphLink: "Валтнэнь граф",
  },
};
for (const note of notes) {
  for (const sectionPath of sectionPaths(note.section)) {
    const key = sectionKey(sectionPath);
    for (const lang of NOTE_LANGUAGES) {
      allI18n[lang][`noteSection.${key}`] = translatedSectionLabel(sectionPath, lang, translationIndex);
    }
  }
  for (const lang of NOTE_LANGUAGES) {
    const variant = variantFor(note.variants, lang);
    allI18n[lang][`noteTitle.${note.slug}`] = variant.title;
    allI18n[lang][`noteDesc.${note.slug}`] = variant.description;
    allI18n[lang][`noteBody.${note.slug}`] = variant.html;
    allI18n[lang][`notePageTitle.${note.slug}`] = `zqwy — ${variant.title}`;
  }
}
function pickI18n(keys) {
  const out = { ru: {}, en: {}, et: {}, de: {}, myv: {} };
  for (const lang of NOTE_LANGUAGES) {
    for (const key of keys) {
      if (Object.prototype.hasOwnProperty.call(allI18n[lang], key)) out[lang][key] = allI18n[lang][key];
    }
  }
  return out;
}
const indexI18n = pickI18n(Object.keys(allI18n.ru));
const noteI18nKeys = (note) => [
  `noteTitle.${note.slug}`,
  `noteDesc.${note.slug}`,
  `noteBody.${note.slug}`,
  `notePageTitle.${note.slug}`,
  ...sectionPaths(note.section).map((sectionPath) => `noteSection.${sectionKey(sectionPath)}`),
];
const indentLines = (html, spaces) => html.split("\n").map((line) => `${" ".repeat(spaces)}${line}`).join("\n");

const layoutToolbarHtml = notes.length
  ? `        <div class="notes-layout-toolbar" aria-label="Notes layout">
          <div class="notes-layout-switch" role="group" aria-label="Notes layout" data-i18n-aria-label="notesLayoutLabel">
            <button type="button" class="notes-layout-btn is-active" data-notes-layout="horizontal" aria-pressed="true" title="Horizontal" data-i18n-title="notesLayoutHorizontal">
              <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><rect x="1" y="2" width="6" height="4" rx="1"/><rect x="9" y="2" width="6" height="4" rx="1"/><rect x="1" y="9" width="6" height="4" rx="1"/><rect x="9" y="9" width="6" height="4" rx="1"/></svg>
              <span data-i18n="notesLayoutHorizontal">Horizontal</span>
            </button>
            <button type="button" class="notes-layout-btn" data-notes-layout="vertical" aria-pressed="false" title="Vertical" data-i18n-title="notesLayoutVertical">
              <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><rect x="1" y="2" width="14" height="2.5" rx="1"/><rect x="3" y="6.75" width="12" height="2.5" rx="1"/><rect x="3" y="11.5" width="12" height="2.5" rx="1"/></svg>
              <span data-i18n="notesLayoutVertical">Vertical</span>
            </button>
          </div>
        </div>`
  : "";

const treeHtml = notes.length
  ? `        <nav class="notes-tree" aria-label="Notes" data-layout-toggle data-layout="horizontal">\n${renderTree(tree, 5)}        </nav>`
  : `        <p class="notes-empty" data-i18n="notesEmpty">No notes yet. Put .md files into src/notes/ru/.</p>`;

const previewsHtml = blogNotes.map((note) => {
  const preview = variantFor(note.variants, "en");
  return `          <article class="note-preview" id="note-${escapeHtml(note.slug)}">
            <header class="note-preview-head">
              <p class="note-preview-section" data-i18n="noteSection.${escapeHtml(sectionKey(note.section))}">${escapeHtml(translatedSectionLabel(note.section, "en", translationIndex) || sectionLabel(note.section))}</p>
              <p class="note-preview-date"><span class="note-preview-created">created: <time datetime="${escapeHtml(note.date)}">${escapeHtml(note.date)}</time></span> / <span class="note-preview-modified">modified: <time datetime="${escapeHtml(note.modified)}">${escapeHtml(note.modified)}</time></span></p>
            </header>
            <h2 data-i18n="noteTitle.${escapeHtml(note.slug)}">${escapeHtml(preview.title || note.title)}</h2>
            <div class="note-i18n-body" data-i18n-html="noteBody.${escapeHtml(note.slug)}">
${indentLines(preview.html || note.variants.ru.html, 10)}
            </div>
          </article>`;
}).join("\n");

const blogHeadingHtml = notes.length
  ? `        <header class="blog-head">
          <p class="home-heading blog-hint" data-i18n="blogHeading">Blog · timeline</p>
          <p class="home-heading blog-hint dim" data-i18n="blogHint">Entries are arranged by date, newest first.</p>
        </header>`
  : "";
const blogFeedHtml = previewsHtml
  ? `        <div class="blog-feed">\n${previewsHtml}\n        </div>`
  : "";

const indexBody = `${layoutToolbarHtml}
        <div class="notes-layout" data-notes-layout-root data-layout="horizontal">
          <aside class="notes-sidebar">
${treeHtml}
          </aside>
          <div class="notes-splitter" data-notes-splitter role="separator" aria-orientation="vertical" aria-label="Resize notes tree" tabindex="0"></div>
          <div class="notes-main">
${blogHeadingHtml}
${blogFeedHtml}
          </div>
        </div>`.trim();

writeFileSafe(path.join(OUT_DIR, "index.html"), shell({
  title: "notes",
  description: "ZQWY notes in markdown",
  body: indexBody,
  depth: 3,
  isIndex: true,
  titleKey: "notesPageTitle",
  descKey: "notesPageDesc",
  i18n: indexI18n,
}));

for (const note of notes) {
  const label = translatedSectionLabel(note.section, "en", translationIndex) || sectionLabel(note.section);
  const en = variantFor(note.variants, "en");
  writeFileSafe(path.join(OUT_DIR, `${note.slug}.html`), shell({
    title: en.title || note.title,
    description: en.description || variantFor(note.variants, "ru").description,
    body: `        <header class="note-header"><p class="note-section" data-i18n="noteSection.${escapeHtml(sectionKey(note.section))}">${escapeHtml(label)}</p><h2 data-i18n="noteTitle.${escapeHtml(note.slug)}">${escapeHtml(en.title || note.title)}</h2><p>${escapeHtml(note.relative)}</p></header>
        <div class="note-i18n-body" data-i18n-html="noteBody.${escapeHtml(note.slug)}">
${indentLines(en.html || note.variants.ru.html, 8)}
        </div>`,
    depth: 3,
    titleKey: `notePageTitle.${note.slug}`,
    descKey: `noteDesc.${note.slug}`,
    i18n: pickI18n(noteI18nKeys(note)),
  }));
}

fs.mkdirSync(path.dirname(META_FILE), { recursive: true });
writeFileSafe(META_FILE, `${JSON.stringify({
  generatedAt: new Date().toISOString(),
  count: notes.length,
  notes: notes.map((note) => ({
    title: note.title,
    titleI18n: Object.fromEntries(NOTE_LANGUAGES.map((lang) => [lang, variantFor(note.variants, lang).title])),
    slug: note.slug,
    path: `./modules/wiki/zqwy/${note.slug}.html`,
    section: note.section,
    sectionI18n: Object.fromEntries(NOTE_LANGUAGES.map((lang) => [lang, translatedSectionLabel(note.section, lang, translationIndex)])),
    relative: note.relative,
    status: note.status || "",
    date: note.date,
    modified: note.modified,
    text: note.text,
    textI18n: Object.fromEntries(NOTE_LANGUAGES.map((lang) => [lang, variantFor(note.variants, lang).text])),
    category: noteCategory(note.section),
    type: "note",
    keywords: [
      "zqwy",
      "заметки",
      "notes",
      "markdown",
      note.slug,
      ...note.section.split("/").filter(Boolean),
    ],
  })),
}, null, 2)}\n`);

fs.mkdirSync(path.dirname(GRAPH_FILE), { recursive: true });
writeFileSafe(GRAPH_FILE, `${JSON.stringify(graph, null, 2)}\n`);

fs.mkdirSync(path.dirname(DICT_FILE), { recursive: true });
writeFileSafe(DICT_FILE, `${JSON.stringify(dictionary)}\n`);

console.log(`Wiki notes: ${notes.length} files, ${folderCount} folders → ${path.relative(PROJECT, OUT_DIR)}`);
console.log(`Note graph: ${graph.stats.nodes} nodes, ${graph.stats.links} links → ${path.relative(PROJECT, GRAPH_FILE)}`);
console.log(`Dictionary: ${dictionary.stats.words} words, ${dictionary.stats.occurrences} occurrences; word graph: ${dictionary.graph.stats.nodes} nodes, ${dictionary.graph.stats.links} links → ${path.relative(PROJECT, DICT_FILE)}`);

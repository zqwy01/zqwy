#!/usr/bin/env node
/*
 * Pure data layer for the word dictionary and the word graph.
 *
 * The word forms come from the same tokenizer as note-graph.mjs's TF-IDF, but
 * nothing is dropped here: short words and stop words stay in the dictionary
 * with a marker, and the page can hide them with the "no stop words" option.
 * Only the graph filters them out, because they would connect every note.
 *
 *   notes[] — note metadata, stored once instead of repeated per word
 *   words[] — every unique word, its frequency, and every note it appears in
 *   graph   — bipartite graph: notes <-> shared words (same engine contract
 *             as the notes graph, so the browser reuses all graph engines)
 *
 * No DOM, no filesystem: only the parsed notes from build_wiki_notes.mjs.
 */
import { wordTokens, MIN_TOKEN_LENGTH, STOPWORDS } from "./note-graph.mjs";

const LANGUAGES = ["en", "et", "de", "myv", "ru"];
const DEFAULT_MIN_NOTE_COUNT = 2;
const NOTE_EXTRA_WORDS = 2;
const MAX_SNIPPETS = 8;
const CATEGORY_LABELS = {
  note: { ru: "Заметки", en: "Notes", et: "Märkmed", de: "Notizen", myv: "Сёрмадовкст" },
  word: { ru: "Слова", en: "Words", et: "Sõnad", de: "Wörter", myv: "Валт" },
};

function localize(map, lang, fallback) {
  return map?.[lang] || map?.ru || fallback || "";
}

function i18nOf(values, fallback = "") {
  // A plain string means "same text in every language" (words have no
  // translations of their own); an object is a real EN/ET/DE/MYV/RU map.
  if (typeof values === "string" || typeof values === "number") {
    const same = String(values);
    return Object.fromEntries(LANGUAGES.map((lang) => [lang, same]));
  }
  return Object.fromEntries(LANGUAGES.map((lang) => [lang, localize(values, lang, fallback)]));
}

function flattenText(text) {
  return String(text || "").replace(/\s+/g, " ").trim();
}

/**
 * First position of every token in one pass over the note.
 *
 * The old implementation built a RegExp per unique word and rescanned the
 * whole note for every occurrence: O(note size × unique words). On the real
 * notes tree that single function was ~90% of build_wiki_notes.mjs. Tokenizing
 * once gives the same snippets with no per-word regex work.
 */
function firstTokenPositions(flat) {
  const positions = new Map();
  for (const match of flat.matchAll(/[\p{L}\p{N}]+/gu)) {
    const word = match[0].toLowerCase();
    if (!positions.has(word)) {
      positions.set(word, { index: match.index, length: match[0].length });
    }
  }
  return positions;
}

/** Short, readable context around the first occurrence of a word in a note. */
function snippetAt(flat, positions, word) {
  const found = positions.get(word);
  if (!found) return "";
  // The old word-boundary regex included the neighbouring separator characters
  // in the match, and the snippet window was built around that match. Keep the
  // same one-character offset so existing dictionary data does not change.
  const start = Math.max(0, found.index - 1);
  const end = Math.min(flat.length, found.index + found.length + 1);
  const from = Math.max(0, start - 48);
  const to = Math.min(flat.length, end + 64);
  return `${from > 0 ? "…" : ""}${flat.slice(from, to).trim()}${to < flat.length ? "…" : ""}`;
}

function noteMeta(note) {
  return {
    id: note.slug,
    title: note.variants?.ru?.title || note.title,
    titleI18n: i18nOf(Object.fromEntries(LANGUAGES.map((lang) => [
      lang, note.variants?.[lang]?.title || note.title,
    ]))),
    path: `./modules/wiki/zqwy/${note.slug}.html`,
    section: note.section || "",
    sectionI18n: i18nOf(note.sectionI18n, note.section || ""),
  };
}

/**
 * @param {Array} notes parsed notes (slug, title, variants, section, text)
 * @param {{minNoteCount?: number}} options
 */
export function buildNoteDictionary(notes, options = {}) {
  const list = Array.isArray(notes) ? notes.filter((note) => note && note.slug) : [];
  const requested = Number(options.minNoteCount);
  const minNoteCount = Number.isFinite(requested) && requested >= 2 ? Math.floor(requested) : DEFAULT_MIN_NOTE_COUNT;

  const byWord = new Map();
  const byNoteCounts = new Map();
  let occurrences = 0;

  for (const note of list) {
    const text = String(note.text || "");
    const flat = flattenText(text);
    const positions = firstTokenPositions(flat);
    const counts = new Map();
    for (const word of wordTokens(text)) counts.set(word, (counts.get(word) || 0) + 1);
    byNoteCounts.set(note.slug, counts);

    for (const [word, count] of counts) {
      occurrences += count;
      let entry = byWord.get(word);
      if (!entry) {
        entry = { word, count: 0, noteCount: 0, notes: [] };
        byWord.set(word, entry);
      }
      entry.count += count;
      entry.noteCount += 1;
      entry.notes.push({ id: note.slug, count, snippet: snippetAt(flat, positions, word) });
    }
  }

  const words = [...byWord.values()]
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word, "ru"))
    .map((entry) => {
      // Keep the context compact: every note is listed, but only the most
      // relevant occurrences carry a snippet. The UI falls back to the note
      // section for the rest.
      const notes = entry.notes
        .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id, "ru"))
        .map((use, index) => (index < MAX_SNIPPETS ? use : { id: use.id, count: use.count, snippet: "" }));
      return {
        id: entry.word,
        word: entry.word,
        count: entry.count,
        noteCount: entry.noteCount,
        stopWord: STOPWORDS.has(entry.word),
        short: entry.word.length < MIN_TOKEN_LENGTH,
        notes,
      };
    });

  const wordById = new Map(words.map((word) => [word.word, word]));
  const isGraphWord = (word) => {
    const entry = wordById.get(word);
    return Boolean(entry && !entry.stopWord && !entry.short && entry.noteCount >= minNoteCount);
  };
  const graphWords = new Set(words.filter((word) => isGraphWord(word.word)).map((word) => word.word));
  const links = [];
  const addLink = (noteId, word, count) => {
    const entry = wordById.get(word);
    if (!entry) return;
    links.push({
      source: `n:${noteId}`,
      target: `w:${word}`,
      kind: "word",
      weight: Number(Math.min(1, count / Math.max(1, entry.count)).toFixed(3)),
      count,
    });
  };

  for (const word of graphWords) {
    for (const note of wordById.get(word).notes) addLink(note.id, word, note.count);
  }

  // Notes made only of unique words would float alone. Borrow their few most
  // frequent content words for the graph, even when a word is not shared by
  // another note — the dictionary itself still reports its real noteCount.
  const linkedNotes = new Set(links.map((link) => link.source));
  for (const note of list) {
    if (linkedNotes.has(`n:${note.slug}`)) continue;
    const counts = [...(byNoteCounts.get(note.slug) || new Map())]
      .filter(([word]) => !STOPWORDS.has(word) && word.length >= MIN_TOKEN_LENGTH)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ru"))
      .slice(0, NOTE_EXTRA_WORDS);
    for (const [word, count] of counts) {
      graphWords.add(word);
      addLink(note.slug, word, count);
    }
  }

  const noteNodes = list.map((note) => {
    const sectionI18n = i18nOf(note.sectionI18n, note.section || "");
    const category = note.section ? note.section.split("/")[0] : "";
    const categoryLabel = category.split("/").join(" / ") || "Общие";
    const text = String(note.text || "");
    return {
      id: `n:${note.slug}`,
      title: note.variants?.ru?.title || note.title,
      titleI18n: i18nOf(Object.fromEntries(LANGUAGES.map((lang) => [
        lang, note.variants?.[lang]?.title || note.title,
      ]))),
      path: `./modules/wiki/zqwy/${note.slug}.html`,
      section: note.section || "",
      sectionI18n,
      category: "note",
      categoryLabel,
      categoryLabelI18n: i18nOf(Object.fromEntries(LANGUAGES.map((lang) => [
        lang, localize(note.sectionI18n, lang, categoryLabel),
      ])), categoryLabel),
      date: note.date || "",
      chars: text.length,
      excerpt: text.slice(0, 260),
      excerptI18n: Object.fromEntries(LANGUAGES.map((lang) => [
        lang, String(note.variants?.[lang]?.text || text).slice(0, 260),
      ])),
      degree: 0,
      kind: "note",
    };
  });

  const wordNodes = [...graphWords]
    .sort((a, b) => a.localeCompare(b, "ru"))
    .map((word) => {
      const entry = wordById.get(word);
      const excerpt = entry.notes[0]?.snippet || word;
      return {
        id: `w:${word}`,
        title: word,
        titleI18n: i18nOf(word),
        path: null,
        section: "",
        sectionI18n: i18nOf(""),
        category: "word",
        categoryLabel: CATEGORY_LABELS.word.ru,
        categoryLabelI18n: i18nOf(CATEGORY_LABELS.word),
        excerpt,
        excerptI18n: i18nOf(excerpt),
        count: entry.count,
        noteCount: entry.noteCount,
        degree: 0,
        kind: "word",
      };
    });

  const degree = new Map();
  for (const node of [...noteNodes, ...wordNodes]) degree.set(node.id, 0);
  for (const link of links) {
    degree.set(link.source, (degree.get(link.source) || 0) + 1);
    degree.set(link.target, (degree.get(link.target) || 0) + 1);
  }
  for (const node of [...noteNodes, ...wordNodes]) node.degree = degree.get(node.id) || 0;
  links.sort((a, b) => a.source.localeCompare(b.source, "ru")
    || a.target.localeCompare(b.target, "ru"));

  const graph = {
    nodes: [...noteNodes, ...wordNodes],
    links,
    categories: Object.entries(CATEGORY_LABELS).map(([id, label]) => ({
      id,
      label: label.ru,
      labelI18n: i18nOf(label),
    })),
    stats: {
      nodes: noteNodes.length + wordNodes.length,
      links: links.length,
      word: links.length,
      minNoteCount,
    },
  };

  const stopWords = words.filter((word) => word.stopWord).length;
  return {
    generatedAt: new Date().toISOString(),
    tokenizer: {
      minLength: MIN_TOKEN_LENGTH,
      stopWords: STOPWORDS.size,
      source: "note.text",
      beforeLiveTables: true,
    },
    stats: {
      notes: list.length,
      words: words.length,
      occurrences,
      stopWords,
      sharedWords: words.filter((word) => word.noteCount >= 2).length,
      graphWords: graphWords.size,
    },
    notes: list.map(noteMeta),
    words,
    graph,
  };
}

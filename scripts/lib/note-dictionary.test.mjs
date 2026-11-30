import test from "node:test";
import assert from "node:assert/strict";
import { buildNoteDictionary } from "./note-dictionary.mjs";

function note(slug, title, text, section = "music/genres") {
  return {
    slug,
    title,
    text,
    rawBody: text,
    section,
    relative: `${section}/${slug}.md`,
    date: "2024-01-01",
    sectionI18n: { ru: "Жанры", en: "Genres", et: "Žanrid", de: "Genres" },
    variants: {
      ru: { title, text },
      en: { title: `${title} EN`, text },
      et: { title: `${title} ET`, text },
      de: { title: `${title} DE`, text },
    },
  };
}

test("dictionary counts unique words and every place they were used", () => {
  const data = buildNoteDictionary([
    note("ambient", "Эмбиент", "эмбиент пространство эмбиент тишина"),
    note("drone", "Дроун", "эмбиент дроун пространство"),
  ]);

  assert.equal(data.stats.notes, 2);
  assert.equal(data.stats.words, 4); // эмбиент, пространство, тишина, дроун
  assert.equal(data.stats.occurrences, 7);
  const ambient = data.words.find((entry) => entry.word === "эмбиент");
  assert.equal(ambient.count, 3);
  assert.equal(ambient.noteCount, 2);
  assert.deepEqual(ambient.notes.map((entry) => entry.id).sort(), ["ambient", "drone"]);
  assert.equal(ambient.notes.find((entry) => entry.id === "ambient").count, 2);
  const meta = data.notes.find((entry) => entry.id === "ambient");
  assert.equal(meta.titleI18n.en, "Эмбиент EN");
  assert.match(ambient.notes[0].snippet, /эмбиент/);
  assert.equal(data.words.find((entry) => entry.word === "тишина").noteCount, 1);
});

test("the word graph reuses the engine contract and links notes to words", () => {
  const data = buildNoteDictionary([
    note("ambient", "Эмбиент", "эмбиент пространство эмбиент"),
    note("drone", "Дроун", "эмбиент дроун пространство"),
  ]);
  const ids = new Set(data.graph.nodes.map((node) => node.id));
  assert.equal(ids.size, data.graph.nodes.length);
  assert.equal(ids.has("n:ambient"), true);
  assert.equal(ids.has("w:эмбиент"), true);
  assert.equal(data.graph.links.every((link) => ids.has(link.source) && ids.has(link.target)), true);
  assert.equal(data.graph.links.every((link) => link.kind === "word"), true);
  assert.equal(data.graph.categories.map((category) => category.id).join(","), "note,word");
  const ambient = data.graph.nodes.find((node) => node.id === "w:эмбиент");
  assert.equal(ambient.noteCount, 2);
  assert.equal(ambient.path, null);
  assert.equal(ambient.degree, 2);
  assert.ok(data.graph.nodes.find((node) => node.id === "n:ambient").degree >= 1);
});

test("stop words and short words are kept and marked, but stay out of the graph", () => {
  const data = buildNoteDictionary([
    note("a", "A", "это и а мираж мираж"),
    note("b", "B", "это мираж дроун"),
  ]);
  const stop = data.words.find((entry) => entry.word === "это");
  assert.equal(stop.stopWord, true);
  assert.equal(stop.count, 2);
  assert.equal(stop.noteCount, 2);
  assert.equal(data.stats.stopWords, 1);
  assert.equal(data.words.find((entry) => entry.word === "и").short, true);
  assert.equal(data.words.some((entry) => entry.word === "1234"), false);
  const graphWords = data.graph.nodes.filter((node) => node.id.startsWith("w:")).map((node) => node.title);
  assert.equal(graphWords.includes("это"), false);
  assert.equal(graphWords.includes("и"), false);
  assert.equal(graphWords.includes("мираж"), true);
});

test("output is deterministic except for the generation timestamp", () => {
  const notes = [note("a", "A", "эмбиент дроун"), note("b", "B", "дрон эмбиент")];
  const first = buildNoteDictionary(notes);
  const second = buildNoteDictionary(notes);
  assert.deepEqual(first.words, second.words);
  assert.deepEqual(first.graph.nodes, second.graph.nodes);
  assert.deepEqual(first.graph.links, second.graph.links);
});

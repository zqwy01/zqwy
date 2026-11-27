import test from "node:test";
import assert from "node:assert/strict";
import { buildGenresLiveTable, expandLiveTables } from "./live-tables.mjs";

const note = (slug, title, relative) => ({ slug, title, relative, section: "", text: "" });

test("live table links genres and notes that explicitly reference them", () => {
  const genre = note("music-genres-эмбиент", "Эмбиент", "music/genres/эмбиент.md");
  const related = note("music-заметка", "Заметка об эмбиенте", "music/заметка.md");
  const html = buildGenresLiveTable([genre, related], {
    links: [{ source: related.slug, target: genre.slug, kind: "reference" }],
  });

  assert.match(html, /<a href="\.\/music-genres-эмбиент\.html">Эмбиент<\/a>/);
  assert.match(html, /<a href="\.\/music-заметка\.html">Заметка об эмбиенте<\/a>/);
});

test("live table ignores similarity links and notes outside genres", () => {
  const genre = note("music-genres-дрон", "Дроун", "music/genres/дроун.md");
  const other = note("other", "Другое", "other.md");
  const html = buildGenresLiveTable([genre, other], {
    links: [{ source: other.slug, target: genre.slug, kind: "similar" }],
  });

  assert.match(html, /<td>—<\/td>/);
  assert.doesNotMatch(html, /Другое/);
});

test("live-table marker is expanded into the table in note variants", () => {
  const genre = note("music-genres-фонк", "Фонк", "music/genres/фонк.md");
  const query = note("music-жанры", "Музыкальные жанры", "music/жанры.md");
  query.variants = {
    ru: {
      body: "<!-- zqwy-live-table: genres -->",
      html: "<p>&lt;!-- zqwy-live-table: genres --&gt;</p>",
      text: "zqwy live table genres",
      description: "zqwy live table genres",
    },
    en: null,
    de: null,
  };
  query.text = query.variants.ru.text;

  assert.equal(expandLiveTables([query, genre], { links: [] }), 1);
  assert.match(query.variants.ru.html, /<table class="live-table">/);
  assert.match(query.variants.ru.html, /music-genres-фонк\.html/);
  assert.doesNotMatch(query.text, /zqwy-live-table/);
});

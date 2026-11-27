#!/usr/bin/env node
/*
 * Live Tables — query-based tables inside notes.
 *
 * A note containing the marker
 *
 *     <!-- zqwy-live-table: genres -->
 *
 * gets a generated HTML table at build time. The table lists every note from
 * music/genres/ and all notes that explicitly reference that genre note
 * (a `[[Genre]]` link, a `genre.md` mention, etc. — the same references the
 * note graph uses). Adding a new genre note or linking another note to a genre
 * therefore updates the table on the next build without touching the query
 * note itself.
 */
import { escapeHtml } from "./notes-source.mjs";

const GENRE_DIR = "music/genres/";
const MARKER = /<!--\s*zqwy-live-table:\s*genres\s*-->/i;
const MARKER_HTML = /<p>\s*&lt;!--\s*zqwy-live-table:\s*genres\s*--&gt;\s*<\/p>/i;

function isGenreNote(note) {
  return String(note.relative || "").replace(/\\/g, "/").startsWith(GENRE_DIR);
}

/** HTML table of genres and notes explicitly linked to each genre. */
export function buildGenresLiveTable(notes, graph) {
  const bySlug = new Map(notes.map((note) => [note.slug, note]));
  const genres = notes.filter(isGenreNote).sort((a, b) => a.title.localeCompare(b.title, "ru"));
  const related = new Map(genres.map((genre) => [genre.slug, []]));

  for (const link of graph?.links || []) {
    if (link.kind !== "reference" || !related.has(link.target)) continue;
    const source = bySlug.get(link.source);
    if (!source || isGenreNote(source)) continue;
    const bucket = related.get(link.target);
    if (!bucket.some((note) => note.slug === source.slug)) bucket.push(source);
  }

  const pageLink = (note) => `<a href="./${escapeHtml(note.slug)}.html">${escapeHtml(note.title)}</a>`;
  const rows = genres.map((genre) => {
    const links = related.get(genre.slug).map(pageLink).join(", ") || "—";
    return `      <tr><td>${pageLink(genre)}</td><td>${links}</td></tr>`;
  }).join("\n");

  return [
    '<table class="live-table">',
    "  <thead><tr><th>Жанр</th><th>Связанные заметки</th></tr></thead>",
    "  <tbody>",
    rows,
    "  </tbody>",
    "</table>",
  ].join("\n");
}

/**
 * Replace live-table markers in every variant of every note with generated
 * tables. Returns the number of expanded notes.
 */
export function expandLiveTables(notes, graph) {
  const tableHtml = buildGenresLiveTable(notes, graph);
  const tableText = notes.filter(isGenreNote).map((note) => note.title).join(" ");
  let expanded = 0;

  for (const note of notes) {
    if (!MARKER.test(note.variants?.ru?.body || "")) continue;

    for (const variant of Object.values(note.variants || {})) {
      if (!variant) continue;
      if (MARKER_HTML.test(variant.html)) {
        variant.html = variant.html.replace(MARKER_HTML, () => tableHtml);
      } else {
        // A translation without the marker still needs the same generated data.
        variant.html = `${variant.html}\n${tableHtml}`;
      }
      variant.body = variant.body.replace(MARKER, () => tableHtml);
      variant.text = variant.text.replace(MARKER, () => tableText).replace(/\s+/g, " ").trim();
      variant.description = variant.description.replace(MARKER, "").replace(/\s+/g, " ").trim();
    }

    note.text = note.variants.ru.text;
    expanded += 1;
  }

  return expanded;
}

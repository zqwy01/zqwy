import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  NOTES_RU_DIR,
  isPrivateNote,
  markdownToHtml,
  normalizeNoteDate,
  parseFrontmatter,
  parseNote,
  walkNotes,
  withFrontmatterDate,
  withFrontmatterField,
  withNoteDates,
} from "./notes-source.mjs";

test("bio/job notes are private in every language", () => {
  assert.ok(isPrivateNote(path.join(NOTES_RU_DIR, "bio", "job", "resume.md")));
  assert.ok(isPrivateNote(path.join(NOTES_RU_DIR, "bio", "job", "summary", "domix.md")));
  assert.ok(!isPrivateNote(path.join(NOTES_RU_DIR, "bio", "whoami.md")));
  assert.ok(isPrivateNote(path.join(NOTES_RU_DIR, "..", "en", "bio", "job", "resume.md")));
  assert.ok(isPrivateNote(path.join(NOTES_RU_DIR, "..", "et", "bio", "job", "resume.md")));
  assert.ok(isPrivateNote(path.join(NOTES_RU_DIR, "..", "de", "bio", "job", "resume.md")));
});

test("note walk excludes private notes for all generators", { skip: !fs.existsSync(NOTES_RU_DIR) }, () => {
  const files = walkNotes();
  assert.ok(files.length > 0);
  assert.ok(files.every((file) => !isPrivateNote(file)));
});

test("front matter pins created and modified dates", () => {
  const raw = "# Заметка\n\nТекст\n";
  const dated = withNoteDates(raw, { created: "2021-08-24", modified: "2021-08-24" });
  assert.equal(dated, "---\ncreated: 2021-08-24\nmodified: 2021-08-24\n---\n\n# Заметка\n\nТекст\n");

  const edited = withNoteDates(dated.replace("Текст", "Новый текст"), {
    created: "2026-12-23",
    modified: "2026-12-23",
  });
  assert.ok(edited.startsWith("---\ncreated: 2021-08-24\nmodified: 2026-12-23\n---\n"));
  assert.ok(edited.includes("Новый текст"));
  assert.equal(withNoteDates(dated, { created: "2026-12-23", modified: "2020-01-01" }), dated);

  const existing = "---\ntitle: История\n---\n# История\n";
  assert.equal(withFrontmatterDate(existing, "2020-08-10"),
    "---\ncreated: 2020-08-10\nmodified: 2020-08-10\ntitle: История\n---\n# История\n");
  assert.equal(withFrontmatterDate(dated, "2026-12-23"), dated);
  assert.equal(parseFrontmatter(dated).fields.created, "2021-08-24");
  assert.equal(normalizeNoteDate("20210824150004000"), "2021-08-24");
});

test("withNoteDates migrates legacy date and preserves other front matter fields", () => {
  const legacy = "---\ndate: 2020-05-06\nmodified: 2020-06-07\nsection: animals\n---\n# Старая\n";
  assert.equal(withNoteDates(legacy),
    "---\ncreated: 2020-05-06\nmodified: 2020-06-07\nsection: animals\n---\n# Старая\n");
  assert.equal(withFrontmatterField(legacy, "section", "animals/birds"),
    "---\ndate: 2020-05-06\nmodified: 2020-06-07\nsection: animals/birds\n---\n# Старая\n");
  assert.equal(withFrontmatterField("---\ncreated: 2020-05-06\nmodified: 2020-06-07\n---\n# Старая\n", "section", ""),
    "---\ncreated: 2020-05-06\nmodified: 2020-06-07\n---\n# Старая\n");
});


test("markdownToHtml renders GFM pipe tables", () => {
  const html = markdownToHtml("| Name | Value |\n|:---|---:|\n| a | 1 |\n| b | 2 |");
  assert.match(html, /<table class="md-table">/);
  assert.match(html, /<th style="text-align:left">Name<\/th>/);
  assert.match(html, /<th style="text-align:right">Value<\/th>/);
  assert.match(html, /<td style="text-align:right">1<\/td>/);
  assert.doesNotMatch(html, /<br>/);
});

test("parseNote reads both dates from front matter and excludes YAML from body", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zqwy-note-"));
  const file = path.join(dir, "example.md");
  try {
    fs.writeFileSync(file, "---\ncreated: 2020-08-10\nmodified: 2024-03-01\n---\n# Пример\n\nСодержимое\n");
    const note = parseNote(file, dir);
    assert.equal(note.date, "2020-08-10");
    assert.equal(note.modified, "2024-03-01");
    assert.equal(note.title, "Пример");
    assert.equal(note.text, "Содержимое");
    assert.ok(!note.html.includes("created:"));
    assert.ok(!note.html.includes("modified:"));
    assert.ok(!note.rawBody.includes("---"));

    fs.writeFileSync(file, "---\ndate: 2019-01-02\nmodified: 2019-02-03\n---\n# Старый\n\nТекст\n");
    const legacy = parseNote(file, dir);
    assert.equal(legacy.date, "2019-01-02");
    assert.equal(legacy.modified, "2019-02-03");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

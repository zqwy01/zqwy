import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  NOTES_RU_DIR,
  isPrivateNote,
  normalizeNoteDate,
  parseFrontmatter,
  parseNote,
  walkNotes,
  withFrontmatterDate,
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

test("note walk excludes private notes for all generators", () => {
  const files = walkNotes();
  assert.ok(files.length > 0);
  assert.ok(files.every((file) => !isPrivateNote(file)));
});

test("front matter pins creation date and refreshes modification date", () => {
  const raw = "# Заметка\n\nТекст\n";
  const dated = withNoteDates(raw, { created: "2021-08-24", modified: "2021-08-24" });
  assert.equal(dated, "---\ndate: 2021-08-24\nmodified: 2021-08-24\n---\n\n# Заметка\n\nТекст\n");

  const edited = withNoteDates(dated.replace("Текст", "Новый текст"), {
    created: "2026-12-23",
    modified: "2026-12-23",
  });
  assert.ok(edited.startsWith("---\ndate: 2021-08-24\nmodified: 2026-12-23\n---\n"));
  assert.ok(edited.includes("Новый текст"));
  assert.equal(withNoteDates(dated, { created: "2026-12-23", modified: "2020-01-01" }), dated);

  const existing = "---\ntitle: История\n---\n# История\n";
  assert.equal(withFrontmatterDate(existing, "2020-08-10"),
    "---\ndate: 2020-08-10\nmodified: 2020-08-10\ntitle: История\n---\n# История\n");
  assert.equal(withFrontmatterDate(dated, "2026-12-23"), dated);
  assert.equal(parseFrontmatter(dated).fields.date, "2021-08-24");
  assert.equal(normalizeNoteDate("20210824150004000"), "2021-08-24");
});

test("parseNote reads both dates from front matter and excludes YAML from body", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zqwy-note-"));
  const file = path.join(dir, "example.md");
  try {
    fs.writeFileSync(file, "---\ndate: 2020-08-10\nmodified: 2024-03-01\n---\n# Пример\n\nСодержимое\n");
    const note = parseNote(file, dir);
    assert.equal(note.date, "2020-08-10");
    assert.equal(note.modified, "2024-03-01");
    assert.equal(note.title, "Пример");
    assert.equal(note.text, "Содержимое");
    assert.ok(!note.html.includes("date:"));
    assert.ok(!note.html.includes("modified:"));
    assert.ok(!note.rawBody.includes("---"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

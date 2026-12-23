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

test("front matter date is pinned and never overwritten by edits", () => {
  const raw = "# Заметка\n\nТекст\n";
  const dated = withFrontmatterDate(raw, "2021-08-24");
  assert.equal(dated, "---\ndate: 2021-08-24\n---\n\n# Заметка\n\nТекст\n");
  assert.equal(withFrontmatterDate(dated, "2026-12-23"), dated);

  const existing = "---\ntitle: История\n---\n# История\n";
  assert.equal(withFrontmatterDate(existing, "2020-08-10"),
    "---\ntitle: История\ndate: 2020-08-10\n---\n# История\n");
  assert.equal(parseFrontmatter(dated).fields.date, "2021-08-24");
  assert.equal(normalizeNoteDate("20210824150004000"), "2021-08-24");
});

test("parseNote reads creation date from front matter and excludes YAML from body", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zqwy-note-"));
  const file = path.join(dir, "example.md");
  try {
    fs.writeFileSync(file, "---\ndate: 2020-08-10\n---\n# Пример\n\nСодержимое\n");
    const note = parseNote(file, dir);
    assert.equal(note.date, "2020-08-10");
    assert.equal(note.title, "Пример");
    assert.equal(note.text, "Содержимое");
    assert.ok(!note.html.includes("date:"));
    assert.ok(!note.rawBody.includes("---"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

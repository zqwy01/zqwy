import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { NOTES_RU_DIR, isPrivateNote, walkNotes } from "./notes-source.mjs";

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

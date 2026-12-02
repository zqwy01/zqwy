import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { parseNote, walkNotes, NOTES_RU_DIR } from "./notes-source.mjs";
import {
  loadNoteTranslationIndex,
  loadNoteVariants,
  parseNoteVariant,
  sectionPaths,
  sectionTranslationKey,
  translationRelativeCandidates,
  variantFor,
} from "./note-translations.mjs";

test("section helpers produce stable dictionary keys", () => {
  assert.equal(sectionTranslationKey("bio/job"), "bio-job");
  assert.equal(sectionTranslationKey(""), "general");
  assert.deepEqual(sectionPaths("bio/job"), ["", "bio", "bio/job"]);
});

test("parseNoteVariant separates front matter from searchable text and prefers translated titles", () => {
  const raw = `---\ntitle:\ndescription:\ntags:\n  - folk\n---\nAesthetics: Indie Folk;\n`;
  const parsed = parseNoteVariant(raw, { fallbackTitle: "folk", indexTitle: "Aesthetics: Indie Folk" });
  assert.equal(parsed.title, "Aesthetics: Indie Folk");
  assert.equal(parsed.description, "Aesthetics: Indie Folk;");
  assert.ok(!parsed.text.includes("---"));
  assert.ok(!parsed.text.includes("tags:"));
  assert.ok(parsed.html.includes("tags:"));
});

test("real EN/ET/DE/MYV variants exist for translated notes", () => {
  const relative = "music/effects.md";
  const note = parseNote(path.join(NOTES_RU_DIR, relative), NOTES_RU_DIR);
  const variants = loadNoteVariants(note, loadNoteTranslationIndex());
  assert.ok(variants.en, "English note variant should exist");
  assert.ok(variants.et, "Estonian note variant should exist");
  assert.ok(variants.de, "German note variant should exist");
  assert.ok("myv" in variants, "Erzya note variant key should exist");
  assert.notEqual(variants.en.title, variants.ru.title);
  assert.notEqual(variants.et.title, variants.ru.title);
  assert.notEqual(variants.de.title, variants.ru.title);
  assert.ok(variants.en.html.includes("Dynamic Processing"));
  assert.ok(variants.et.html.includes("Dünaamiline töötlus"));
  assert.ok(variants.de.html.includes("Dynamikbearbeitung"));
  assert.ok(!variants.en.html.includes("---"));
});

test("missing translations fall back to the Russian variant", () => {
  const relative = "tiddly/notes/algiz.md";
  const source = path.join(NOTES_RU_DIR, relative);
  const note = parseNote(source, NOTES_RU_DIR);
  const variants = loadNoteVariants(note, loadNoteTranslationIndex());
  assert.equal(variants.en, null);
  assert.equal(variants.et, null);
  assert.equal(variants.myv, null);
  assert.equal(variantFor(variants, "en"), variants.ru);
  assert.equal(variantFor(variants, "et"), variants.ru);
  assert.equal(variantFor(variants, "de"), variants.ru);
  assert.equal(variantFor(variants, "myv"), variants.ru);
});

test("legacy translation paths resolve after notes moved under it/", () => {
  const index = loadNoteTranslationIndex();
  for (const relative of ["it/linux/ubuntu_studio.md", "it/software/messangers/deltachat.md"]) {
    const note = parseNote(path.join(NOTES_RU_DIR, relative), NOTES_RU_DIR);
    const variants = loadNoteVariants(note, index);
    assert.ok(variants.en, `${relative}: EN variant should exist`);
    assert.ok(variants.et, `${relative}: ET variant should exist`);
    assert.ok(variants.de, `${relative}: DE variant should exist`);
    assert.ok(variants.myv, `${relative}: MYV variant should exist`);
  }
  assert.deepEqual(translationRelativeCandidates("it/software/messangers/deltachat.md"), [
    "it/software/messangers/deltachat.md",
    "software/messangers/deltachat.md",
    "messangers/deltachat.md",
  ]);
});

test("every note with an EN translation also has a full MYV translation", () => {
  const index = loadNoteTranslationIndex();
  const missing = [];
  for (const file of walkNotes(NOTES_RU_DIR)) {
    const note = parseNote(file, NOTES_RU_DIR);
    const variants = loadNoteVariants(note, index);
    if (variants.en && !variants.myv) missing.push(note.relative);
    if (variants.en && variants.myv) {
      assert.notEqual(variants.myv.title, "", `${note.relative}: MYV title should not be empty`);
    }
  }
  assert.deepEqual(missing, [], `MYV translations missing for: ${missing.join(", ")}`);
});

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { parseNote, walkNotes, NOTES_RU_DIR } from "./notes-source.mjs";

// Репозиторий приложения не содержит личных заметок: тесты на реальные .md
// запускаются только когда подключён отдельный репозиторий с данными (src/notes).
const hasNotes = fs.existsSync(NOTES_RU_DIR);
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
  assert.ok(!parsed.html.includes("tags:"));
  assert.ok(parsed.html.includes("Aesthetics: Indie Folk"));
});

test("real EN/ET/DE/MYV variants exist for translated notes", { skip: !hasNotes }, () => {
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

test("missing translations fall back to the Russian variant", { skip: !hasNotes }, () => {
  const index = loadNoteTranslationIndex();
  let note = null;
  for (const file of walkNotes(NOTES_RU_DIR)) {
    const candidate = parseNote(file, NOTES_RU_DIR);
    const variants = loadNoteVariants(candidate, index);
    if (!variants.en && !variants.et && !variants.myv) { note = candidate; break; }
  }
  assert.ok(note, "нужна RU-заметка без переводов en/et/myv");
  const variants = loadNoteVariants(note, index);
  assert.equal(variants.en, null);
  assert.equal(variants.et, null);
  assert.equal(variants.myv, null);
  assert.equal(variantFor(variants, "en"), variants.ru);
  assert.equal(variantFor(variants, "et"), variants.ru);
  assert.equal(variantFor(variants, "de"), variants.ru);
  assert.equal(variantFor(variants, "myv"), variants.ru);
});

test("legacy translation paths resolve after notes moved under it/", (t) => {
  const index = loadNoteTranslationIndex();
  // Чистая проверка: кандидаты дают старые пути для заметок, переехавших под it/.
  assert.deepEqual(translationRelativeCandidates("it/software/messangers/deltachat.md"), [
    "it/software/messangers/deltachat.md",
    "software/messangers/deltachat.md",
    "messangers/deltachat.md",
  ]);
  assert.deepEqual(translationRelativeCandidates("notes/foo.md"), ["notes/foo.md"]);

  // Реальный кейс: если есть заметка, у которой перевод найден только по legacy-пути.
  const legacyCase = [];
  for (const file of walkNotes(NOTES_RU_DIR)) {
    const note = parseNote(file, NOTES_RU_DIR);
    const candidates = translationRelativeCandidates(note.relative);
    if (candidates.length <= 1) continue;
    const variants = loadNoteVariants(note, index);
    const langs = ["en", "et", "de", "myv"].filter((lang) => variants[lang]);
    if (langs.length) legacyCase.push({ relative: note.relative, langs });
  }
  if (!legacyCase.length) {
    t.skip("нет заметок с переводами по legacy-пути (это нормально после переноса переводов)");
    return;
  }
  for (const { relative, langs } of legacyCase) {
    const note = parseNote(path.join(NOTES_RU_DIR, relative), NOTES_RU_DIR);
    const variants = loadNoteVariants(note, index);
    for (const lang of langs) {
      assert.ok(variants[lang], `${relative}: ${lang} variant should exist via legacy path`);
    }
  }
});

test("every note with an EN translation also has a full MYV translation", { skip: !hasNotes }, () => {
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

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  NOTE_LANG_DIRS,
  NOTES_DIR,
  isPrivateNote,
} from "./lib/notes-source.mjs";
import {
  PROJECT_ROOT,
  buildNoteIndex,
  injectEditor,
  legacyModulePath,
  moduleResolve,
  newNoteSpec,
  normalizeSection,
  noteFilesForDeletion,
  noteSourceFor,
  renderNotePreview,
  resolveNoteSlug,
  safeResolve,
  sharedSourcePath,
} from "./dev-server.mjs";

/** slug-ы берём из того же индекса, что и генератор: перенос папок не должен ломать тест. */
function noteIndexEntries() {
  return [...buildNoteIndex().values()];
}

function notesWithTranslation(lang) {
  return noteIndexEntries().filter((entry) => {
    const file = path.join(NOTES_DIR, lang, entry.relative);
    return fs.existsSync(file) && !isPrivateNote(file);
  });
}

function notesWithoutTranslation(lang) {
  return noteIndexEntries().filter((entry) => !fs.existsSync(path.join(NOTES_DIR, lang, entry.relative)));
}

test("safeResolve допускает только корень проекта", () => {
  assert.equal(safeResolve("/../etc/passwd"), null);
  assert.equal(safeResolve("/%2e%2e/%2e%2e/etc/passwd"), null);
  assert.equal(safeResolve("/dev/modules/wiki/zqwy/index.html"), path.join(PROJECT_ROOT, "dev/modules/wiki/zqwy/index.html"));
});

test("старые адреса модулей редиректят на /dev/modules/", () => {
  assert.equal(legacyModulePath("/dev/music/"), "/dev/modules/music/");
  assert.equal(legacyModulePath("/dev/wiki/graph/index.html"), "/dev/modules/wiki/graph/index.html");
  assert.equal(legacyModulePath("/dev/modules/wiki/graph/index.html"), null);
  assert.equal(legacyModulePath("/dev/scripts/menu.js"), null);
  assert.equal(moduleResolve("/dev/modules/wiki/graph/index.html"), "/dev/modules/wiki/graph/index.html");
  assert.equal(moduleResolve("/dev/scripts/menu.js"), "/dev/scripts/menu.js");
});

test("общие ассеты из dev/ читаются из src/", () => {
  assert.equal(sharedSourcePath("/dev/src/icons/favicon.ico"), "/src/icons/favicon.ico");
  assert.equal(sharedSourcePath("/dev/src/tracks/a.opus"), "/src/tracks/a.opus");
  assert.equal(sharedSourcePath("/dev/modules/music/"), null);
  assert.equal(moduleResolve("/dev/src/icons/favicon.ico"), "/src/icons/favicon.ico");
});

test("renderNotePreview убирает заголовок файла и рендерит markdown", () => {
  const html = renderNotePreview("# Заголовок заметки\n\n**жирный** и *курсив*");
  assert.ok(!html.includes("Заголовок заметки"));
  assert.ok(html.includes("<strong>жирный</strong>"));
  assert.ok(html.includes("<em>курсив</em>"));
});

test("редактор подхватывает только существующий перевод", () => {
  const withoutTranslation = notesWithoutTranslation("en")[0];
  assert.ok(withoutTranslation, "нужна заметка без перевода на en");
  const foundWithoutTranslation = resolveNoteSlug(withoutTranslation.slug);
  assert.equal(foundWithoutTranslation?.relative, withoutTranslation.relative);
  const missingTranslation = noteSourceFor(foundWithoutTranslation, "en");
  assert.equal(missingTranslation.lang, "ru");
  assert.equal(missingTranslation.fallback, true);
  assert.equal(missingTranslation.file, withoutTranslation.file);

  const withTranslation = notesWithTranslation("en")[0];
  assert.ok(withTranslation, "нужна заметка с переводом на en");
  const foundWithTranslation = resolveNoteSlug(withTranslation.slug);
  assert.equal(foundWithTranslation?.relative, withTranslation.relative);
  const translated = noteSourceFor(foundWithTranslation, "en");
  assert.equal(translated.lang, "en");
  assert.equal(translated.fallback, false);
  assert.equal(translated.file, path.join(NOTES_DIR, "en", withTranslation.relative));
});

test("редактор подхватывает эстонский перевод и fallback на RU", () => {
  const withTranslation = notesWithTranslation("et")[0];
  assert.ok(withTranslation, "нужна заметка с переводом на et");
  const foundWithTranslation = resolveNoteSlug(withTranslation.slug);
  const translated = noteSourceFor(foundWithTranslation, "et");
  assert.equal(translated.lang, "et");
  assert.equal(translated.fallback, false);
  assert.equal(translated.file, path.join(NOTES_DIR, "et", withTranslation.relative));

  const withoutTranslation = notesWithoutTranslation("et")[0];
  assert.ok(withoutTranslation, "нужна заметка без перевода на et");
  const foundWithoutTranslation = resolveNoteSlug(withoutTranslation.slug);
  const missingTranslation = noteSourceFor(foundWithoutTranslation, "et");
  assert.equal(missingTranslation.lang, "ru");
  assert.equal(missingTranslation.fallback, true);
});

test("редактор находит перевод по старому пути после переезда заметки в it/", async (t) => {
  const { loadNoteTranslationIndex, loadNoteVariants, translationRelativeCandidates } =
    await import("./lib/note-translations.mjs");
  const index = loadNoteTranslationIndex();
  let legacy = null;
  for (const entry of noteIndexEntries()) {
    const candidates = translationRelativeCandidates(entry.relative);
    if (candidates.length <= 1) continue;
    const variants = loadNoteVariants(entry, index);
    const lang = ["en", "et", "de", "myv"].find((name) => variants[name]);
    if (!lang) continue;
    legacy = { entry, lang, file: path.join(NOTES_DIR, lang, candidates.find((c) => fs.existsSync(path.join(NOTES_DIR, lang, c)))) };
    break;
  }
  if (!legacy) {
    t.skip("нет заметок с переводами по legacy-пути (это нормально после переноса переводов)");
    return;
  }
  const found = resolveNoteSlug(legacy.entry.slug);
  assert.ok(found, `нужна заметка ${legacy.entry.relative}`);
  const translated = noteSourceFor(found, legacy.lang);
  assert.equal(translated.lang, legacy.lang);
  assert.equal(translated.fallback, false);
  assert.ok(translated.file.endsWith(path.join(legacy.lang, path.basename(legacy.file))), "должен открыться существующий legacy-перевод");

  const deletion = noteFilesForDeletion(found);
  assert.ok(deletion.files.includes(translated.file), "старый путь перевода должен удаляться вместе с заметкой");
  assert.ok(deletion.files.includes(found.file), "RU-исходник должен попасть в удаление");
});

test("теги редактора внедряются один раз", () => {
  const html = "<html><head></head><body><p>x</p></body></html>";
  const injected = injectEditor(html);
  assert.ok(injected.includes("/__dev/notes-editor.js"));
  assert.ok(injected.includes("/__dev/notes-editor.css"));
  assert.equal(injectEditor(injected), injected);
});

test("раздел новой заметки очищается от «..» и абсолютных путей", () => {
  assert.equal(normalizeSection("../../etc"), "etc");
  assert.equal(normalizeSection("animals/birds"), "animals/birds");
  assert.equal(normalizeSection("a\\b"), "a/b");
});

test("spec новой заметки совпадает со slug генератора", () => {
  const spec = newNoteSpec({ section: "animals/birds", title: "Тестовая заметка", text: "**тело**" });
  assert.ok(spec);
  assert.equal(spec.relative, "animals/birds/тестовая-заметка.md");
  assert.equal(spec.slug, "animals-birds-тестовая-заметка");
  assert.equal(spec.content, "# Тестовая заметка\n\n**тело**\n");
  assert.equal(newNoteSpec({ title: "   " }), null);
});

test("удаление собирает RU-исходник и существующие переводы", () => {
  const entry = notesWithTranslation("en")[0];
  assert.ok(entry, "нужна заметка с переводом на en");
  const resolved = resolveNoteSlug(entry.slug);
  assert.equal(resolved?.relative, entry.relative);
  const { files, page } = noteFilesForDeletion(resolved);
  for (const lang of NOTE_LANG_DIRS) {
    const file = path.join(NOTES_DIR, lang, entry.relative);
    if (isPrivateNote(file)) continue;
    assert.ok(files.includes(file), `исходник ${lang} должен попасть в удаление`);
  }
  assert.equal(page, path.join(PROJECT_ROOT, "dev", "modules", "wiki", "zqwy", `${entry.slug}.html`));
});

import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {
  PROJECT_ROOT,
  injectEditor,
  noteSourceFor,
  renderNotePreview,
  resolveNoteSlug,
  safeResolve,
} from "./dev-server.mjs";

test("safeResolve допускает только корень проекта", () => {
  assert.equal(safeResolve("/../etc/passwd"), null);
  assert.equal(safeResolve("/%2e%2e/%2e%2e/etc/passwd"), null);
  assert.equal(safeResolve("/dev/wiki/zqwy/index.html"), path.join(PROJECT_ROOT, "dev/wiki/zqwy/index.html"));
});

test("renderNotePreview убирает заголовок файла и рендерит markdown", () => {
  const html = renderNotePreview("# Заголовок заметки\n\n**жирный** и *курсив*");
  assert.ok(!html.includes("Заголовок заметки"));
  assert.ok(html.includes("<strong>жирный</strong>"));
  assert.ok(html.includes("<em>курсив</em>"));
});

test("редактор подхватывает только существующий перевод", () => {
  const opencode = resolveNoteSlug("dev-opencode");
  assert.ok(opencode, "slug из генератора должен находиться");
  const missingTranslation = noteSourceFor(opencode, "en");
  assert.equal(missingTranslation.lang, "ru");
  assert.equal(missingTranslation.fallback, true);

  const folk = resolveNoteSlug("aesthics-folk");
  assert.ok(folk);
  const translated = noteSourceFor(folk, "en");
  assert.equal(translated.lang, "en");
  assert.equal(translated.fallback, false);
});

test("теги редактора внедряются один раз", () => {
  const html = "<html><head></head><body><p>x</p></body></html>";
  const injected = injectEditor(html);
  assert.ok(injected.includes("/__dev/notes-editor.js"));
  assert.ok(injected.includes("/__dev/notes-editor.css"));
  assert.equal(injectEditor(injected), injected);
});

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
  authorizeWrite,
  buildNoteIndex,
  createServer,
  injectEditor,
  isLoopbackAddress,
  isLoopbackHost,
  isLoopbackHostName,
  isPrivateAddress,
  legacyModulePath,
  moduleResolve,
  newNoteSpec,
  normalizeSection,
  noteFilesForDeletion,
  noteSourceFor,
  renderNotePreview,
  resolveDevServerConfig,
  resolveNoteSlug,
  safeResolve,
  sharedSourcePath,
} from "./dev-server.mjs";

/** slug-ы берём из того же индекса, что и генератор: перенос папок не должен ломать тест. */
function noteIndexEntries() {
  return [...buildNoteIndex().values()];
}

// Тесты на реальные заметки запускаются только при подключённом репозитории
// данных (src/notes); в чистом репозитории приложения их нет.
const hasNotes = noteIndexEntries().length > 0;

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

test("renderNotePreview рендерит markdown вместе с заголовками", () => {
  const html = renderNotePreview("# привет");
  assert.ok(html.includes("<h2>привет</h2>"), "первый #-заголовок не должен вырезаться");

  const full = renderNotePreview("# Заголовок заметки\n\n**жирный** и *курсив*");
  assert.ok(full.includes("<h2>Заголовок заметки</h2>"));
  assert.ok(full.includes("<strong>жирный</strong>"));
  assert.ok(full.includes("<em>курсив</em>"));
});

test("редактор подхватывает только существующий перевод", { skip: !hasNotes }, () => {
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

test("редактор подхватывает эстонский перевод и fallback на RU", { skip: !hasNotes }, () => {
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

test("spec новой заметки совпадает со slug генератора и содержит section и обе даты", () => {
  const spec = newNoteSpec({ section: "animals/birds", title: "Тестовая заметка", text: "**тело**" });
  assert.ok(spec);
  assert.equal(spec.relative, "animals/birds/тестовая-заметка.md");
  assert.equal(spec.slug, "animals-birds-тестовая-заметка");
  assert.match(spec.content, /^---\ncreated: \d{4}-\d{2}-\d{2}\nmodified: \d{4}-\d{2}-\d{2}\nsection: animals\/birds\n---\n\n# Тестовая заметка\n\n\*\*тело\*\*\n$/);
  assert.equal(newNoteSpec({ title: "   " }), null);
});

test("spec новой заметки уважает вручную выбранную дату и front matter из textarea", () => {
  const spec = newNoteSpec({
    section: "animals",
    title: "Ручная дата",
    created: "2020-05-06",
    text: "---\ncreated: 2020-05-06\nmodified: 2020-05-06\nsection: animals\n---\n\n# Ручная дата\n\nТекст",
  });
  assert.ok(spec);
  assert.equal(spec.created, "2020-05-06");
  assert.match(spec.content, /^---\ncreated: 2020-05-06\nmodified: 2020-05-06\nsection: animals\n---\n\n# Ручная дата\n\nТекст\n$/);
});

test("предпросмотр не показывает front matter заметки", () => {
  const html = renderNotePreview("---\ncreated: 2024-01-02\nmodified: 2024-01-02\ntitle: Тест\n---\n# Заголовок\n\nТекст");
  assert.ok(html.includes("<h2>Заголовок</h2>"));
  assert.ok(html.includes("Текст"));
  assert.ok(!html.includes("created:"));
  assert.ok(!html.includes("---"));
});

test("удаление собирает RU-исходник и существующие переводы", { skip: !hasNotes }, () => {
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

/* ---------- Сетевая безопасность dev-сервера ---------- */

const TEST_TOKEN = "test-write-token-0123456789abcdef";
const WRITE_CONFIG = {
  host: "127.0.0.1",
  port: 0,
  network: false,
  writeEnabled: true,
  writeToken: TEST_TOKEN,
  trustProxy: false,
};

function startTestServer(config, options = {}) {
  const server = createServer({ config, ...options });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}

async function stopTestServer(server) {
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
}

async function postJson(port, pathname, { body = {}, headers = {} } = {}) {
  return fetch(`http://127.0.0.1:${port}${pathname}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

test("dev-сервер по умолчанию слушает только localhost и не включает запись", () => {
  const config = resolveDevServerConfig({});
  assert.equal(config.host, "127.0.0.1");
  assert.equal(config.network, false);
  assert.equal(config.writeEnabled, false);
  assert.equal(config.writeToken, "");

  assert.throws(
    () => resolveDevServerConfig({ HOST: "0.0.0.0" }),
    /DEV_ALLOW_NETWORK=1/,
    "сетевой bind без явного разрешения должен падать",
  );
  const network = resolveDevServerConfig({ HOST: "0.0.0.0", DEV_ALLOW_NETWORK: "1" });
  assert.equal(network.network, true);
  assert.equal(network.writeEnabled, false, "сеть сама по себе не включает запись");

  const write = resolveDevServerConfig({ DEV_ALLOW_WRITE: "1", DEV_WRITE_TOKEN: TEST_TOKEN });
  assert.equal(write.writeEnabled, true);
  assert.equal(write.writeToken, TEST_TOKEN);
  assert.throws(
    () => resolveDevServerConfig({ DEV_ALLOW_WRITE: "1", DEV_WRITE_TOKEN: "short" }),
    /16 символов/,
  );
});

test("адреса и Host различают localhost, Docker-прокси и внешний клиент", () => {
  assert.equal(isLoopbackHost("127.0.0.1"), true);
  assert.equal(isLoopbackHost("localhost"), true);
  assert.equal(isLoopbackHost("::1"), true);
  assert.equal(isLoopbackHost("0.0.0.0"), false);
  assert.equal(isLoopbackAddress("::ffff:127.0.0.1"), true);
  assert.equal(isLoopbackAddress("203.0.113.5"), false);
  assert.equal(isPrivateAddress("172.17.0.1"), true);
  assert.equal(isPrivateAddress("203.0.113.5"), false);
  assert.equal(isLoopbackHostName("localhost:3001"), true);
  assert.equal(isLoopbackHostName("127.0.0.1:3001"), true);
  assert.equal(isLoopbackHostName("192.168.1.10:3001"), false);
});

test("authorizeWrite запрещает внешний адрес и cross-origin даже с токеном", () => {
  const localHeaders = {
    host: "localhost:8080",
    origin: "http://localhost:8080",
    "x-zqwy-dev-token": TEST_TOKEN,
  };
  const local = { socket: { remoteAddress: "127.0.0.1" }, headers: localHeaders };
  assert.equal(authorizeWrite(local, WRITE_CONFIG).ok, true);

  const directLocal = {
    socket: { remoteAddress: "127.0.0.1" },
    headers: { host: "localhost:8080", "x-zqwy-dev-token": TEST_TOKEN },
  };
  assert.equal(
    authorizeWrite(directLocal, WRITE_CONFIG).ok,
    true,
    "прямой localhost-запрос без Origin должен проходить при верном токене",
  );

  const noToken = { socket: { remoteAddress: "127.0.0.1" }, headers: { host: "localhost:8080" } };
  assert.equal(authorizeWrite(noToken, WRITE_CONFIG).status, 401);

  const external = {
    socket: { remoteAddress: "203.0.113.5" },
    headers: localHeaders,
  };
  assert.equal(authorizeWrite(external, WRITE_CONFIG).status, 403);

  const crossOrigin = {
    socket: { remoteAddress: "127.0.0.1" },
    headers: { ...localHeaders, origin: "http://evil.example" },
  };
  assert.equal(authorizeWrite(crossOrigin, WRITE_CONFIG).status, 403);

  const crossSite = {
    socket: { remoteAddress: "127.0.0.1" },
    headers: { host: "localhost:8080", "sec-fetch-site": "cross-site", "x-zqwy-dev-token": TEST_TOKEN },
  };
  assert.equal(authorizeWrite(crossSite, WRITE_CONFIG).status, 403);
});

test("Docker-шлюз считается локальным только при явном DEV_TRUST_PROXY", () => {
  const dockerRequest = {
    socket: { remoteAddress: "172.17.0.1" },
    headers: {
      host: "localhost:3001",
      origin: "http://localhost:3001",
      "x-zqwy-dev-token": TEST_TOKEN,
    },
  };
  assert.equal(authorizeWrite(dockerRequest, { ...WRITE_CONFIG, trustProxy: true }).ok, true);
  assert.equal(authorizeWrite(dockerRequest, { ...WRITE_CONFIG, trustProxy: false }).status, 403);
  const lanHost = { ...dockerRequest, headers: { ...dockerRequest.headers, host: "192.168.1.10:3001" } };
  assert.equal(authorizeWrite(lanHost, { ...WRITE_CONFIG, trustProxy: true }).status, 403);
});

test("HTTP: прямые write-запросы без токена и с чужим Origin получают 401/403", async (t) => {
  const { server, port } = await startTestServer(WRITE_CONFIG);
  t.after(() => stopTestServer(server));
  const payload = { slug: "unknown-note", relative: "unknown-note.md" };

  let response = await postJson(port, "/__dev/api/note/delete", { body: payload });
  assert.equal(response.status, 401, "прямой запрос без токена должен быть отклонён");

  response = await postJson(port, "/__dev/api/note/delete", {
    body: payload,
    headers: { "X-Zqwy-Dev-Token": "wrong-token-0123456789" },
  });
  assert.equal(response.status, 401, "неверный токен должен быть отклонён");

  response = await postJson(port, "/__dev/api/note/delete", {
    body: payload,
    headers: { Origin: "http://evil.example", "X-Zqwy-Dev-Token": TEST_TOKEN },
  });
  assert.equal(response.status, 403, "cross-origin запрос с токеном должен быть отклонён");

  response = await postJson(port, "/__dev/api/note/delete", {
    body: payload,
    headers: { "X-Zqwy-Dev-Token": TEST_TOKEN },
  });
  assert.equal(response.status, 400, "прямой localhost-запрос с токеном проходит проверку");

  response = await postJson(port, "/__dev/api/note/delete", {
    body: payload,
    headers: { Origin: `http://127.0.0.1:${port}`, "X-Zqwy-Dev-Token": TEST_TOKEN },
  });
  assert.equal(response.status, 400, "same-origin запрос с токеном проходит проверку и падает на данных");
});

test("HTTP: write API выключен по умолчанию, а preview доступен без токена", async (t) => {
  const { server, port } = await startTestServer({
    ...WRITE_CONFIG,
    writeEnabled: false,
    writeToken: "",
  });
  t.after(() => stopTestServer(server));

  let response = await postJson(port, "/__dev/api/note/delete", {
    body: { slug: "x", relative: "x.md" },
    headers: { "X-Zqwy-Dev-Token": TEST_TOKEN },
  });
  assert.equal(response.status, 403, "выключенная запись не должна приниматься даже с токеном");

  response = await postJson(port, "/__dev/api/preview", { body: { text: "# привет\n\n**локально**" } });
  assert.equal(response.status, 200);
  const preview = await response.json();
  assert.ok(preview.html.includes("<h2>привет</h2>"), "заголовок # привет должен попадать в preview");
  assert.ok(preview.html.includes("<strong>локально</strong>"));

  response = await fetch(`http://127.0.0.1:${port}/__dev/api/sections`, { cache: "no-store" });
  assert.equal(response.status, 200, "чтение разделов не требует токена");
});

test("в HTML редактора токен попадает только при включённой записи", () => {
  const html = "<html><head></head><body><p>x</p></body></html>";
  const writable = injectEditor(html, { writeEnabled: true, writeToken: TEST_TOKEN });
  assert.ok(writable.includes("window.__ZQWY_DEV__"));
  assert.ok(writable.includes(TEST_TOKEN));

  const readonly = injectEditor(html, { writeEnabled: false, writeToken: TEST_TOKEN });
  assert.ok(readonly.includes('"writeEnabled":false'));
  assert.ok(!readonly.includes(TEST_TOKEN), "read-only страница не должна получать токен");
});

/* ---------- Единый статус сохранения и пересборки ---------- */

function existingNotePayload() {
  const entry = noteIndexEntries()[0];
  assert.ok(entry, "нужна хотя бы одна заметка для проверки write API");
  return {
    slug: entry.slug,
    relative: entry.relative,
    lang: "ru",
    text: fs.readFileSync(entry.file, "utf8"),
  };
}

test("HTTP: успешная запись возвращает общий статус пересборки", { skip: !hasNotes }, async (t) => {
  const calls = [];
  const rebuildManager = {
    async request(reason) {
      calls.push(reason);
      return {
        ok: true,
        status: "published",
        version: "abc123",
        versionShort: "abc123",
        revision: 7,
        attempts: 1,
        generatedAt: "2026-12-15T00:00:00.000Z",
        durationMs: 12,
        stages: [],
      };
    },
  };
  const { server, port } = await startTestServer(WRITE_CONFIG, { rebuildManager });
  t.after(() => stopTestServer(server));

  const response = await postJson(port, "/__dev/api/note", {
    body: existingNotePayload(),
    headers: { "X-Zqwy-Dev-Token": TEST_TOKEN },
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.ok, true);
  assert.equal(data.saved, true);
  assert.equal(data.regenerated, true);
  assert.equal(data.status, "published");
  assert.equal(data.rebuild.version, "abc123");
  assert.deepEqual(calls, ["update"]);
});

test("HTTP: правка заметки сохраняет created и обновляет modified", { skip: !hasNotes }, async (t) => {
  const entry = noteIndexEntries()[0];
  const { server, port } = await startTestServer(WRITE_CONFIG, {
    rebuildManager: { async request() { return { ok: true, status: "published" }; } },
  });
  t.after(() => stopTestServer(server));

  const original = fs.readFileSync(entry.file, "utf8");
  t.after(() => fs.writeFileSync(entry.file, original));
  const today = new Date().toISOString().slice(0, 10);
  const edited = `# ${entry.title}\n\nПравка без front matter\n`;
  const response = await postJson(port, "/__dev/api/note", {
    body: { slug: entry.slug, relative: entry.relative, lang: "ru", text: edited },
    headers: { "X-Zqwy-Dev-Token": TEST_TOKEN },
  });
  assert.equal(response.status, 200);
  const saved = fs.readFileSync(entry.file, "utf8");
  assert.match(saved, new RegExp(`^---\\ncreated: ${entry.date}\\nmodified: ${today}\\n---\\n`));
  assert.ok(saved.includes("Правка без front matter"));

  const loaded = await fetch(`http://127.0.0.1:${port}/__dev/api/note?slug=${encodeURIComponent(entry.slug)}&lang=ru`);
  assert.equal(loaded.status, 200);
  const note = await loaded.json();
  assert.equal(note.created, entry.date);
  assert.equal(note.date, entry.date);
  assert.equal(note.modified, today);
});

test("HTTP: правка заметки уважает вручную выставленную дату в front matter", { skip: !hasNotes }, async (t) => {
  const entry = noteIndexEntries()[0];
  const { server, port } = await startTestServer(WRITE_CONFIG, {
    rebuildManager: { async request() { return { ok: true, status: "published" }; } },
  });
  t.after(() => stopTestServer(server));

  const original = fs.readFileSync(entry.file, "utf8");
  t.after(() => fs.writeFileSync(entry.file, original));
  const edited = `---\ncreated: 2019-03-04\nmodified: 2019-04-05\n---\n# ${entry.title}\n\nРучная дата\n`;
  const response = await postJson(port, "/__dev/api/note", {
    body: { slug: entry.slug, relative: entry.relative, lang: "ru", text: edited },
    headers: { "X-Zqwy-Dev-Token": TEST_TOKEN },
  });
  assert.equal(response.status, 200);
  const saved = fs.readFileSync(entry.file, "utf8");
  assert.match(saved, /^---\ncreated: 2019-03-04\nmodified: 2019-04-05\n---\n/);
  assert.ok(saved.includes("Ручная дата"));
});

test("HTTP: keepModified сохраняет вручную выбранную дату изменения", { skip: !hasNotes }, async (t) => {
  const entry = noteIndexEntries()[0];
  const { server, port } = await startTestServer(WRITE_CONFIG, {
    rebuildManager: { async request() { return { ok: true, status: "published" }; } },
  });
  t.after(() => stopTestServer(server));

  const original = fs.readFileSync(entry.file, "utf8");
  t.after(() => fs.writeFileSync(entry.file, original));
  const edited = `---\ncreated: 2021-02-03\nmodified: 2022-04-05\n---\n# ${entry.title}\n\nПравка с сохранением даты\n`;
  const response = await postJson(port, "/__dev/api/note", {
    body: {
      slug: entry.slug,
      relative: entry.relative,
      lang: "ru",
      text: edited,
      keepModified: true,
    },
    headers: { "X-Zqwy-Dev-Token": TEST_TOKEN },
  });
  assert.equal(response.status, 200);
  assert.match(fs.readFileSync(entry.file, "utf8"), /^---\ncreated: 2021-02-03\nmodified: 2022-04-05\n---\n/);
});

test("HTTP: падение пересборки возвращает сохранение и понятную ошибку", { skip: !hasNotes }, async (t) => {
  const failure = new Error("Генератор notes+graph завершился с ошибкой: тест");
  failure.rebuild = { ok: false, status: "failed", stage: "notes+graph", error: failure.message };
  const rebuildManager = {
    async request() {
      throw failure;
    },
  };
  const { server, port } = await startTestServer(WRITE_CONFIG, { rebuildManager });
  t.after(() => stopTestServer(server));

  const response = await postJson(port, "/__dev/api/note", {
    body: existingNotePayload(),
    headers: { "X-Zqwy-Dev-Token": TEST_TOKEN },
  });
  assert.equal(response.status, 500);
  const data = await response.json();
  assert.equal(data.ok, false);
  assert.equal(data.saved, true, "исходник записан, но публикация не состоялась");
  assert.equal(data.regenerated, false);
  assert.equal(data.status, "failed");
  assert.match(data.error, /notes\+graph/);
  assert.equal(data.rebuild.stage, "notes+graph");
});

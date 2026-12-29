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

/** Take slugs from the same index as the generator: moving folders must not break the test. */
function noteIndexEntries() {
  return [...buildNoteIndex().values()];
}

// Tests on real notes run only when the data repository (src/notes) is
// attached; a standalone app repository does not contain them.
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

test("safeResolve only allows paths inside the project root", () => {
  assert.equal(safeResolve("/../etc/passwd"), null);
  assert.equal(safeResolve("/%2e%2e/%2e%2e/etc/passwd"), null);
  assert.equal(safeResolve("/dev/modules/wiki/zqwy/index.html"), path.join(PROJECT_ROOT, "dev/modules/wiki/zqwy/index.html"));
});

test("legacy module paths redirect to /dev/modules/", () => {
  assert.equal(legacyModulePath("/dev/music/"), "/dev/modules/music/");
  assert.equal(legacyModulePath("/dev/wiki/graph/index.html"), "/dev/modules/wiki/graph/index.html");
  assert.equal(legacyModulePath("/dev/modules/wiki/graph/index.html"), null);
  assert.equal(legacyModulePath("/dev/scripts/menu.js"), null);
  assert.equal(moduleResolve("/dev/modules/wiki/graph/index.html"), "/dev/modules/wiki/graph/index.html");
  assert.equal(moduleResolve("/dev/scripts/menu.js"), "/dev/scripts/menu.js");
});

test("shared assets under dev/ are read from src/", () => {
  assert.equal(sharedSourcePath("/dev/src/icons/favicon.ico"), "/src/icons/favicon.ico");
  assert.equal(sharedSourcePath("/dev/src/tracks/a.opus"), "/src/tracks/a.opus");
  assert.equal(sharedSourcePath("/dev/modules/music/"), null);
  assert.equal(moduleResolve("/dev/src/icons/favicon.ico"), "/src/icons/favicon.ico");
});

test("renderNotePreview renders markdown including headings", () => {
  const html = renderNotePreview("# привет");
  assert.ok(html.includes("<h2>привет</h2>"), "the first #-heading must not be stripped");

  const full = renderNotePreview("# Заголовок заметки\n\n**жирный** и *курсив*");
  assert.ok(full.includes("<h2>Заголовок заметки</h2>"));
  assert.ok(full.includes("<strong>жирный</strong>"));
  assert.ok(full.includes("<em>курсив</em>"));
});

test("the editor picks up only an existing translation", { skip: !hasNotes }, () => {
  const withoutTranslation = notesWithoutTranslation("en")[0];
  assert.ok(withoutTranslation, "need a note without an en translation");
  const foundWithoutTranslation = resolveNoteSlug(withoutTranslation.slug);
  assert.equal(foundWithoutTranslation?.relative, withoutTranslation.relative);
  const missingTranslation = noteSourceFor(foundWithoutTranslation, "en");
  assert.equal(missingTranslation.lang, "ru");
  assert.equal(missingTranslation.fallback, true);
  assert.equal(missingTranslation.file, withoutTranslation.file);

  const withTranslation = notesWithTranslation("en")[0];
  assert.ok(withTranslation, "need a note with an en translation");
  const foundWithTranslation = resolveNoteSlug(withTranslation.slug);
  assert.equal(foundWithTranslation?.relative, withTranslation.relative);
  const translated = noteSourceFor(foundWithTranslation, "en");
  assert.equal(translated.lang, "en");
  assert.equal(translated.fallback, false);
  assert.equal(translated.file, path.join(NOTES_DIR, "en", withTranslation.relative));
});

test("the editor picks up an Estonian translation and falls back to RU", { skip: !hasNotes }, () => {
  const withTranslation = notesWithTranslation("et")[0];
  assert.ok(withTranslation, "need a note with an et translation");
  const foundWithTranslation = resolveNoteSlug(withTranslation.slug);
  const translated = noteSourceFor(foundWithTranslation, "et");
  assert.equal(translated.lang, "et");
  assert.equal(translated.fallback, false);
  assert.equal(translated.file, path.join(NOTES_DIR, "et", withTranslation.relative));

  const withoutTranslation = notesWithoutTranslation("et")[0];
  assert.ok(withoutTranslation, "need a note without an et translation");
  const foundWithoutTranslation = resolveNoteSlug(withoutTranslation.slug);
  const missingTranslation = noteSourceFor(foundWithoutTranslation, "et");
  assert.equal(missingTranslation.lang, "ru");
  assert.equal(missingTranslation.fallback, true);
});

test("the editor finds a translation at its legacy path after a note moved under it/", async (t) => {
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
    t.skip("no notes with translations at legacy paths (expected after translations were moved)");
    return;
  }
  const found = resolveNoteSlug(legacy.entry.slug);
  assert.ok(found, `need note ${legacy.entry.relative}`);
  const translated = noteSourceFor(found, legacy.lang);
  assert.equal(translated.lang, legacy.lang);
  assert.equal(translated.fallback, false);
  assert.ok(translated.file.endsWith(path.join(legacy.lang, path.basename(legacy.file))), "an existing legacy translation must be opened");

  const deletion = noteFilesForDeletion(found);
  assert.ok(deletion.files.includes(translated.file), "the legacy translation path must be deleted with the note");
  assert.ok(deletion.files.includes(found.file), "the RU source must be included in deletion");
});

test("editor tags are injected only once", () => {
  const html = "<html><head></head><body><p>x</p></body></html>";
  const injected = injectEditor(html);
  assert.ok(injected.includes("/__dev/notes-editor.js"));
  assert.ok(injected.includes("/__dev/notes-editor.css"));
  assert.equal(injectEditor(injected), injected);
});

test("a new note's section is sanitized against '..' and absolute paths", () => {
  assert.equal(normalizeSection("../../etc"), "etc");
  assert.equal(normalizeSection("animals/birds"), "animals/birds");
  assert.equal(normalizeSection("a\\b"), "a/b");
});

test("a new note's spec matches the generator slug and includes section and both dates", () => {
  const spec = newNoteSpec({ section: "animals/birds", title: "Тестовая заметка", text: "**тело**" });
  assert.ok(spec);
  assert.equal(spec.relative, "animals/birds/тестовая-заметка.md");
  assert.equal(spec.slug, "animals-birds-тестовая-заметка");
  assert.match(spec.content, /^---\ncreated: \d{4}-\d{2}-\d{2}\nmodified: \d{4}-\d{2}-\d{2}\nsection: animals\/birds\n---\n\n# Тестовая заметка\n\n\*\*тело\*\*\n$/);
  assert.equal(newNoteSpec({ title: "   " }), null);
});

test("a new note's spec respects a manually chosen date and front matter from the textarea", () => {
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

test("preview does not show note front matter", () => {
  const html = renderNotePreview("---\ncreated: 2024-01-02\nmodified: 2024-01-02\ntitle: Тест\n---\n# Заголовок\n\nТекст");
  assert.ok(html.includes("<h2>Заголовок</h2>"));
  assert.ok(html.includes("Текст"));
  assert.ok(!html.includes("created:"));
  assert.ok(!html.includes("---"));
});

test("deletion collects the RU source and existing translations", { skip: !hasNotes }, () => {
  const entry = notesWithTranslation("en")[0];
  assert.ok(entry, "need a note with an en translation");
  const resolved = resolveNoteSlug(entry.slug);
  assert.equal(resolved?.relative, entry.relative);
  const { files, page } = noteFilesForDeletion(resolved);
  for (const lang of NOTE_LANG_DIRS) {
    const file = path.join(NOTES_DIR, lang, entry.relative);
    if (isPrivateNote(file)) continue;
    assert.ok(files.includes(file), `the ${lang} source must be included in deletion`);
  }
  assert.equal(page, path.join(PROJECT_ROOT, "dev", "modules", "wiki", "zqwy", `${entry.slug}.html`));
});

/* ---------- Dev server network security ---------- */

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

test("dev server listens only on localhost by default and does not enable writing", () => {
  const config = resolveDevServerConfig({});
  assert.equal(config.host, "127.0.0.1");
  assert.equal(config.network, false);
  assert.equal(config.writeEnabled, false);
  assert.equal(config.writeToken, "");

  assert.throws(
    () => resolveDevServerConfig({ HOST: "0.0.0.0" }),
    /DEV_ALLOW_NETWORK=1/,
    "a network bind without explicit permission must fail",
  );
  const network = resolveDevServerConfig({ HOST: "0.0.0.0", DEV_ALLOW_NETWORK: "1" });
  assert.equal(network.network, true);
  assert.equal(network.writeEnabled, false, "enabling network access does not enable writing by itself");

  const write = resolveDevServerConfig({ DEV_ALLOW_WRITE: "1", DEV_WRITE_TOKEN: TEST_TOKEN });
  assert.equal(write.writeEnabled, true);
  assert.equal(write.writeToken, TEST_TOKEN);
  assert.throws(
    () => resolveDevServerConfig({ DEV_ALLOW_WRITE: "1", DEV_WRITE_TOKEN: "short" }),
    /16 символов/,
  );
});

test("address and Host checks distinguish localhost, the Docker proxy, and an external client", () => {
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

test("authorizeWrite rejects external addresses and cross-origin even with a valid token", () => {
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
    "a direct localhost request without Origin must pass with a valid token",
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

test("the Docker gateway is considered local only with explicit DEV_TRUST_PROXY", () => {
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

test("HTTP: direct write requests without a token or with a foreign Origin get 401/403", async (t) => {
  const { server, port } = await startTestServer(WRITE_CONFIG);
  t.after(() => stopTestServer(server));
  const payload = { slug: "unknown-note", relative: "unknown-note.md" };

  let response = await postJson(port, "/__dev/api/note/delete", { body: payload });
  assert.equal(response.status, 401, "a direct request without a token must be rejected");

  response = await postJson(port, "/__dev/api/note/delete", {
    body: payload,
    headers: { "X-Zqwy-Dev-Token": "wrong-token-0123456789" },
  });
  assert.equal(response.status, 401, "an invalid token must be rejected");

  response = await postJson(port, "/__dev/api/note/delete", {
    body: payload,
    headers: { Origin: "http://evil.example", "X-Zqwy-Dev-Token": TEST_TOKEN },
  });
  assert.equal(response.status, 403, "a cross-origin request with a token must be rejected");

  response = await postJson(port, "/__dev/api/note/delete", {
    body: payload,
    headers: { "X-Zqwy-Dev-Token": TEST_TOKEN },
  });
  assert.equal(response.status, 400, "a direct localhost request with a token passes authorization");

  response = await postJson(port, "/__dev/api/note/delete", {
    body: payload,
    headers: { Origin: `http://127.0.0.1:${port}`, "X-Zqwy-Dev-Token": TEST_TOKEN },
  });
  assert.equal(response.status, 400, "a same-origin request with a token passes authorization and fails on data");
});

test("HTTP: the write API is disabled by default while preview is available without a token", async (t) => {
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
  assert.equal(response.status, 403, "disabled writing must not be accepted even with a token");

  response = await postJson(port, "/__dev/api/preview", { body: { text: "# привет\n\n**локально**" } });
  assert.equal(response.status, 200);
  const preview = await response.json();
  assert.ok(preview.html.includes("<h2>привет</h2>"), "the # heading must appear in the preview");
  assert.ok(preview.html.includes("<strong>локально</strong>"));

  response = await fetch(`http://127.0.0.1:${port}/__dev/api/sections`, { cache: "no-store" });
  assert.equal(response.status, 200, "reading sections does not require a token");
});

test("the token appears in editor HTML only when writing is enabled", () => {
  const html = "<html><head></head><body><p>x</p></body></html>";
  const writable = injectEditor(html, { writeEnabled: true, writeToken: TEST_TOKEN });
  assert.ok(writable.includes("window.__ZQWY_DEV__"));
  assert.ok(writable.includes(TEST_TOKEN));

  const readonly = injectEditor(html, { writeEnabled: false, writeToken: TEST_TOKEN });
  assert.ok(readonly.includes('"writeEnabled":false'));
  assert.ok(!readonly.includes(TEST_TOKEN), "a read-only page must not receive the token");
});

/* ---------- Unified save and rebuild status ---------- */

function existingNotePayload() {
  const entry = noteIndexEntries()[0];
  assert.ok(entry, "need at least one note to test the write API");
  return {
    slug: entry.slug,
    relative: entry.relative,
    lang: "ru",
    text: fs.readFileSync(entry.file, "utf8"),
  };
}

test("HTTP: a successful write returns the unified rebuild status", { skip: !hasNotes }, async (t) => {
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

test("HTTP: editing a note keeps created and updates modified", { skip: !hasNotes }, async (t) => {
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

test("HTTP: editing a note respects a manually set date in front matter", { skip: !hasNotes }, async (t) => {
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

test("HTTP: keepModified preserves a manually chosen modification date", { skip: !hasNotes }, async (t) => {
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

test("HTTP: a rebuild failure reports the save and a clear error", { skip: !hasNotes }, async (t) => {
  const failure = new Error("Generator notes+graph failed: test");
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
  assert.equal(data.saved, true, "the source was saved but publishing did not happen");
  assert.equal(data.regenerated, false);
  assert.equal(data.status, "failed");
  assert.match(data.error, /notes\+graph/);
  assert.equal(data.rebuild.stage, "notes+graph");
});

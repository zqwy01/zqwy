#!/usr/bin/env node
/*
 * Локальный dev-сервер zqwy с редактором заметок.
 *
 * В отличие от `python3 -m http.server`, он:
 *   - отдаёт те же статические файлы от корня проекта (адреса /dev/... и
 *     /src/... остаются прежними, а /dev/src/... ведёт в общий src/);
 *   - перенаправляет старые адреса /dev/<module>/... на /dev/modules/<module>/...,
 *     чтобы страницы жили по тем же путям, что и в собранном dist/;
 *   - на страницы /dev/modules/wiki/zqwy/ *на лету* добавляет CSS/JS редактора;
 *   - даёт API для чтения markdown, предпросмотра, создания, записи и удаления
 *     исходных .md с последующей перегенерацией страниц, графа и индекса.
 *
 * Редактор живёт в scripts/devtools/notes-editor и НЕ попадает в dist/: build_dist.sh
 * копирует только dev/, а HTML для сборки генерируется обычным generators без
 * этих тегов. В собранной версии нет ни кнопок, ни скрипта, ни API.
 */
import http from "node:http";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import {
  NOTE_LANG_DIRS,
  NOTES_DIR,
  NOTES_RU_DIR,
  isPrivateNote,
  markdownToHtml,
  parseNote,
  slugify,
  walkNotes,
} from "./lib/notes-source.mjs";
import { translationRelativeCandidates } from "./lib/note-translations.mjs";
import { writeFileSafe } from "./lib/write-file-smb-safe.mjs";

const run = promisify(execFile);
const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = path.resolve(HERE, "..");
const EDITOR_DIR = path.join(HERE, "devtools", "notes-editor");
const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || "0.0.0.0";
const MAX_BODY = 8 * 1024 * 1024;
const MODULE_NAMES = new Set(["links", "music", "radio", "wiki", "game"]);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".opus": "audio/ogg",
  ".wav": "audio/wav",
  ".flac": "audio/flac",
  ".m4a": "audio/mp4",
};

/** Разрешить только пути внутри корня проекта. Возвращает null для «../». */
export function safeResolve(urlPath) {
  let decoded;
  try { decoded = decodeURIComponent(String(urlPath || "").split(/[?#]/)[0]); }
  catch { return null; }
  const relative = decoded.replace(/^\/+/, "") || "index.html";
  const full = path.resolve(PROJECT_ROOT, relative);
  if (full !== PROJECT_ROOT && !full.startsWith(`${PROJECT_ROOT}${path.sep}`)) return null;
  return full;
}

/**
 * Новый путь модуля: /dev/music/... → /dev/modules/music/.... Возвращает
 * null, если путь уже канонический. Внешний редирект важен: относительные
 * ссылки внутри страницы считаются от адресной строки, поэтому молчаливая
 * подмена файла на старом URL ломала бы CSS/JS после переезда.
 */
export function legacyModulePath(urlPath) {
  let decoded;
  try { decoded = decodeURIComponent(String(urlPath || "").split(/[?#]/)[0]); }
  catch { return null; }
  const parts = decoded.replace(/^\/+/, "").split("/");
  if (parts[0] === "dev" && MODULE_NAMES.has(parts[1])) {
    return `/${["dev", "modules", ...parts.slice(1)].join("/")}`;
  }
  return null;
}

/**
 * Общие ассеты (иконки, шрифты, музыка, обложки) лежат в src/ и в собранной
 * версии доступны по /src/... . Из dev-страниц на них ссылаются относительно
 * dev/, поэтому dev-сервер отдаёт /dev/src/... из того же каталога src/.
 */
export function sharedSourcePath(urlPath) {
  let decoded;
  try { decoded = decodeURIComponent(String(urlPath || "").split(/[?#]/)[0]); }
  catch { return null; }
  const parts = decoded.replace(/^\/+/, "").split("/");
  if (parts[0] === "dev" && parts[1] === "src") {
    return `/${["src", ...parts.slice(2)].join("/")}`;
  }
  return null;
}

/**
 * Оставлено для внутренних вызовов и обратной совместимости: канонические
 * /dev/modules/... возвращаются без изменений.
 */
export function moduleResolve(urlPath) {
  return sharedSourcePath(urlPath) || legacyModulePath(urlPath) || urlPath;
}

/** slug → запись с путём к исходному .md (тот же slug, что у генератора). */
export function buildNoteIndex() {
  const index = new Map();
  for (const file of walkNotes(NOTES_RU_DIR)) {
    const note = parseNote(file, NOTES_RU_DIR);
    index.set(note.slug, { ...note, file });
  }
  return index;
}

export function resolveNoteSlug(slug) {
  return buildNoteIndex().get(String(slug || "")) || null;
}

/**
 * Бывший язык интерфейса → конкретный исходный .md. Если перевода нет,
 * редактируем канонический RU-файл (новый перевод молча не создаём).
 */
export function noteSourceFor(entry, requestedLang) {
  if (!entry) return null;
  const lang = NOTE_LANG_DIRS.has(requestedLang) ? requestedLang : "ru";
  if (lang === "ru") return { lang: "ru", file: entry.file, fallback: false };
  for (const candidate of translationRelativeCandidates(entry.relative)) {
    const file = path.join(NOTES_DIR, lang, candidate);
    if (fs.existsSync(file) && !isPrivateNote(file)) {
      return { lang, file, fallback: false };
    }
  }
  return { lang: "ru", file: entry.file, fallback: true };
}

/** Раздел новой заметки: только безопасные сегменты, без «..» и абсолютных путей. */
export function normalizeSection(value) {
  return String(value || "")
    .replace(/\\/g, "/")
    .split("/")
    .map((part) => part.replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-+|-+$/g, ""))
    .filter(Boolean)
    .join("/");
}

/** Параметры нового .md-файла; slug считается как в build_wiki_notes.mjs. */
export function newNoteSpec({ section = "", title = "", text = "" } = {}) {
  const cleanTitle = String(title || "").replace(/[\r\n]+/g, " ").trim();
  if (!cleanTitle) return null;
  const base = slugify(cleanTitle);
  const cleanSection = normalizeSection(section);
  const relative = cleanSection ? `${cleanSection}/${base}.md` : `${base}.md`;
  const slug = cleanSection ? `${slugify(cleanSection.replace(/\//g, "-"))}-${base}` : base;
  const body = String(text || "").replace(/\r\n?/g, "\n").replace(/\s*$/, "");
  return {
    title: cleanTitle,
    section: cleanSection,
    relative,
    slug,
    target: path.join(NOTES_DIR, "ru", relative),
    content: `# ${cleanTitle}\n\n${body}\n`,
  };
}

/** Все исходники заметки (RU + переводы) и её сгенерированная страница. */
export function noteFilesForDeletion(entry) {
  if (!entry) return { files: [], page: "" };
  const files = [];
  if (entry.file && !isPrivateNote(entry.file)) files.push(entry.file);
  for (const lang of NOTE_LANG_DIRS) {
    if (lang === "ru") continue;
    for (const candidate of translationRelativeCandidates(entry.relative)) {
      const file = path.join(NOTES_DIR, lang, candidate);
      if (fs.existsSync(file) && !isPrivateNote(file) && !files.includes(file)) files.push(file);
    }
  }
  const page = path.join(PROJECT_ROOT, "dev", "modules", "wiki", "zqwy", `${entry.slug}.html`);
  return { files, page };
}

/** Предпросмотр использует тот же рендерер, что и сборка заметок. */
export function renderNotePreview(raw) {
  const body = String(raw || "").replace(/^#\s+.+\n?/m, "");
  return markdownToHtml(body);
}

/** Теги редактора добавляются только в ответе dev-сервера, не в файлы dev/. */
export function injectEditor(html) {
  const text = String(html || "");
  if (text.includes("data-zqwy-dev-editor")) return text;
  const link = '<link rel="stylesheet" href="/__dev/notes-editor.css" data-zqwy-dev-editor>';
  const script = '<script type="module" src="/__dev/notes-editor.js" data-zqwy-dev-editor></script>';
  return text
    .replace("</head>", `  ${link}\n</head>`)
    .replace("</body>", `  ${script}\n</body>`);
}

function sendJson(res, status, value) {
  const body = `${JSON.stringify(value)}\n`;
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function sendText(res, status, text, type = "text/plain; charset=utf-8", headers = {}) {
  const body = Buffer.isBuffer(text) ? text : Buffer.from(String(text));
  res.writeHead(status, {
    "Content-Type": type,
    "Content-Length": body.length,
    "Cache-Control": "no-store",
    ...headers,
  });
  if (res.req?.method === "HEAD") return res.end();
  res.end(body);
}

function isCacheableStatic(file) {
  const ext = path.extname(file).toLowerCase();
  return [".js", ".mjs", ".css", ".json", ".webmanifest", ".svg", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".woff", ".woff2", ".mp3", ".ogg", ".opus", ".wav", ".flac", ".m4a"].includes(ext);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) { tooLarge = true; return; }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (tooLarge) {
        reject(new Error("Слишком большой запрос"));
        return;
      }
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("Некорректный JSON"));
      }
    });
    req.on("error", reject);
  });
}

// Правка одной заметки обновляет страницы, метаданные поиска и граф.
// Очередь сериализует пересборку, если пользователь сохранил две заметки
// быстрее, чем отработал первый генератор.
let rebuildQueue = Promise.resolve();
function queueRebuild() {
  const job = async () => {
    for (const script of ["build_wiki_notes.mjs", "build_search_index.mjs"]) {
      await run(process.execPath, [path.join(HERE, script)], { cwd: PROJECT_ROOT, env: process.env });
    }
  };
  rebuildQueue = rebuildQueue.then(job, job);
  return rebuildQueue;
}

async function handleApi(req, res, url) {
  const { pathname } = url;

  // Запись доступна только same-origin: страница, открытая с другого сайта,
  // не должна перетирать исходники через локальный dev-сервер.
  if (req.method === "POST" && req.headers.origin) {
    let originHost = "";
    try { originHost = new URL(req.headers.origin).host; } catch {}
    if (originHost !== req.headers.host) {
      return sendJson(res, 403, { error: "Forbidden origin" });
    }
  }

  if (pathname === "/__dev/api/ping") {
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === "/__dev/api/preview" && req.method === "POST") {
    const body = await readJsonBody(req);
    return sendJson(res, 200, { html: renderNotePreview(body.text) });
  }

  if (pathname === "/__dev/api/sections" && req.method === "GET") {
    const sections = new Set();
    for (const entry of buildNoteIndex().values()) {
      if (entry.section) sections.add(entry.section);
    }
    return sendJson(res, 200, { sections: [...sections].sort((a, b) => a.localeCompare(b, "ru")) });
  }

  if (pathname === "/__dev/api/note" && req.method === "GET") {
    const slug = url.searchParams.get("slug");
    const entry = resolveNoteSlug(slug);
    if (!entry) return sendJson(res, 404, { error: `Заметка не найдена: ${slug || ""}` });
    const source = noteSourceFor(entry, url.searchParams.get("lang") || "ru");
    if (!source) return sendJson(res, 404, { error: "Исходник заметки не найден" });
    return sendJson(res, 200, {
      slug: entry.slug,
      relative: entry.relative,
      lang: source.lang,
      fallback: source.fallback,
      path: path.relative(PROJECT_ROOT, source.file).split(path.sep).join("/"),
      title: entry.title,
      text: fs.readFileSync(source.file, "utf8"),
    });
  }

  if (pathname === "/__dev/api/note" && req.method === "POST") {
    const body = await readJsonBody(req);
    const slug = String(body.slug || "");
    const relative = String(body.relative || "");
    const lang = String(body.lang || "ru");
    if (typeof body.text !== "string") {
      return sendJson(res, 400, { error: "Поле text должно быть строкой" });
    }
    const entry = resolveNoteSlug(slug);
    if (!entry || entry.relative !== relative) {
      return sendJson(res, 400, { error: "slug и relative не соответствуют исходной заметке" });
    }
    const source = noteSourceFor(entry, lang);
    if (!source) return sendJson(res, 400, { error: "Недопустимый язык заметки" });
    const target = path.resolve(NOTES_DIR, source.lang, relative);
    if (target !== source.file || !fs.existsSync(target)) {
      return sendJson(res, 400, { error: "Путь заметки вне известных исходников запрещён" });
    }
    writeFileSafe(target, body.text);
    await queueRebuild();
    return sendJson(res, 200, { ok: true, relative, lang: source.lang, regenerated: true });
  }

  if (pathname === "/__dev/api/note/create" && req.method === "POST") {
    const body = await readJsonBody(req);
    const spec = newNoteSpec(body);
    if (!spec) return sendJson(res, 400, { error: "Укажите заголовок заметки" });
    const target = path.resolve(spec.target);
    if (!target.startsWith(`${NOTES_RU_DIR}${path.sep}`)) {
      return sendJson(res, 400, { error: "Путь новой заметки вне src/notes/ru запрещён" });
    }
    if (fs.existsSync(target) || resolveNoteSlug(spec.slug)) {
      return sendJson(res, 409, { error: `Заметка уже существует: ${spec.relative}` });
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    writeFileSafe(target, spec.content);
    await queueRebuild();
    return sendJson(res, 200, {
      ok: true,
      slug: spec.slug,
      relative: spec.relative,
      path: path.relative(PROJECT_ROOT, target).split(path.sep).join("/"),
      regenerated: true,
    });
  }

  if (pathname === "/__dev/api/note/delete" && req.method === "POST") {
    const body = await readJsonBody(req);
    const slug = String(body.slug || "");
    const relative = String(body.relative || "");
    const entry = resolveNoteSlug(slug);
    if (!entry || entry.relative !== relative) {
      return sendJson(res, 400, { error: "slug и relative не соответствуют исходной заметке" });
    }
    const { files, page } = noteFilesForDeletion(entry);
    if (!files.length || isPrivateNote(entry.file)) {
      return sendJson(res, 400, { error: "Локальные приватные заметки удалять запрещено" });
    }
    for (const file of files) {
      const resolved = path.resolve(file);
      if (!resolved.startsWith(`${NOTES_DIR}${path.sep}`) || isPrivateNote(resolved)) {
        return sendJson(res, 400, { error: "Путь исходника вне src/notes запрещён" });
      }
    }
    const removed = [];
    for (const file of files) {
      if (fs.existsSync(file)) {
        fs.rmSync(file);
        removed.push(path.relative(PROJECT_ROOT, file).split(path.sep).join("/"));
      }
    }
    if (page && fs.existsSync(page)) fs.rmSync(page);
    await queueRebuild();
    return sendJson(res, 200, { ok: true, removed, regenerated: true });
  }

  return sendJson(res, 404, { error: "Неизвестный dev API" });
}

async function serveEditorAsset(res, pathname) {
  const name = path.basename(pathname);
  const file = path.join(EDITOR_DIR, name);
  if (!file.startsWith(`${EDITOR_DIR}${path.sep}`)) return sendText(res, 403, "Forbidden");
  try {
    const data = await fsp.readFile(file);
    const type = name.endsWith(".css") ? "text/css; charset=utf-8" : "text/javascript; charset=utf-8";
    return sendText(res, 200, data, type);
  } catch {
    return sendText(res, 404, "Not found");
  }
}

function parseRange(rangeHeader, size) {
  if (!rangeHeader || !rangeHeader.startsWith("bytes=")) return null;
  const [startRaw, endRaw] = rangeHeader.slice(6).split("-", 2);
  if (startRaw === "" && endRaw === "") return null;
  let start;
  let end;
  if (startRaw === "") {
    const suffix = Number(endRaw);
    if (!Number.isInteger(suffix) || suffix <= 0) return null;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(startRaw);
    end = endRaw === "" ? size - 1 : Number(endRaw);
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start) return null;
    if (start >= size) return { unsatisfiable: true };
    end = Math.min(end, size - 1);
  }
  return { start, end };
}

async function serveStatic(req, res, url) {
  let file = safeResolve(moduleResolve(url.pathname));
  if (!file) return sendText(res, 403, "Forbidden");
  let stat;
  try { stat = await fsp.stat(file); }
  catch { return sendText(res, 404, "Not found"); }
  if (stat.isDirectory()) {
    file = path.join(file, "index.html");
    try { stat = await fsp.stat(file); }
    catch { return sendText(res, 404, "Not found"); }
  }
  if (!stat.isFile()) return sendText(res, 404, "Not found");

  const ext = path.extname(file).toLowerCase();
  const type = MIME[ext] || "application/octet-stream";
  const cacheControl = isCacheableStatic(file) ? "no-cache" : "no-store";

  const isNotesPage = decodeURIComponent(url.pathname).startsWith("/dev/wiki/zqwy/")
    || decodeURIComponent(url.pathname).startsWith("/dev/modules/wiki/zqwy/");
  if ((ext === ".html" || ext === ".htm") && isNotesPage) {
    let data = await fsp.readFile(file);
    data = Buffer.from(injectEditor(data.toString("utf8")), "utf8");
    return sendText(res, 200, data, type, { "Cache-Control": cacheControl });
  }

  const size = stat.size;
  const range = parseRange(req.headers.range, size);
  if (range?.unsatisfiable) {
    res.writeHead(416, { "Content-Range": `bytes */${size}`, "Cache-Control": cacheControl });
    return res.end();
  }

  const baseHeaders = {
    "Accept-Ranges": "bytes",
    "Cache-Control": cacheControl,
    "Last-Modified": stat.mtime.toUTCString(),
  };

  if (range) {
    const { start, end } = range;
    res.writeHead(206, {
      ...baseHeaders,
      "Content-Type": type,
      "Content-Length": end - start + 1,
      "Content-Range": `bytes ${start}-${end}/${size}`,
    });
    if (req.method === "HEAD") return res.end();
    const stream = fs.createReadStream(file, { start, end });
    stream.on("error", () => { if (!res.headersSent) res.writeHead(500); res.end(); });
    return stream.pipe(res);
  }

  res.writeHead(200, { ...baseHeaders, "Content-Type": type, "Content-Length": size });
  if (req.method === "HEAD") return res.end();
  const stream = fs.createReadStream(file);
  stream.on("error", () => { if (!res.headersSent) res.writeHead(500); res.end(); });
  return stream.pipe(res);
}

async function requestHandler(req, res) {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  try {
    if (url.pathname.startsWith("/__dev/api/")) return await handleApi(req, res, url);
    if (url.pathname === "/__dev/notes-editor.js" || url.pathname === "/__dev/notes-editor.css") {
      return await serveEditorAsset(res, url.pathname);
    }
    const legacy = legacyModulePath(url.pathname);
    if (legacy && legacy !== url.pathname) {
      res.writeHead(301, { Location: `${legacy}${url.search}` });
      return res.end();
    }
    return await serveStatic(req, res, url);
  } catch (error) {
    return sendJson(res, 500, { error: error?.message || String(error) });
  }
}

export function createServer() {
  return http.createServer((req, res) => { void requestHandler(req, res); });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  createServer().listen(PORT, HOST, () => {
    console.log(`zqwy dev-сервер с редактором заметок: http://localhost:${PORT}/dev/`);
    console.log("Правки пишутся в src/notes/<en|et|de|myv|ru>/ и пересобирают dev/modules/wiki/zqwy + dev/data.");
    console.log("Собранная версия (npm run build) редактор не содержит.");
  });
}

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
 * Безопасность: по умолчанию сервер слушает только 127.0.0.1; сетевой bind
 * требует DEV_ALLOW_NETWORK=1, а create/update/delete — ещё и DEV_ALLOW_WRITE=1,
 * локального клиента и одноразовый токен процесса. Read/preview остаются без
 * токена. См. README, раздел «Безопасность dev-сервера».
 *
 * Редактор живёт в scripts/devtools/notes-editor и НЕ попадает в dist/: build_dist.sh
 * копирует только dev/, а HTML для сборки генерируется обычным generators без
 * этих тегов. В собранной версии нет ни кнопок, ни скрипта, ни API.
 */
import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  NOTE_LANG_DIRS,
  NOTES_DIR,
  NOTES_RU_DIR,
  frontmatterDate,
  frontmatterModified,
  isoDate,
  isPrivateNote,
  markdownToHtml,
  normalizeNoteDate,
  parseFrontmatter,
  parseNote,
  slugify,
  walkNotes,
  withFrontmatterField,
  withNoteDates,
} from "./lib/notes-source.mjs";
import { syncNoteDates, watchNoteDates } from "./lib/note-date-watcher.mjs";
import { translationRelativeCandidates } from "./lib/note-translations.mjs";
import { createNoteRebuildManager } from "./lib/note-rebuild.mjs";
import { writeFileSafe } from "./lib/write-file-safe.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = path.resolve(HERE, "..");
const EDITOR_DIR = path.join(HERE, "devtools", "notes-editor");
const LINKS_EDITOR_DIR = path.join(HERE, "devtools", "links-editor");
const LINKS_DATA_FILE = path.join(PROJECT_ROOT, "dev", "data", "links.json");
const LINKS_ICONS_DIR = path.join(PROJECT_ROOT, "src", "icons", "links");
const MAX_ICON_BODY = 2 * 1024 * 1024;
const DEFAULT_HOST = "127.0.0.1";
const DEFAULT_PORT = 8080;
const MAX_BODY = 8 * 1024 * 1024;
const MODULE_NAMES = new Set(["links", "music", "radio", "wiki", "game"]);
const WRITE_TOKEN_HEADER = "x-zqwy-dev-token";
const WRITE_PATHS = new Set([
  "/__dev/api/note",
  "/__dev/api/note/create",
  "/__dev/api/note/delete",
  "/__dev/api/links",
  "/__dev/api/links/icon",
]);

/** Флаги окружения: включён только явный «да», всё остальное — «нет». */
export function envFlag(value) {
  return /^(1|true|yes|on)$/i.test(String(value ?? "").trim());
}

/** localhost, 127.0.0.0/8 и ::1 — это локальный bind. */
export function isLoopbackHost(host) {
  const value = String(host || "").trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!value) return false;
  if (value === "localhost" || value.endsWith(".localhost")) return true;
  if (value === "::1" || value === "0:0:0:0:0:0:0:1") return true;
  const ipv4 = value.match(/^127(?:\.\d{1,3}){3}$/);
  return Boolean(ipv4) && value.split(".").every((part) => Number(part) <= 255);
}

/** Убирает IPv6-префикс, скобки и zone-id, чтобы сравнивать адреса одинаково. */
export function normalizeRemoteAddress(address) {
  let value = String(address || "").trim().toLowerCase();
  if (value.startsWith("::ffff:")) value = value.slice("::ffff:".length);
  value = value.replace(/^\[|\]$/g, "");
  const zone = value.indexOf("%");
  return zone === -1 ? value : value.slice(0, zone);
}

export function isLoopbackAddress(address) {
  const value = normalizeRemoteAddress(address);
  return value === "::1" || value === "0:0:0:0:0:0:0:1" || /^127(?:\.\d{1,3}){3}$/.test(value);
}

/** Частные адреса нужны только для доверенного Docker-прокси. */
export function isPrivateAddress(address) {
  const value = normalizeRemoteAddress(address);
  if (!value) return false;
  if (/^(10\.|192\.168\.|169\.254\.)/.test(value)) return true;
  const ipv4 = value.match(/^172\.(\d{1,2})\./);
  if (ipv4 && Number(ipv4[1]) >= 16 && Number(ipv4[1]) <= 31) return true;
  return /^(fc|fd|fe80:)/.test(value);
}

/** Host-заголовок указывает на localhost? Нужно для Docker-прокси. */
export function isLoopbackHostName(value) {
  const raw = String(value || "").trim();
  if (!raw) return false;
  try {
    const hostname = new URL(`http://${raw}`).hostname.replace(/^\[|\]$/g, "");
    return isLoopbackHost(hostname);
  } catch {
    return false;
  }
}

/**
 * Конфигурация dev-сервера.
 *
 * По умолчанию сервер слушает только 127.0.0.1. Сетевой bind требует явного
 * DEV_ALLOW_NETWORK=1, а write API — отдельного DEV_ALLOW_WRITE=1 и токена.
 * Запись при этом всегда остаётся доступной только локальному клиенту.
 */
export function resolveDevServerConfig(env = process.env) {
  const port = Number(env.PORT || DEFAULT_PORT);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Некорректный PORT: ${env.PORT}`);
  }

  const host = String(env.HOST || env.DEV_HOST || DEFAULT_HOST).trim() || DEFAULT_HOST;
  const network = !isLoopbackHost(host);
  if (network && !envFlag(env.DEV_ALLOW_NETWORK)) {
    throw new Error(
      `Bind на ${host} требует явного DEV_ALLOW_NETWORK=1. ` +
        `Безопасный вариант по умолчанию: HOST=127.0.0.1.`,
    );
  }

  const writeEnabled = envFlag(env.DEV_ALLOW_WRITE);
  const trustProxy = envFlag(env.DEV_TRUST_PROXY);
  const suppliedToken = String(env.DEV_WRITE_TOKEN || "").trim();
  if (suppliedToken && suppliedToken.length < 16) {
    throw new Error("DEV_WRITE_TOKEN должен содержать не менее 16 символов");
  }

  const writeToken = writeEnabled
    ? suppliedToken || crypto.randomBytes(32).toString("base64url")
    : "";

  return { host, port, network, writeEnabled, writeToken, trustProxy };
}

/** Локальный клиент: loopback либо доверенный Docker-прокси на localhost. */
export function isLocalClient(req, config = {}) {
  const remote = req?.socket?.remoteAddress;
  if (isLoopbackAddress(remote)) return true;
  return Boolean(
    config.trustProxy &&
      isPrivateAddress(remote) &&
      isLoopbackHostName(req?.headers?.host),
  );
}

function sameOrigin(origin, hostHeader) {
  if (!origin || !hostHeader) return false;
  try {
    return new URL(origin).host.toLowerCase() === String(hostHeader).trim().toLowerCase();
  } catch {
    return false;
  }
}

function readWriteToken(req) {
  const raw = req?.headers?.[WRITE_TOKEN_HEADER] ?? req?.headers?.["x-dev-write-token"];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value) return String(value).trim();
  const authorization = req?.headers?.authorization;
  if (typeof authorization === "string") {
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    if (match) return match[1].trim();
  }
  return "";
}

function tokenEquals(supplied, expected) {
  if (!supplied || !expected) return false;
  const left = Buffer.from(String(supplied));
  const right = Buffer.from(String(expected));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

/**
 * Единая проверка права на запись. Здесь недостаточно Origin: запрос без
 * Origin разрешён только при локальном клиенте и правильном токене.
 */
export function authorizeWrite(req, config) {
  if (!config?.writeEnabled) {
    return {
      ok: false,
      status: 403,
      error: "Write API выключен. Запустите сервер с явным DEV_ALLOW_WRITE=1.",
    };
  }
  if (!isLocalClient(req, config)) {
    return { ok: false, status: 403, error: "Write API доступен только с localhost" };
  }

  const origin = req?.headers?.origin;
  if (origin) {
    if (!sameOrigin(origin, req?.headers?.host)) {
      return { ok: false, status: 403, error: "Forbidden origin" };
    }
  } else {
    const site = String(req?.headers?.["sec-fetch-site"] || "").toLowerCase();
    if (site && site !== "same-origin" && site !== "none") {
      return { ok: false, status: 403, error: "Forbidden origin" };
    }
  }

  if (!tokenEquals(readWriteToken(req), config.writeToken)) {
    return {
      ok: false,
      status: 401,
      error: `Для записи нужен локальный токен ${WRITE_TOKEN_HEADER}`,
    };
  }
  return { ok: true };
}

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

function normalizeHexColor(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
    return "#" + raw.slice(1).split("").map((c) => c + c).join("").toLowerCase();
  }
  if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw.toLowerCase();
  if (/^#[0-9a-fA-F]{8}$/.test(raw)) return raw.slice(0, 7).toLowerCase();
  if (/^(?:rgb|hsl)a?\([^\n()]{1,40}\)$/.test(raw)) return raw;
  if (/^[a-zA-Z]{2,24}$/.test(raw)) return raw.toLowerCase();
  return "";
}

function slugifyId(value, fallback = "item") {
  const slug = String(value || "")
    .toLowerCase()
    .trim()
    .replace(/['"`]/g, "")
    .replace(/[^a-z0-9\u0400-\u04ff]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return slug || fallback;
}

function normalizeLinksData(input) {
  const src = input && typeof input === "object" ? input : {};
  const sectionsIn = Array.isArray(src.sections) ? src.sections : [];
  const usedSectionIds = new Set();
  const sections = sectionsIn.map((s, si) => {
    const section = s && typeof s === "object" ? s : {};
    const title = String(section.title || section.name || "").trim() || `Section ${si + 1}`;
    let id = slugifyId(section.id || title, `section-${si + 1}`);
    let base = id; let n = 2;
    while (usedSectionIds.has(id)) { id = `${base}-${n++}`; }
    usedSectionIds.add(id);
    const titleI18n = String(section.titleI18n || "").trim();
    const navI18n = String(section.navI18n || titleI18n || "").trim();
    const itemsIn = Array.isArray(section.items) ? section.items : [];
    const usedItemIds = new Set();
    const items = itemsIn.map((it, ii) => {
      const item = it && typeof it === "object" ? it : {};
      const name = String(item.name || item.title || "").trim() || "Link";
      let itemId = slugifyId(item.id || name, `item-${ii + 1}`);
      const baseId = itemId; let k = 2;
      while (usedItemIds.has(itemId)) { itemId = `${baseId}-${k++}`; }
      usedItemIds.add(itemId);
      const href = String(item.href || item.url || "").trim();
      const icon = String(item.icon || "").trim();
      const highlight = normalizeHexColor(item.highlight || item.color || "");
      const note = String(item.note || item.description || "").trim();
      return { id: itemId, name, href, icon, highlight, note };
    }).filter((item) => item.name || item.href);
    return { id, title, titleI18n, navI18n, items };
  });
  return { version: 1, sections };
}

async function readLinksData() {
  try {
    const raw = await fsp.readFile(LINKS_DATA_FILE, "utf8");
    return normalizeLinksData(JSON.parse(raw));
  } catch (error) {
    if (error && error.code === "ENOENT") return { version: 1, sections: [] };
    throw error;
  }
}

async function writeLinksData(data) {
  const normalized = normalizeLinksData(data);
  await fsp.mkdir(path.dirname(LINKS_DATA_FILE), { recursive: true });
  await writeFileSafe(LINKS_DATA_FILE, `${JSON.stringify(normalized, null, 2)}\n`);
  return normalized;
}

function iconExtFromMime(mime, name) {
  const extByMime = {
    "image/svg+xml": ".svg",
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "image/avif": ".avif",
  };
  const m = String(mime || "").toLowerCase();
  const ext = extByMime[m];
  if (ext) return ext;
  // Only when the data URL has no recognised MIME, fall back to the filename.
  const lower = String(name || "").toLowerCase();
  if (lower.endsWith(".svg")) return ".svg";
  if (lower.endsWith(".png")) return ".png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return ".jpg";
  if (lower.endsWith(".webp")) return ".webp";
  if (lower.endsWith(".gif")) return ".gif";
  if (lower.endsWith(".avif")) return ".avif";
  return "";
}

async function saveLinksIcon(body) {
  const name = String(body?.name || "icon").trim();
  const dataUrl = String(body?.dataUrl || "").trim();
  const match = dataUrl.match(/^data:([^;,]+);base64,([a-zA-Z0-9+/=\s]+)$/);
  if (!match) throw new Error("Некорректные данные иконки");
  const mime = match[1].toLowerCase();
  const ext = iconExtFromMime(mime, name);
  if (!ext) throw new Error("Поддерживаются иконки SVG, PNG, JPG, WEBP, GIF, AVIF");
  const buf = Buffer.from(match[2].replace(/\s+/g, ""), "base64");
  if (!buf.length) throw new Error("Пустой файл иконки");
  if (buf.length > MAX_ICON_BODY) throw new Error("Иконка слишком большая (максимум 2 МБ)");
  if (ext === ".svg") {
    const text = buf.toString("utf8");
    if (/<script[\s/>]/i.test(text) || /\son[a-z]+\s*=/i.test(text) || /javascript:/i.test(text)) {
      throw new Error("SVG содержит небезопасный код");
    }
  }
  await fsp.mkdir(LINKS_ICONS_DIR, { recursive: true });
  const base = slugifyId(name.replace(/\.[^.]+$/, ""), "icon");
  let file = `${base}${ext}`;
  let n = 2;
  while (fs.existsSync(path.join(LINKS_ICONS_DIR, file))) file = `${base}-${n++}${ext}`;
  await fsp.writeFile(path.join(LINKS_ICONS_DIR, file), buf);
  const rel = `/src/icons/links/${file}`;
  return { path: rel, name: file };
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
export function newNoteSpec({ section = "", title = "", text = "", created = "" } = {}) {
  const cleanTitle = String(title || "").replace(/[\r\n]+/g, " ").trim();
  if (!cleanTitle) return null;
  const base = slugify(cleanTitle);
  const cleanSection = normalizeSection(section);
  const relative = cleanSection ? `${cleanSection}/${base}.md` : `${base}.md`;
  const slug = cleanSection ? `${slugify(cleanSection.replace(/\//g, "-"))}-${base}` : base;
  const body = String(text || "").replace(/\r\n?/g, "\n");
  const { fields, body: withoutFrontmatter } = parseFrontmatter(body);
  let cleanBody = withoutFrontmatter.replace(/^\s+|\s+$/g, "");
  const today = isoDate(Date.now()) || "1970-01-01";
  const requestedCreated = normalizeNoteDate(created) || frontmatterDate(fields) || today;
  const requestedModified = frontmatterModified(fields) || requestedCreated;
  // Не дублируем заголовок, если пользователь уже написал его в textarea.
  const titleHeading = /^#\s+(.+?)\s*(?:\n|$)/.exec(cleanBody);
  if (titleHeading && slugify(titleHeading[1]) === slugify(cleanTitle)) {
    cleanBody = cleanBody.slice(titleHeading[0].length).replace(/^\s+/, "");
  }
  const contentBody = cleanBody ? `# ${cleanTitle}\n\n${cleanBody}\n` : `# ${cleanTitle}\n`;
  let content = withNoteDates(contentBody, {
    created: requestedCreated,
    modified: requestedModified,
    preferCreated: true,
  });
  if (cleanSection) content = withFrontmatterField(content, "section", cleanSection);
  return {
    title: cleanTitle,
    section: cleanSection,
    created: requestedCreated,
    relative,
    slug,
    target: path.join(NOTES_DIR, "ru", relative),
    content,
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
  // В живом редакторе заголовок `# ...` — часть текста (в том числе первый
  // заголовок, который пользователь только что написал), его нельзя вырезать.
  const { body } = parseFrontmatter(raw);
  return markdownToHtml(body);
}

/**
 * Теги редактора добавляются только в ответе dev-сервера, не в файлы dev/.
 * Токен write API попадает в HTML только локальному клиенту: страница,
 * открытая по сетевому адресу, остаётся read-only.
 */
export function injectEditor(html, config = null) {
  const text = String(html || "");
  if (text.includes("data-zqwy-dev-editor")) return text;
  const link = '<link rel="stylesheet" href="/__dev/notes-editor.css" data-zqwy-dev-editor>';
  const script = '<script type="module" src="/__dev/notes-editor.js" data-zqwy-dev-editor></script>';
  const writeEnabled = Boolean(config?.writeEnabled);
  const devConfig = {
    writeEnabled,
    writeToken: writeEnabled ? String(config?.writeToken || "") : "",
  };
  const json = JSON.stringify(devConfig).replace(/</g, "\\u003c");
  const configScript = `<script data-zqwy-dev-editor>window.__ZQWY_DEV__=${json};</script>`;
  return text
    .replace("</head>", `  ${link}\n</head>`)
    .replace("</body>", `  ${configScript}\n  ${script}\n</body>`);
}

function injectLinksEditor(html, config = null) {
  const text = String(html || "");
  if (text.includes("data-zqwy-links-editor")) return text;
  const link = '<link rel="stylesheet" href="/__dev/links-editor.css" data-zqwy-links-editor>';
  const script = '<script type="module" src="/__dev/links-editor.js" data-zqwy-links-editor></script>';
  const writeEnabled = Boolean(config?.writeEnabled);
  const devConfig = {
    writeEnabled,
    writeToken: writeEnabled ? String(config?.writeToken || "") : "",
  };
  const json = JSON.stringify(devConfig).replace(/</g, "\\u003c");
  // JSON script (not inline executable code): SPA navigation replaces
  // .page-content via DOMParser + replaceWith, which does not run inline
  // scripts, but the editor module can read this config on zqwy:pagechange.
  const configScript = `<script type="application/json" id="zqwyLinksDevConfig" data-zqwy-links-editor>${json}</script>`;
  return text
    .replace("</head>", `  ${link}\n</head>`)
    .replace('<div id="linksRoot" class="links-root" aria-live="off"></div>',
      `${configScript}\n      ${script}\n      <div id="linksRoot" class="links-root" aria-live="off"></div>`);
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
// Менеджер сериализует пересборку, пишет генераторы в staging и публикует
// результат в dev/ только после успеха всех этапов. Быстрые сохранения,
// пришедшие во время сборки, обрабатываются для самой свежей версии исходников.
let defaultRebuildManager = null;
function getRebuildManager() {
  if (!defaultRebuildManager) {
    defaultRebuildManager = createNoteRebuildManager({ projectRoot: PROJECT_ROOT });
  }
  return defaultRebuildManager;
}

// Наблюдатель за датами должен знать о записях редактора: иначе он может
// обновить вручную выставленную `modified` дату по mtime файла.
let noteDateWatcher = null;
function acknowledgeNoteWrite(file, content) {
  noteDateWatcher?.acknowledgeWrite?.(file, content);
}

function mutationSuccess(res, payload, rebuild) {
  return sendJson(res, 200, {
    ok: true,
    saved: true,
    regenerated: true,
    status: rebuild.status,
    ...payload,
    rebuild,
  });
}

function mutationFailure(res, error, payload = {}) {
  const rebuild = error?.rebuild || {
    ok: false,
    status: "failed",
    stage: error?.stage || null,
    error: error?.message || String(error),
  };
  return sendJson(res, 500, {
    ok: false,
    saved: true,
    regenerated: false,
    status: "failed",
    ...payload,
    error: error?.message || String(error),
    rebuild,
  });
}

async function rebuildAfterWrite(reason) {
  return getRebuildManager().request(reason);
}

async function finishMutation(res, reason, payload, rebuildManager = null) {
  try {
    const rebuild = rebuildManager
      ? await rebuildManager.request(reason)
      : await rebuildAfterWrite(reason);
    return mutationSuccess(res, payload, rebuild);
  } catch (error) {
    return mutationFailure(res, error, payload);
  }
}

async function handleApi(req, res, url, config, rebuildManager = null) {
  const { pathname } = url;
  const isWrite = req.method === "POST" && WRITE_PATHS.has(pathname);

  // Запись защищена тремя независимыми условиями: явное включение,
  // локальный клиент и одноразовый токен процесса. Origin проверяется
  // дополнительно, но больше не является единственной защитой.
  if (isWrite) {
    const access = authorizeWrite(req, config);
    if (!access.ok) return sendJson(res, access.status, { error: access.error });
  } else if (req.method === "POST" && req.headers.origin) {
    // Предпросмотр ничего не пишет, но чужой origin по-прежнему не нужен.
    if (!sameOrigin(req.headers.origin, req.headers.host)) {
      return sendJson(res, 403, { error: "Forbidden origin" });
    }
  }

  if (pathname === "/__dev/api/ping") {
    return sendJson(res, 200, { ok: true, writeEnabled: Boolean(config?.writeEnabled) });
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

  if (pathname === "/__dev/api/links" && req.method === "GET") {
    return sendJson(res, 200, await readLinksData());
  }

  if (pathname === "/__dev/api/links" && req.method === "POST") {
    const body = await readJsonBody(req);
    const data = normalizeLinksData(body.data ?? body);
    await writeLinksData(data);
    return sendJson(res, 200, { ok: true, saved: true, data });
  }

  if (pathname === "/__dev/api/links/icon" && req.method === "POST") {
    const body = await readJsonBody(req);
    const saved = await saveLinksIcon(body);
    return sendJson(res, 200, { ok: true, ...saved });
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
      created: entry.date,
      date: entry.date,
      modified: entry.modified,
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
    // Дата создания и вручную выставленная modified сохраняются; при обычной
    // правке modified обновляется на сегодня.
    const previous = fs.readFileSync(target, "utf8");
    const { fields: previousFields } = parseFrontmatter(previous);
    const { fields: submittedFields } = parseFrontmatter(body.text);
    const creationDate = frontmatterDate(submittedFields) || frontmatterDate(previousFields) || entry.date;
    const submittedModified = frontmatterModified(submittedFields);
    const previousModified = frontmatterModified(previousFields);
    const today = isoDate(Date.now()) || "1970-01-01";
    // Редактор передаёт keepModified, когда дата менялась через поля формы:
    // в этом случае даже прежняя modified не заменяется сегодняшним числом.
    const modified = submittedModified && (body.keepModified === true || submittedModified !== previousModified)
      ? submittedModified
      : today;
    const content = withNoteDates(body.text, { created: creationDate, modified });
    writeFileSafe(target, content);
    acknowledgeNoteWrite(target, content);
    return finishMutation(res, "update", { relative, lang: source.lang }, rebuildManager);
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
    acknowledgeNoteWrite(target, spec.content);
    return finishMutation(res, "create", {
      slug: spec.slug,
      relative: spec.relative,
      path: path.relative(PROJECT_ROOT, target).split(path.sep).join("/"),
    }, rebuildManager);
  }

  if (pathname === "/__dev/api/note/delete" && req.method === "POST") {
    const body = await readJsonBody(req);
    const slug = String(body.slug || "");
    const relative = String(body.relative || "");
    const entry = resolveNoteSlug(slug);
    if (!entry || entry.relative !== relative) {
      return sendJson(res, 400, { error: "slug и relative не соответствуют исходной заметке" });
    }
    const { files } = noteFilesForDeletion(entry);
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
    return finishMutation(res, "delete", { removed }, rebuildManager);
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

async function serveLinksEditorAsset(res, pathname) {
  const name = path.basename(pathname);
  const file = path.join(LINKS_EDITOR_DIR, name);
  if (!file.startsWith(`${LINKS_EDITOR_DIR}${path.sep}`)) return sendText(res, 403, "Forbidden");
  try {
    const data = await fsp.readFile(file);
    const type = name.endsWith(".css") ? "text/css; charset=utf-8" : "text/javascript; charset=utf-8";
    return sendText(res, 200, data, type, { "Cache-Control": "no-store" });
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

async function serveStatic(req, res, url, config) {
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

  const decodedPath = decodeURIComponent(url.pathname);
  const isNotesPage = decodedPath.startsWith("/dev/wiki/zqwy/") || decodedPath.startsWith("/dev/modules/wiki/zqwy/");
  const isLinksPage = decodedPath === "/dev/modules/links/" || decodedPath === "/dev/modules/links/index.html";
  if ((ext === ".html" || ext === ".htm") && (isNotesPage || isLinksPage)) {
    let data = await fsp.readFile(file);
    // Токен выдаётся только локальному клиенту. Сетевой посетитель получает
    // редактор без права записи даже при включённом на сервере write API.
    const editorConfig = isLocalClient(req, config)
      ? config
      : { writeEnabled: false, writeToken: "" };
    let html = data.toString("utf8");
    if (isNotesPage) html = injectEditor(html, editorConfig);
    if (isLinksPage) html = injectLinksEditor(html, editorConfig);
    data = Buffer.from(html, "utf8");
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

async function requestHandler(req, res, config, rebuildManager = null) {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  try {
    if (url.pathname.startsWith("/__dev/api/")) return await handleApi(req, res, url, config, rebuildManager);
    if (url.pathname === "/__dev/notes-editor.js" || url.pathname === "/__dev/notes-editor.css") {
      return await serveEditorAsset(res, url.pathname);
    }
    if (url.pathname === "/__dev/links-editor.js" || url.pathname === "/__dev/links-editor.css") {
      return await serveLinksEditorAsset(res, url.pathname);
    }
    const legacy = legacyModulePath(url.pathname);
    if (legacy && legacy !== url.pathname) {
      res.writeHead(301, { Location: `${legacy}${url.search}` });
      return res.end();
    }
    return await serveStatic(req, res, url, config);
  } catch (error) {
    return sendJson(res, 500, { error: error?.message || String(error) });
  }
}

export function createServer(options = {}) {
  const config = options.config || resolveDevServerConfig(options.env || process.env);
  const rebuildManager = options.rebuildManager || null;
  return http.createServer((req, res) => { void requestHandler(req, res, config, rebuildManager); });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  void (async () => {
    let config;
    try {
      config = resolveDevServerConfig(process.env);
    } catch (error) {
      console.error(`zqwy dev-сервер: ${error.message}`);
      process.exit(1);
    }

    const healed = syncNoteDates();
    const rebuildManager = getRebuildManager();
    try {
      await rebuildManager.request("startup");
    } catch (error) {
      console.error(`zqwy dev-сервер: начальная генерация заметок не удалась: ${error.message}`);
      process.exit(1);
    }

    const watcher = watchNoteDates({
      onHealed: () => {
        void rebuildManager.request("note-dates").catch((error) => {
          console.error(`zqwy dev-сервер: пересборка после правки дат не удалась: ${error.message}`);
        });
      },
    });
    noteDateWatcher = watcher;
    for (const signal of ["SIGINT", "SIGTERM"]) {
      process.once(signal, () => {
        watcher.close();
        process.exit(0);
      });
    }

    createServer({ config, rebuildManager }).listen(config.port, config.host, () => {
      const shownHost = config.host === "0.0.0.0" || config.host === "::" ? "localhost" : config.host;
      console.log(`zqwy dev-сервер с редактором заметок: http://${shownHost}:${config.port}/dev/`);
      if (healed.length) console.log(`Даты добавлены в front matter заметок: ${healed.length}`);
      console.log("Правки пишутся в src/notes/<en|et|de|myv|ru>/ и пересобирают dev/modules/wiki/zqwy + dev/data.");
      console.log("Наблюдение за src/notes/ поддерживает created и modified в front matter при создании и правке файлов.");
      console.log("Собранная версия (npm run build) редактор не содержит.");
      console.log(config.writeEnabled
        ? "Write API: включён, только localhost, обязателен токен из HTML редактора."
        : "Write API: выключен. Для записи запустите с DEV_ALLOW_WRITE=1.");
      if (config.network) {
        console.warn("Сетевой режим: write API недоступен с внешних адресов, публикуйте порт только на 127.0.0.1.");
      }
    });
  })();
}

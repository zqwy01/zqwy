#!/usr/bin/env node
/* Генератор PWA-слоя в уже собранном dist/.
   Вызывается build_dist.sh после минификации: создаёт sw.js со списком
   precache, манифестом полной офлайн-библиотеки и добавляет
   manifest/иконки/регистрацию во все HTML-страницы. */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PROJECT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST_DIR = path.join(PROJECT_DIR, "dist");

// Оставляем TiddlyWiki в покое: это готовый одностраничник со встроенным JS.
const SKIP_INJECTION = new Set(["modules/wiki/tiddlywiki/index.html"]);
const MARKER = "data-zqwy-pwa";

function walk(dir, base = DIST_DIR) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const result = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      result.push(...walk(full, base));
    } else if (entry.isFile()) {
      result.push({
        full,
        relative: path.relative(base, full).split(path.sep).join("/"),
        size: fs.statSync(full).size,
      });
    }
  }
  return result;
}

function readVersion() {
  try {
    const info = JSON.parse(fs.readFileSync(path.join(DIST_DIR, "data/build-info.json"), "utf8"));
    return [info.version, info.build, info.commit].filter(Boolean).join(".");
  } catch {
    return "unknown";
  }
}

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".xml": "application/xml",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".opus": "audio/opus",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".oga": "audio/ogg",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".flac": "audio/flac",
  ".wasm": "application/wasm",
  ".pdf": "application/pdf",
};

function mimeFor(relative) {
  return MIME_TYPES[path.extname(relative).toLowerCase()] || "application/octet-stream";
}

function groupFor(relative) {
  if (relative.startsWith("src/tracks/")) return "music";
  if (relative.startsWith("src/covers/") || relative.startsWith("photo/")) return "covers";
  if (relative.startsWith("src/projects/")) return "projects";
  if (relative.startsWith("src/notes/")) return "notes";
  if (relative.startsWith("src/")) return "assets";
  if (relative.startsWith("modules/game/")) return "games";
  if (relative.startsWith("modules/wiki/")) return "wiki";
  if (relative.startsWith("modules/")) return "modules";
  if (relative.startsWith("data/")) return "data";
  return "app";
}

export function swSource(version, critical) {
  return `/* Сгенерировано scripts/build_pwa.mjs — не редактировать вручную. */
const VERSION = ${JSON.stringify(version)};
const CACHE_PREFIX = "zqwy-";
const SHELL_CACHE = CACHE_PREFIX + "shell-" + VERSION;
const HTML_CACHE = CACHE_PREFIX + "html-" + VERSION;
const JSON_CACHE = CACHE_PREFIX + "json-" + VERSION;
const STATIC_CACHE = CACHE_PREFIX + "static-" + VERSION;
// Музыка кэшируется по факту прослушивания, а полная библиотека —
// по кнопке в настройках. Отдельный постоянный кэш не удаляется при обновлении.
const MEDIA_CACHE = CACHE_PREFIX + "media";
const OFFLINE_CACHE = CACHE_PREFIX + "library";
const RUNTIME_CACHES = [HTML_CACHE, JSON_CACHE, STATIC_CACHE, MEDIA_CACHE, OFFLINE_CACHE];
const OFFLINE_MANIFEST = new URL("data/offline-manifest.json", self.location.href).href;
const OFFLINE_STATE = new URL("data/zqwy-offline-state.json", self.location.href).href;
const ROOT_PATH = new URL("./", self.location.href).pathname;

// Только оболочка и критические модули обязательны для установки PWA.
const CRITICAL = ${JSON.stringify(critical)};

const MEDIA_RE = /\\.(opus|mp3|wav|ogg|oga|m4a|aac|flac)$/i;
const CACHE_LIMITS = {
  [HTML_CACHE]: { maxEntries: 30, maxAge: 7 * 24 * 60 * 60 * 1000, maxBytes: 5 * 1024 * 1024 },
  [JSON_CACHE]: { maxEntries: 100, maxAge: 24 * 60 * 60 * 1000, maxBytes: 8 * 1024 * 1024 },
  [STATIC_CACHE]: { maxEntries: 250, maxAge: 30 * 24 * 60 * 60 * 1000, maxBytes: 20 * 1024 * 1024 },
  [MEDIA_CACHE]: { maxEntries: 400, maxAge: 365 * 24 * 60 * 60 * 1000, maxBytes: 2 * 1024 * 1024 * 1024 },
};

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await Promise.all(CRITICAL.map((url) => cache.add(url).catch(() => {})));
    await self.skipWaiting();
  })());
});

/* ---------- состояние офлайн-библиотеки ---------- */

// Кэш состояния и индекс путей держатся в памяти: не открываем Cache API
// и не ищем по тысячам записей на каждый рядовой запрос.
let stateCache = null;
let offlineIndex = new Map(); // relative path -> mime
let offlineIndexReady = false;

function setOfflineState(state) {
  stateCache = state || null;
  offlineIndex = new Map();
  if (state && Array.isArray(state.files)) {
    for (const item of state.files) {
      const file = typeof item === "string" ? { p: item, m: "" } : item;
      if (file && file.p) offlineIndex.set(file.p, file.m || "");
    }
  }
  offlineIndexReady = true;
}

async function readOfflineState() {
  if (offlineIndexReady) return stateCache;
  try {
    const cache = await caches.open(OFFLINE_CACHE);
    const response = await cache.match(OFFLINE_STATE);
    const state = response ? await response.json() : null;
    setOfflineState(state);
    return state;
  } catch {
    setOfflineState(null);
    return null;
  }
}

async function writeOfflineState(detail) {
  try {
    const cache = await caches.open(OFFLINE_CACHE);
    await cache.put(OFFLINE_STATE, new Response(JSON.stringify(detail), {
      headers: { "Content-Type": "application/json" },
    }));
    setOfflineState(detail);
  } catch {}
}

async function getOfflineStatus() {
  const stored = await readOfflineState();
  if (download.running || download.error || download.cancelled) {
    return { ...downloadDetail(), mode: "cache" };
  }
  // Папка на диске принадлежит пользователю: её файлы не привязаны к версии
  // сборки и продолжают работать после обновления приложения.
  if (stored && (stored.mode === "folder" || stored.version === VERSION)) {
    return { ...stored, status: stored.failedFiles ? "error" : (stored.status || "done") };
  }
  return {
    status: "idle",
    mode: "cache",
    version: VERSION,
    totalFiles: stored?.totalFiles || 0,
    doneFiles: 0,
    totalBytes: stored?.totalBytes || 0,
    doneBytes: 0,
    failedFiles: 0,
    error: "",
  };
}

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith(CACHE_PREFIX) && key !== SHELL_CACHE && !RUNTIME_CACHES.includes(key))
      .map((key) => caches.delete(key)));
    // Полная библиотека в кэше привязана к версии сборки: при обновлении её
    // нужно скачать заново. Папка пользователя при этом сохраняется.
    const state = await readOfflineState();
    if (state && state.version !== VERSION) {
      if (state.mode === "folder") {
        const cache = await caches.open(OFFLINE_CACHE);
        const entries = await cache.keys();
        await Promise.all(entries.filter((req) => req.url !== OFFLINE_STATE).map((req) => cache.delete(req)));
        const refreshed = { ...state, version: VERSION };
        await writeOfflineState(refreshed);
      } else {
        await caches.delete(OFFLINE_CACHE);
        setOfflineState(null);
      }
    }
    await self.clients.claim();
  })());
});

/* ---------- полная офлайн-библиотека в Cache API ---------- */

let download = {
  running: false,
  cancelled: false,
  version: VERSION,
  totalFiles: 0,
  doneFiles: 0,
  totalBytes: 0,
  doneBytes: 0,
  savedFiles: 0,
  skippedFiles: 0,
  failedFiles: 0,
  currentFile: "",
  currentGroup: "",
  currentName: "",
  phase: "idle",
  error: "",
  startedAt: 0,
  abort: null,
};
let lastBroadcast = 0;

function downloadStatus() {
  if (download.running) return "downloading";
  if (download.cancelled) return "cancelled";
  if (download.error) return "error";
  return download.doneFiles && download.doneFiles >= download.totalFiles && download.totalFiles > 0 ? "done" : "idle";
}

function downloadDetail(extra = {}) {
  const elapsed = download.startedAt ? Math.max(1, Date.now() - download.startedAt) : 1;
  const speed = download.doneBytes / (elapsed / 1000);
  const eta = speed > 0 ? Math.max(0, Math.round((download.totalBytes - download.doneBytes) / speed)) : 0;
  return {
    status: downloadStatus(),
    mode: "cache",
    version: download.version,
    totalFiles: download.totalFiles,
    doneFiles: download.doneFiles,
    totalBytes: download.totalBytes,
    doneBytes: download.doneBytes,
    savedFiles: download.savedFiles,
    skippedFiles: download.skippedFiles,
    failedFiles: download.failedFiles,
    currentFile: download.currentFile,
    currentGroup: download.currentGroup,
    currentName: download.currentName,
    phase: download.phase,
    speed: Math.round(speed),
    eta,
    error: download.error,
    ...extra,
  };
}

async function broadcastProgress(force = false) {
  const now = Date.now();
  if (!force && now - lastBroadcast < 150) return;
  lastBroadcast = now;
  const detail = downloadDetail();
  const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const client of clients) client.postMessage({ type: "ZQWY_OFFLINE_PROGRESS", detail });
}

function relativePath(url) {
  if (!url.pathname.startsWith(ROOT_PATH)) return "";
  try { return decodeURIComponent(url.pathname.slice(ROOT_PATH.length)); } catch { return ""; }
}

function cleanRequest(request) {
  // Cache API запрещает no-store, а SPA-переходы и часть данных используют его.
  // Range-запросы (медиа) нельзя класть в Cache API как есть, поэтому кэшируем
  // их по базовому URL без Range.
  const headers = new Headers(request.headers);
  headers.delete("range");
  return new Request(request.url, {
    method: "GET",
    headers,
    credentials: "same-origin",
    redirect: "follow",
  });
}

async function cacheOfflineFile(entry, version, signal) {
  const url = new URL(entry.url, self.location.href).href;
  const request = new Request(url, { credentials: "same-origin", redirect: "follow" });
  const cache = await caches.open(OFFLINE_CACHE);
  const existing = await cache.match(url);
  if (existing && existing.headers.get("X-Zqwy-Offline-Version") === version) return "skipped";
  const response = await fetch(request, { credentials: "same-origin", redirect: "follow", signal });
  if (!response || !response.ok || response.type !== "basic") {
    throw new Error("HTTP " + (response ? response.status : 0));
  }
  const headers = new Headers(response.headers);
  headers.set("X-Zqwy-Offline-Version", version);
  headers.set("X-Zqwy-Cached-At", String(Date.now()));
  await cache.put(request, new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  }));
  return "saved";
}

async function startOfflineDownload() {
  if (download.running) return downloadDetail();
  let manifest;
  try {
    const response = await fetch(OFFLINE_MANIFEST, { cache: "no-store" });
    if (!response.ok) throw new Error("манифест недоступен");
    manifest = await response.json();
  } catch (error) {
    download.error = "Не удалось получить список файлов для офлайн-загрузки";
    await broadcastProgress(true);
    return downloadDetail();
  }

  const files = Array.isArray(manifest.files) ? manifest.files : [];
  const controller = new AbortController();
  download = {
    running: true,
    cancelled: false,
    version: manifest.version || VERSION,
    totalFiles: files.length,
    doneFiles: 0,
    totalBytes: files.reduce((sum, f) => sum + (Number(f.bytes) || 0), 0),
    doneBytes: 0,
    savedFiles: 0,
    skippedFiles: 0,
    failedFiles: 0,
    currentFile: "",
    currentGroup: "",
    currentName: "",
    phase: "downloading",
    error: "",
    startedAt: Date.now(),
    abort: controller,
  };
  await broadcastProgress(true);

  const CONCURRENCY = 10;
  let next = 0;
  async function worker() {
    while (next < files.length) {
      if (download.cancelled || controller.signal.aborted) return;
      const entry = files[next++];
      const url = new URL(entry.url, self.location.href);
      const rel = relativePath(url);
      download.currentFile = rel;
      download.currentGroup = entry.group || "";
      download.currentName = rel.split("/").pop() || rel;

      let lastError = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const action = await cacheOfflineFile(entry, download.version, controller.signal);
          if (action === "saved") download.savedFiles += 1;
          else download.skippedFiles += 1;
          lastError = null;
          break;
        } catch (error) {
          lastError = error;
          if (download.cancelled || controller.signal.aborted) return;
          if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 250));
        }
      }
      if (lastError) download.failedFiles += 1;
      download.doneFiles += 1;
      download.doneBytes += Number(entry.bytes) || 0;
      await broadcastProgress();
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, files.length) }, worker));
  } finally {
    download.running = false;
    download.abort = null;
    download.phase = "finalizing";
    download.currentFile = "";
    download.currentGroup = "";
    download.currentName = "";
    if (download.cancelled) download.error = "Загрузка отменена";
    const detail = downloadDetail();
    await writeOfflineState({
      ...detail,
      mode: "cache",
      files: files.map((entry) => ({
        p: relativePath(new URL(entry.url, self.location.href)),
        m: entry.mime || "",
      })),
    });
    download.phase = downloadStatus();
    await broadcastProgress(true);
  }
  return downloadDetail();
}

async function clearOfflineLibrary() {
  download.abort?.abort();
  download.cancelled = false;
  download.running = false;
  download.error = "";
  download.doneFiles = 0;
  download.doneBytes = 0;
  download.savedFiles = 0;
  download.skippedFiles = 0;
  download.failedFiles = 0;
  download.currentFile = "";
  download.currentGroup = "";
  download.currentName = "";
  download.phase = "idle";
  await caches.delete(OFFLINE_CACHE);
  setOfflineState(null);
  await broadcastProgress(true);
  return downloadDetail();
}

/* ---------- мост к выбранной пользователем папке ---------- */

const folderRequests = new Map();
let folderRequestSeq = 0;

function askFolderClient(rel, range, contentType) {
  return new Promise((resolve) => {
    const requestId = ++folderRequestSeq;
    const timer = setTimeout(() => {
      folderRequests.delete(requestId);
      resolve(null);
    }, 8000);
    folderRequests.set(requestId, { resolve, timer });
    self.clients.matchAll({ type: "window" }).then((clients) => {
      if (!clients.length) {
        clearTimeout(timer);
        folderRequests.delete(requestId);
        resolve(null);
        return;
      }
      // Несколько открытых вкладок могут держать папку: FIRST ответивший побеждает.
      for (const client of clients.slice(0, 2)) {
        client.postMessage({ type: "ZQWY_FOLDER_READ", requestId, path: rel, range, contentType });
      }
    }).catch(() => {
      clearTimeout(timer);
      folderRequests.delete(requestId);
      resolve(null);
    });
  });
}

function folderResponse(result, fallbackType) {
  if (!result || !result.ok || !result.data) return null;
  const headers = new Headers();
  headers.set("Content-Type", result.contentType || fallbackType || "application/octet-stream");
  headers.set("Accept-Ranges", "bytes");
  headers.set("X-Zqwy-Source", "folder");
  if (result.lastModified) headers.set("Last-Modified", new Date(result.lastModified).toUTCString());
  if (result.status === 206) {
    headers.set("Content-Range", "bytes " + result.start + "-" + result.end + "/" + result.total);
    headers.set("Content-Length", String(result.data.byteLength));
    return new Response(result.data, { status: 206, statusText: "Partial Content", headers });
  }
  headers.set("Content-Length", String(result.data.byteLength));
  return new Response(result.data, { status: 200, headers });
}

self.addEventListener("message", (event) => {
  if (!event.data) return;
  const data = event.data;
  const reply = (type, detail) => {
    try { event.source?.postMessage({ type, detail }); } catch {}
  };
  if (data.type === "SKIP_WAITING") {
    self.skipWaiting();
  } else if (data.type === "ZQWY_FOLDER_READ_RESULT") {
    const pending = folderRequests.get(data.requestId);
    if (pending) {
      clearTimeout(pending.timer);
      folderRequests.delete(data.requestId);
      pending.resolve(data);
    }
  } else if (data.type === "GET_OFFLINE_STATUS") {
    event.waitUntil(getOfflineStatus().then((detail) => reply("ZQWY_OFFLINE_STATUS", detail)));
  } else if (data.type === "DOWNLOAD_OFFLINE") {
    event.waitUntil(startOfflineDownload().then((detail) => reply("ZQWY_OFFLINE_STATUS", detail)));
  } else if (data.type === "CANCEL_OFFLINE_DOWNLOAD") {
    download.cancelled = true;
    download.abort?.abort();
    event.waitUntil(broadcastProgress(true));
  } else if (data.type === "CLEAR_OFFLINE") {
    event.waitUntil(clearOfflineLibrary().then((detail) => reply("ZQWY_OFFLINE_STATUS", detail)));
  } else if (data.type === "UPDATE_OFFLINE_STATE") {
    const detail = data.detail || {};
    event.waitUntil((async () => {
      if (detail.mode === "folder") {
        const state = {
          status: detail.status || "done",
          mode: "folder",
          folderName: detail.folderName || "",
          version: detail.version || VERSION,
          totalFiles: Number(detail.totalFiles) || 0,
          doneFiles: Number(detail.doneFiles) || 0,
          totalBytes: Number(detail.totalBytes) || 0,
          doneBytes: Number(detail.doneBytes) || 0,
          savedFiles: Number(detail.savedFiles) || 0,
          skippedFiles: Number(detail.skippedFiles) || 0,
          failedFiles: Number(detail.failedFiles) || 0,
          error: detail.error || "",
          files: Array.isArray(detail.files) ? detail.files : [],
        };
        await writeOfflineState(state);
      }
      await broadcastProgress(true);
    })());
  }
});

/* ---------- стратегии кэширования ---------- */

function parseRange(rangeHeader, total) {
  const match = /^bytes=(\\d*)-(\\d*)$/i.exec(String(rangeHeader || "").trim());
  if (!match) return null;
  let start = match[1] === "" ? NaN : Number(match[1]);
  let end = match[2] === "" ? NaN : Number(match[2]);
  if (Number.isNaN(start)) {
    const suffix = Number.isNaN(end) ? 0 : end;
    start = Math.max(0, total - suffix);
    end = total - 1;
  } else if (Number.isNaN(end)) {
    end = total - 1;
  }
  if (start < 0 || end < start || start >= total) return null;
  return { start, end: Math.min(end, total - 1) };
}

async function rangeResponse(request, response) {
  const range = request.headers.get("range");
  if (!range || !response || response.status !== 200) return response;
  // Blob.slice читает только запрошенный участок: раньше response.arrayBuffer()
  // поднимал в память весь трек (до ~100 МБ) на КАЖДЫЙ Range-запрос плеера.
  const blob = await response.blob();
  const total = blob.size;
  const parsed = parseRange(range, total);
  if (!parsed) return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + total } });
  const body = await blob.slice(parsed.start, parsed.end + 1).arrayBuffer();
  const headers = new Headers(response.headers);
  headers.set("Content-Range", "bytes " + parsed.start + "-" + parsed.end + "/" + total);
  headers.set("Content-Length", String(body.byteLength));
  headers.set("Accept-Ranges", "bytes");
  return new Response(body, { status: 206, statusText: "Partial Content", headers });
}

// Обрезка кэшей раньше запускалась на КАЖДОМ запросе и обходила сотни записей
// в event.waitUntil, из-за чего локальная навигация подтормаживала. Теперь она
// отложенная, объединённая и запускается не чаще раза в минуту.
let pruneTimer = 0;
let lastPruneAt = 0;
const pruneQueue = new Set();

function schedulePrune(cacheName) {
  pruneQueue.add(cacheName);
  if (pruneTimer) return;
  const run = async () => {
    pruneTimer = 0;
    const wait = 60000 - (Date.now() - lastPruneAt);
    if (wait > 0) {
      pruneTimer = setTimeout(run, wait);
      return;
    }
    lastPruneAt = Date.now();
    const names = [...pruneQueue];
    pruneQueue.clear();
    await Promise.all(names.map(pruneRuntimeCache));
  };
  pruneTimer = setTimeout(run, 2000);
}

async function putInRuntime(request, response, cacheName) {
  if (!response || !response.ok || response.type !== "basic") return;
  try {
    const cache = await caches.open(cacheName);
    const headers = new Headers(response.headers);
    headers.set("X-Zqwy-Cached-At", String(Date.now()));
    // ПотоковыйResponseBody напрямую в Cache API: без полного копирования
    // Workers/ArrayBuffer на каждый ассет.
    await cache.put(cleanRequest(request), new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    }));
    schedulePrune(cacheName);
  } catch (error) {}
}

async function pruneRuntimeCache(cacheName) {
  const limits = CACHE_LIMITS[cacheName];
  if (!limits) return;
  const cache = await caches.open(cacheName);
  const entries = await cache.keys();
  const now = Date.now();
  let totalBytes = 0;
  const kept = [];

  for (const request of entries) {
    const response = await cache.match(request);
    if (!response) {
      await cache.delete(request);
      continue;
    }
    const cachedAt = Number(response.headers.get("X-Zqwy-Cached-At") || 0);
    if (cachedAt && now - cachedAt > limits.maxAge) {
      await cache.delete(request);
      continue;
    }
    const size = Number(response.headers.get("Content-Length") || 0);
    kept.push({ request, cachedAt, size });
  }

  kept.sort((a, b) => (b.cachedAt || 0) - (a.cachedAt || 0));
  const allowed = kept.slice(0, limits.maxEntries);
  for (const entry of kept.slice(limits.maxEntries)) await cache.delete(entry.request);
  for (const entry of allowed) totalBytes += entry.size;
  if (totalBytes > limits.maxBytes) {
    for (const entry of allowed.reverse()) {
      await cache.delete(entry.request);
      totalBytes -= entry.size;
      if (totalBytes <= limits.maxBytes) break;
    }
  }
}

async function matchFresh(cacheName, request) {
  const cache = await caches.open(cacheName);
  // Поиск по URL-строке не создаёт новый Request/Headers на каждый запрос.
  const response = await cache.match(request.url, { ignoreSearch: true });
  if (!response) return null;
  const maxAge = CACHE_LIMITS[cacheName]?.maxAge;
  if (!maxAge) return response;
  const cachedAt = Number(response.headers.get("X-Zqwy-Cached-At") || 0);
  if (cachedAt && Date.now() - cachedAt > maxAge) {
    await cache.delete(request.url);
    return null;
  }
  return response;
}

function isDocumentRequest(request, url) {
  if (request.mode === "navigate" || request.destination === "document") return true;
  return url.pathname.endsWith("/") || url.pathname.endsWith(".html") || url.pathname.endsWith(".htm");
}

async function offlineMatch(request) {
  const cache = await caches.open(OFFLINE_CACHE);
  return await cache.match(request.url, { ignoreSearch: true });
}

// Кэши версионированы номером сборки: если файл есть в кэше текущей версии,
// он уже актуален. Network-first здесь давал только лишнюю задержку (особенно
// заметную при медленной/пропадающей сети), поэтому отдаём локальный файл сразу.
async function cacheFirstRuntime(event, cacheName) {
  const request = event.request;
  const cached = await matchFresh(cacheName, request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response && response.ok) event.waitUntil(putInRuntime(request, response.clone(), cacheName));
    return response;
  } catch (error) {
    const any = await caches.open(cacheName)
      .then((cache) => cache.match(request.url, { ignoreSearch: true }))
      .catch(() => null);
    if (any) return any;
    if (isDocumentRequest(request, new URL(request.url))) {
      const index = await caches.match(new URL("index.html", self.location.href).href);
      if (index) return index;
    }
    return Response.error();
  }
}

async function mediaCacheFirst(event, offlineCached = null) {
  const request = event.request;
  const cached = offlineCached || await caches.match(request.url, { ignoreSearch: true });
  if (cached) {
    if (request.headers.has("range")) return rangeResponse(request, cached.clone());
    return cached;
  }
  try {
    const response = await fetch(request);
    if (response && (response.ok || response.status === 206) && response.type === "basic") {
      const full = response.status === 206 ? await fetch(cleanRequest(request)) : response.clone();
      if (full && full.ok) event.waitUntil(putInRuntime(request, full.clone(), MEDIA_CACHE));
    }
    return response;
  } catch (error) {
    return Response.error();
  }
}

async function runtimeStrategy(event, url) {
  const request = event.request;
  const isMedia = MEDIA_RE.test(url.pathname) || url.pathname.includes("/src/tracks/");
  if (isMedia) return mediaCacheFirst(event);
  if (url.pathname.includes("/modules/game/")) return fetch(request);
  if (isDocumentRequest(request, url)) return cacheFirstRuntime(event, HTML_CACHE);
  if (url.pathname.endsWith(".json")) return cacheFirstRuntime(event, JSON_CACHE);
  return cacheFirstRuntime(event, STATIC_CACHE);
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  let url;
  try { url = new URL(request.url); } catch (error) { return; }
  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    // Индекс офлайн-библиотеки загружается один раз в память и не требует
    // обращения к Cache API для посторонних URL.
    const state = await readOfflineState();
    const rel = relativePath(url);
    const mime = rel ? offlineIndex.get(rel) : "";
    const isOfflineFile = !!rel && !!mime;

    if (isOfflineFile && state?.mode === "folder") {
      // Выбранная пользователем папка — источник правды: правки на диске видны сразу,
      // а Range-запросы читаются с диска точечно (без загрузки всего трека в память).
      const fromFolder = await askFolderClient(rel, request.headers.get("range") || "", mime);
      const response = folderResponse(fromFolder, mime);
      if (response) return response;
      const cached = await offlineMatch(request);
      if (cached) return cached;
      return runtimeStrategy(event, url);
    }
    if (isOfflineFile) {
      const cached = await offlineMatch(request);
      if (cached) return cached;
      return runtimeStrategy(event, url);
    }
    return runtimeStrategy(event, url);
  })());
});
`;
}

function injectIntoHtml(file) {
  const html = fs.readFileSync(file, "utf8");
  if (html.includes(MARKER)) return false;

  const relativeDir = path.relative(path.dirname(file), DIST_DIR).split(path.sep).join("/");
  const prefix = relativeDir ? relativeDir + "/" : "./";
  const tags = [
    `<!-- ${MARKER} -->`,
    `<link rel="manifest" href="${prefix}manifest.webmanifest" ${MARKER}>`,
    `<meta name="theme-color" content="#000000" ${MARKER}>`,
    `<link rel="apple-touch-icon" href="${prefix}src/icons/apple-touch-icon.png" ${MARKER}>`,
    `<script type="module" src="${prefix}scripts/pwa.js" ${MARKER}></script>`,
  ].join("\n  ");

  let updated;
  if (/<\/head\s*>/i.test(html)) {
    updated = html.replace(/<\/head\s*>/i, (closing) => `  ${tags}\n  ${closing}`);
  } else {
    updated = `  ${tags}\n` + html;
  }
  fs.writeFileSync(file, updated);
  return true;
}

function buildOfflineManifest(files, version) {
  const skipped = new Set(["sw.js", "data/offline-manifest.json", "data/zqwy-offline-state.json"]);
  const list = files
    .filter((file) => !skipped.has(file.relative))
    .sort((a, b) => a.relative.localeCompare(b.relative))
    .map((file) => ({
      url: "./" + file.relative.split("/").map(encodeURIComponent).join("/"),
      name: path.basename(file.relative),
      group: groupFor(file.relative),
      mime: mimeFor(file.relative),
      bytes: file.size,
    }));
  const manifest = {
    version,
    generatedAt: Date.now(),
    totalFiles: list.length,
    totalBytes: list.reduce((sum, entry) => sum + entry.bytes, 0),
    files: list,
  };
  fs.writeFileSync(
    path.join(DIST_DIR, "data/offline-manifest.json"),
    JSON.stringify(manifest) + "\n"
  );
  return manifest;
}

export function buildPwa() {
  if (!fs.existsSync(DIST_DIR)) {
    throw new Error(`нет директории сборки ${DIST_DIR}`);
  }

  const files = walk(DIST_DIR);
  const version = readVersion();
  const criticalCandidates = [
    "./index.html",
    "./manifest.webmanifest",
    "./scripts/pwa.js",
    "./scripts/transition.js",
    "./scripts/menu.js",
    "./styles/base.css",
    "./styles/home.css",
    "./styles/menu/menu.css",
    "./styles/menu/menu_logo.css",
    "./src/icons/favicon.ico",
    "./src/icons/icon-192.png",
    "./src/icons/icon-512.png",
    "./src/icons/icon-maskable-512.png",
    "./src/icons/apple-touch-icon.png",
  ];
  for (const file of files) {
    if (/^scripts\/(?:menu|transition)\/.*\.js$/i.test(file.relative)) {
      criticalCandidates.push("./" + file.relative);
    }
  }
  const available = new Set(files.map((file) => "./" + file.relative));
  const critical = criticalCandidates.filter((file) => available.has(file));

  let injected = 0;
  for (const file of files) {
    if (!/\.html?$/i.test(file.relative)) continue;
    if (SKIP_INJECTION.has(file.relative)) continue;
    if (injectIntoHtml(file.full)) injected += 1;
  }

  const allFiles = walk(DIST_DIR);
  const offlineManifest = buildOfflineManifest(allFiles, version);
  fs.writeFileSync(path.join(DIST_DIR, "sw.js"), swSource(version, critical));

  const bytes = allFiles
    .filter((file) => critical.includes("./" + file.relative))
    .reduce((sum, file) => sum + file.size, 0);

  console.log(`PWA: версия кэша ${version}`);
  console.log(`PWA: обязательный precache ${critical.length} файлов, ${(bytes / 1048576).toFixed(1)} МБ`);
  console.log(`PWA: полная офлайн-библиотека ${offlineManifest.totalFiles} файлов, ${(offlineManifest.totalBytes / 1048576).toFixed(1)} МБ`);
  console.log(`PWA: регистрация добавлена на ${injected} HTML-страниц`);
  return { critical, injected, precacheBytes: bytes, offlineManifest };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    buildPwa();
  } catch (error) {
    console.error(`Ошибка: ${error.message}`);
    process.exit(1);
  }
}

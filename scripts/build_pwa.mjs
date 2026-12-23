#!/usr/bin/env node
/* Генератор PWA-слоя в уже собранном dist/.
   Вызывается build_dist.sh после минификации: создаёт sw.js со списком
   precache и добавляет manifest/иконки/регистрацию во все HTML-страницы. */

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

export function swSource(version, critical) {
  return `/* Сгенерировано scripts/build_pwa.mjs — не редактировать вручную. */
const VERSION = ${JSON.stringify(version)};
const CACHE_PREFIX = "zqwy-";
const SHELL_CACHE = CACHE_PREFIX + "shell-" + VERSION;
const HTML_CACHE = CACHE_PREFIX + "html-" + VERSION;
const JSON_CACHE = CACHE_PREFIX + "json-" + VERSION;
const STATIC_CACHE = CACHE_PREFIX + "static-" + VERSION;
// Музыка кэшируется по факту прослушивания, чтобы PWA работал локально офлайн.
const MEDIA_CACHE = CACHE_PREFIX + "media";
const RUNTIME_CACHES = [HTML_CACHE, JSON_CACHE, STATIC_CACHE, MEDIA_CACHE];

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

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith(CACHE_PREFIX) && key !== SHELL_CACHE && !RUNTIME_CACHES.includes(key))
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (!event.data) return;
  if (event.data.type === "SKIP_WAITING") self.skipWaiting();
});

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

function parseRange(rangeHeader, total) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(String(rangeHeader || "").trim());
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
  const buffer = await response.arrayBuffer();
  const total = buffer.byteLength;
  const parsed = parseRange(range, total);
  if (!parsed) return response;
  const body = buffer.slice(parsed.start, parsed.end + 1);
  const headers = new Headers(response.headers);
  headers.set("Content-Range", "bytes " + parsed.start + "-" + parsed.end + "/" + total);
  headers.set("Content-Length", String(body.byteLength));
  headers.set("Accept-Ranges", "bytes");
  return new Response(body, { status: 206, statusText: "Partial Content", headers });
}

async function putInRuntime(request, response, cacheName) {
  if (!response || !response.ok || response.type !== "basic") return;
  try {
    const cache = await caches.open(cacheName);
    const headers = new Headers(response.headers);
    headers.set("X-Zqwy-Cached-At", String(Date.now()));
    const body = await response.arrayBuffer();
    headers.set("Content-Length", String(body.byteLength));
    const cachedResponse = new Response(body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
    await cache.put(cleanRequest(request), cachedResponse);
    await pruneRuntimeCache(cacheName);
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
  for (const entry of allowed) {
    totalBytes += entry.size;
  }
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
  const response = await cache.match(cleanRequest(request), { ignoreSearch: true });
  if (!response) return null;
  const maxAge = CACHE_LIMITS[cacheName]?.maxAge;
  if (!maxAge) return response;
  const cachedAt = Number(response.headers.get("X-Zqwy-Cached-At") || 0);
  if (cachedAt && Date.now() - cachedAt > maxAge) {
    await cache.delete(cleanRequest(request));
    return null;
  }
  return response;
}

function isDocumentRequest(request, url) {
  if (request.mode === "navigate" || request.destination === "document") return true;
  return url.pathname.endsWith("/") || url.pathname.endsWith(".html") || url.pathname.endsWith(".htm");
}

async function networkFirst(event) {
  const request = event.request;
  try {
    const response = await fetch(request);
    if (response && response.ok) event.waitUntil(putInRuntime(request, response.clone(), HTML_CACHE));
    return response;
  } catch (error) {
    const url = new URL(request.url);
    const cached = await matchFresh(HTML_CACHE, request);
    if (cached) return cached;
    const indexUrl = url.pathname.endsWith("/")
      ? new URL("index.html", url)
      : new URL(url.pathname + "/index.html", url);
    const index = await caches.match(indexUrl.href);
    if (index) return index;
    const root = await caches.match(new URL("index.html", self.location.href).href);
    return root || Response.error();
  }
}

// Стили и мелкие метаданные должны обновляться в первый же заход после
// публикации: layout-правки и номер сборки в build-info.json иначе остаются
// в старом кэше до второй перезагрузки. Офлайн работает из precache/runtime.
async function networkFirstCached(event) {
  const request = event.request;
  try {
    const response = await fetch(request);
    if (response && response.ok) event.waitUntil(putInRuntime(request, response.clone(), JSON_CACHE));
    return response;
  } catch (error) {
    return await matchFresh(JSON_CACHE, request) || Response.error();
  }
}

async function cacheFirst(event) {
  const request = event.request;
  const shellCache = await caches.open(SHELL_CACHE);
  const shellResponse = await shellCache.match(cleanRequest(request));
  if (shellResponse) return shellResponse;
  const responseFromCache = await matchFresh(STATIC_CACHE, request);
  if (responseFromCache) return responseFromCache;
  try {
    const response = await fetch(request);
    if (response && response.ok) event.waitUntil(putInRuntime(request, response.clone(), STATIC_CACHE));
    return response;
  } catch (error) {
    return Response.error();
  }
}

async function mediaCacheFirst(event) {
  const request = event.request;
  const cached = await caches.match(cleanRequest(request), { ignoreSearch: true });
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
    if (cached) {
      if (request.headers.has("range")) return rangeResponse(request, cached.clone());
      return cached;
    }
    return Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  let url;
  try { url = new URL(request.url); } catch (error) { return; }
  if (url.origin !== self.location.origin) return;

  // Музыка: при онлайне грузим из сети, но сохраняем ответ для локального
  // офлайн-прослушивания. Тяжёлые ассеты игр по-прежнему остаются онлайн.
  if (MEDIA_RE.test(url.pathname) || url.pathname.includes("/src/tracks/")) {
    event.respondWith(mediaCacheFirst(event));
    return;
  }
  if (url.pathname.includes("/modules/game/")) return;

  if (isDocumentRequest(request, url)) {
    event.respondWith(networkFirst(event));
  } else if (url.pathname.endsWith(".json")) {
    event.respondWith(networkFirstCached(event));
  } else {
    event.respondWith(cacheFirst(event));
  }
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

  fs.writeFileSync(path.join(DIST_DIR, "sw.js"), swSource(version, critical));

  let injected = 0;
  for (const file of files) {
    if (!/\.html?$/i.test(file.relative)) continue;
    if (SKIP_INJECTION.has(file.relative)) continue;
    if (injectIntoHtml(file.full)) injected += 1;
  }

  const bytes = files
    .filter((file) => critical.includes("./" + file.relative))
    .reduce((sum, file) => sum + file.size, 0);

  console.log(`PWA: версия кэша ${version}`);
  console.log(`PWA: обязательный precache ${critical.length} файлов, ${(bytes / 1048576).toFixed(1)} МБ`);
  console.log(`PWA: регистрация добавлена на ${injected} HTML-страниц`);
  return { critical, injected, precacheBytes: bytes };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    buildPwa();
  } catch (error) {
    console.error(`Ошибка: ${error.message}`);
    process.exit(1);
  }
}

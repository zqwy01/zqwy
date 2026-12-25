import test from "node:test";
import assert from "node:assert/strict";

import { swSource } from "../build_pwa.mjs";

test("PWA precache contains only the supplied shell and critical modules", () => {
  const critical = [
    "./index.html",
    "./manifest.webmanifest",
    "./scripts/pwa.js",
    "./styles/base.css",
    "./src/icons/icon-192.png",
  ];
  const source = swSource("1.0.0.1", critical);

  assert.match(source, /const CRITICAL = \["\.\/index\.html"/);
  assert.match(source, /const HTML_CACHE = CACHE_PREFIX \+ "html-" \+ VERSION/);
  assert.match(source, /const JSON_CACHE = CACHE_PREFIX \+ "json-" \+ VERSION/);
  assert.match(source, /const STATIC_CACHE = CACHE_PREFIX \+ "static-" \+ VERSION/);
  assert.doesNotMatch(source, /PREFETCH/);
  assert.doesNotMatch(source, /precision-precache|720 файлов|26 МБ/);
  assert.match(source, /MEDIA_RE/);
  assert.match(source, /modules\/game\//);
  assert.match(source, /cacheFirstRuntime\(event, HTML_CACHE\)/);
  assert.match(source, /cacheFirstRuntime\(event, JSON_CACHE\)/);
  assert.match(source, /cacheFirstRuntime\(event, STATIC_CACHE\)/);
  assert.match(source, /maxEntries: 30/);
  assert.match(source, /maxEntries: 100/);
  assert.match(source, /maxEntries: 250/);
});

test("PWA service worker supports downloading the full offline library", () => {
  const source = swSource("1.0.0.1", ["./index.html"]);

  assert.match(source, /const OFFLINE_CACHE = CACHE_PREFIX \+ "library"/);
  assert.match(source, /const OFFLINE_MANIFEST = new URL\("data\/offline-manifest\.json"/);
  assert.match(source, /data\.type === "DOWNLOAD_OFFLINE"/);
  assert.match(source, /data\.type === "CANCEL_OFFLINE_DOWNLOAD"/);
  assert.match(source, /data\.type === "CLEAR_OFFLINE"/);
  assert.match(source, /ZQWY_OFFLINE_PROGRESS/);
  assert.match(source, /rangeResponse/);
  assert.match(source, /X-Zqwy-Offline-Version/);
});

test("offline progress reports the current file, group, bytes, speed and ETA", () => {
  const source = swSource("1.0.0.1", ["./index.html"]);

  assert.match(source, /currentFile: download\.currentFile/);
  assert.match(source, /currentGroup: download\.currentGroup/);
  assert.match(source, /doneBytes: download\.doneBytes/);
  assert.match(source, /speed: Math\.round\(speed\)/);
  assert.match(source, /eta,/);
  assert.match(source, /download\.currentFile = rel/);
  assert.match(source, /download\.currentGroup = entry\.group/);
  assert.match(source, /broadcastProgress\(\)/);
});

test("service worker reads the user-selected folder through the page bridge", () => {
  const source = swSource("1.0.0.1", ["./index.html"]);

  assert.match(source, /ZQWY_FOLDER_READ/);
  assert.match(source, /ZQWY_FOLDER_READ_RESULT/);
  assert.match(source, /data\.type === "UPDATE_OFFLINE_STATE"/);
  assert.match(source, /state\?\.mode === "folder"/);
  assert.match(source, /new Response\(result\.data, \{ status: 206/);
});

test("local requests are served cache-first with throttled pruning and sliced Range reads", () => {
  const source = swSource("1.0.0.1", ["./index.html"]);

  assert.match(source, /cacheFirstRuntime\(event, HTML_CACHE\)/);
  assert.match(source, /cacheFirstRuntime\(event, JSON_CACHE\)/);
  assert.match(source, /schedulePrune\(cacheName\)/);
  assert.match(source, /60000 - \(Date\.now\(\) - lastPruneAt\)/);
  assert.match(source, /blob\.slice\(parsed\.start, parsed\.end \+ 1\)\.arrayBuffer\(\)/);
  assert.match(source, /cache\.match\(request\.url, \{ ignoreSearch: true \}\)/);
  assert.doesNotMatch(source, /async function networkFirst/);
});

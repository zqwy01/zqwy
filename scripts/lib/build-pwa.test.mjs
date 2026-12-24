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
  assert.match(source, /matchFresh\(HTML_CACHE/);
  assert.match(source, /matchFresh\(JSON_CACHE/);
  assert.match(source, /matchFresh\(STATIC_CACHE/);
  assert.match(source, /maxEntries: 30/);
  assert.match(source, /maxEntries: 100/);
  assert.match(source, /maxEntries: 250/);
});

test("PWA service worker supports downloading the full offline library", () => {
  const source = swSource("1.0.0.1", ["./index.html"]);

  assert.match(source, /const OFFLINE_CACHE = CACHE_PREFIX \+ "library"/);
  assert.match(source, /const OFFLINE_MANIFEST = new URL\("data\/offline-manifest\.json"/);
  assert.match(source, /event\.data\.type === "DOWNLOAD_OFFLINE"/);
  assert.match(source, /event\.data\.type === "CANCEL_OFFLINE_DOWNLOAD"/);
  assert.match(source, /event\.data\.type === "CLEAR_OFFLINE"/);
  assert.match(source, /ZQWY_OFFLINE_PROGRESS/);
  assert.match(source, /rangeResponse/);
  assert.match(source, /X-Zqwy-Offline-Version/);
});

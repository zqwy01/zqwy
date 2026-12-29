#!/usr/bin/env node
/*
 * Проверяет, какие ссылки Bandcamp реально ведут на существующие релизы,
 * и сохраняет результат в dev/data/bandcamp-status.json.
 *
 * Источники кандидатов:
 *   - ${BANDCAMP_ORIGIN}/music (опубликованные релизы),
 *   - точные адреса из dev/modules/music/scripts/page/bandcamp.mjs,
 *   - данные JSON-LD опубликованных страниц (название релиза и треков).
 *
 * Каждый адрес проверяется HEAD-запросом; по названиям из JSON-LD статус
 * сопоставляется с конкретными альбомами/треками каталога
 * (dev/data/music-catalog.json). Это не даёт одноимённым трекам из разных
 * релизов случайно получить чужую ссылку.
 *
 * Если сеть недоступна или проверка не уложилась в лимит времени, существующий
 * файл статуса НЕ перезаписывается: сборка остаётся воспроизводимой офлайн
 * и не отключает уже проверенные кнопки.
 *
 * Запускается из scripts/build_dist.sh и вручную:
 *   npm run bandcamp:status
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  bandcampCatalogKey,
  bandcampExactReleaseUrl,
  bandcampExactTrackUrl,
  normalize,
} from "../dev/modules/music/scripts/page/bandcamp.mjs";
import { loadMusicPlatforms } from "./lib/music-platforms.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROJECT = path.resolve(HERE, "..");
const CATALOG_FILE = path.join(PROJECT, "dev", "data", "music-catalog.json");
const STATUS_FILE = path.join(PROJECT, "dev", "data", "bandcamp-status.json");

const platforms = loadMusicPlatforms();
const ORIGIN = String(process.env.BANDCAMP_ORIGIN || platforms.bandcamp?.origin || "").replace(/\/$/, "");
const MUSIC_URL = ORIGIN ? `${ORIGIN}/music` : "";
const CONCURRENCY = 6;
const REQUEST_TIMEOUT_MS = 7000;
const TOTAL_BUDGET_MS = 120_000;

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function candidateUrlsFromMusicPage(html) {
  const urls = new Set();
  const escaped = ORIGIN.replace(/[.*+?^${}()|[\\]\\]/g, "\\$&");
  const pattern = new RegExp(`(?:${escaped})?(\\/(?:album|track)\\/[A-Za-z0-9._-]+)`, "g");
  for (const match of String(html || "").matchAll(pattern)) {
    urls.add(`${ORIGIN}${match[1]}`);
  }
  return urls;
}

function candidateUrlsFromExactMaps(catalog) {
  const urls = new Set();
  for (const album of Array.isArray(catalog?.albums) ? catalog.albums : []) {
    const release = bandcampExactReleaseUrl(album);
    if (release) urls.add(release);
    for (const track of Array.isArray(album.tracks) ? album.tracks : []) {
      const url = bandcampExactTrackUrl(album, track);
      if (url) urls.add(url);
    }
  }
  return urls;
}

async function fetchText(url, signal) {
  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, {
        signal,
        headers: { "user-agent": "zqwy-bandcamp-status/1.0" },
      });
      if (response.ok) return await response.text();
      lastError = new Error(`HTTP ${response.status} на ${url}`);
      // При 429 Bandcamp просит немного подождать перед следующим запросом.
      if (response.status === 429 || response.status >= 500) {
        await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
        continue;
      }
      break;
    } catch (error) {
      lastError = error;
      if (signal.aborted) break;
      await new Promise((resolve) => setTimeout(resolve, 800));
    }
  }
  throw lastError || new Error(`не удалось загрузить ${url}`);
}

async function probe(url, signal) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    // Bandcamp отдаёт 200 на существующих страницах и 404 на отсутствующих.
    // GET на xhtml-страницу и HEAD здесь эквивалентны по статусу, но HEAD
    // не скачивает тело ответа.
    const response = await fetch(url, {
      method: "HEAD",
      redirect: "manual",
      signal: controller.signal,
      headers: { "user-agent": "zqwy-bandcamp-status/1.0" },
    });
    if (response.status >= 200 && response.status < 300) return true;
    // Некоторые edge-серверы не поддерживают HEAD — перестраховываемся GET.
    if (response.status === 405 || response.status === 403) {
      const get = await fetch(url, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: { "user-agent": "zqwy-bandcamp-status/1.0" },
      });
      return get.status >= 200 && get.status < 300;
    }
    return false;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
  }
}

function jsonLd(html) {
  for (const match of String(html || "").matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      const parsed = JSON.parse(match[1]);
      if (parsed && typeof parsed === "object") return parsed;
    } catch {}
  }
  return null;
}

function verifiedKeysFromExactMaps(catalog, available) {
  const keys = new Set();
  for (const album of Array.isArray(catalog?.albums) ? catalog.albums : []) {
    const releaseKey = bandcampCatalogKey(album);
    const releaseUrl = bandcampExactReleaseUrl(album);
    if (releaseKey && releaseUrl && available.has(releaseUrl)) keys.add(`release:${releaseKey}`);
    for (const track of Array.isArray(album.tracks) ? album.tracks : []) {
      const trackKey = bandcampCatalogKey(album, track);
      const trackUrl = bandcampExactTrackUrl(album, track);
      if (trackKey && trackUrl && available.has(trackUrl)) keys.add(`track:${trackKey}`);
    }
  }
  return keys;
}

async function collectKeysFromLivePages(available, catalog, signal) {
  const keys = new Set();
  const albumsByKey = new Map();
  for (const album of Array.isArray(catalog?.albums) ? catalog.albums : []) {
    albumsByKey.set(normalize(album.id), album);
  }

  for (const url of available) {
    if (signal.aborted) break;
    let html;
    try {
      html = await fetchText(url, signal);
    } catch {
      continue;
    }
    const data = jsonLd(html);
    if (!data) continue;

    if (url.includes("/album/") && data["@type"] === "MusicAlbum") {
      const releaseKey = normalize(data.name);
      const album = albumsByKey.get(releaseKey);
      if (album) keys.add(`release:${bandcampCatalogKey(album)}`);

      const elements = data.track?.itemListElement;
      if (Array.isArray(elements)) {
        for (const element of elements) {
          const item = element?.item || element;
          const trackUrl = item?.["@id"] || item?.mainEntityOfPage;
          const titleKey = normalize(item?.name);
          if (!trackUrl || !titleKey) continue;
          if (!trackUrl.startsWith(ORIGIN)) continue;
          available.add(trackUrl);
          if (album) {
            for (const track of Array.isArray(album.tracks) ? album.tracks : []) {
              const trackKey = bandcampCatalogKey(album, track);
              const expectedUrl = bandcampExactTrackUrl(album, track);
              if (trackKey && (trackKey.endsWith(`/${titleKey}`) || (expectedUrl && expectedUrl === trackUrl))) {
                keys.add(`track:${trackKey}`);
              }
            }
          }
        }
      }
      continue;
    }

    if (url.includes("/track/") && data["@type"] === "MusicRecording") {
      const nameKey = normalize(data.name);
      const album = albumsByKey.get(nameKey);
      if (album) {
        keys.add(`release:${bandcampCatalogKey(album)}`);
        for (const track of Array.isArray(album.tracks) ? album.tracks : []) {
          if (normalize(track.title) === nameKey || (album.tracks?.length === 1)) {
            keys.add(`track:${bandcampCatalogKey(album, track)}`);
          }
        }
      }
    }
  }
  return keys;
}

async function main() {
  if (!ORIGIN) {
    console.warn("bandcamp-status: BANDCAMP_ORIGIN не задан, проверка пропущена.");
    return;
  }
  const controller = new AbortController();
  const budgetTimer = setTimeout(() => controller.abort(), TOTAL_BUDGET_MS);

  try {
    const catalog = readJson(CATALOG_FILE);
    const liveHtml = await fetchText(MUSIC_URL, controller.signal);

    const candidates = new Set([
      ...candidateUrlsFromMusicPage(liveHtml),
      ...candidateUrlsFromExactMaps(catalog),
    ]);
    const queue = [...candidates].sort();
    const available = new Set();
    let cursor = 0;

    const worker = async () => {
      while (cursor < queue.length && !controller.signal.aborted) {
        const url = queue[cursor++];
        if (await probe(url, controller.signal)) available.add(url);
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));

    if (controller.signal.aborted) {
      console.warn("bandcamp-status: превышен лимит времени, сохранённый статус не изменён.");
      return;
    }

    const keys = verifiedKeysFromExactMaps(catalog, available);
    for (const key of await collectKeysFromLivePages(available, catalog, controller.signal)) keys.add(key);
    if (controller.signal.aborted) {
      console.warn("bandcamp-status: превышен лимит времени, сохранённый статус не изменён.");
      return;
    }

    const payload = {
      checkedAt: new Date().toISOString(),
      origin: ORIGIN,
      checkedCount: queue.length,
      urls: [...available].sort(),
      keys: [...keys].sort(),
    };
    const temp = `${STATUS_FILE}.tmp`;
    fs.writeFileSync(temp, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
    fs.renameSync(temp, STATUS_FILE);
    console.log(
      `bandcamp-status: проверено ${queue.length} адресов, доступно ${available.size}, подтверждено ${keys.size} позиций каталога → ${path.relative(PROJECT, STATUS_FILE)}`,
    );
  } catch (error) {
    console.warn(
      `bandcamp-status: проверка пропущена (${error.message}); используется сохранённый ${path.relative(PROJECT, STATUS_FILE)}.`,
    );
  } finally {
    clearTimeout(budgetTimer);
  }
}

await main();

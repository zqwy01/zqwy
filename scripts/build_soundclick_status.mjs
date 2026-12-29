#!/usr/bin/env node
/*
 * Проверяет доступность ссылок SoundClick и сохраняет результат в
 * dev/data/soundclick-status.json — аналог scripts/build_bandcamp_status.mjs.
 *
 * Источники кандидатов: точные адреса SOUNDCLICK_RELEASES и SOUNDCLICK_TRACKS
 * из dev/modules/music/scripts/page/soundclick.mjs. В отличие от Bandcamp,
 * адреса SoundClick содержат числовой id (/song/<id>) и не угадываются по slug,
 * поэтому проверяются только явно известные ссылки.
 *
 * Особенность SoundClick: сайт защищён AWS WAF (HTTP 202 с заголовком
 * x-amzn-waf-action: challenge и пустым телом) и Cloudflare Turnstile
 * (HTML-страница «Security Check — SoundClick» с cf-turnstile).
 * Ответ антибота НЕ означает, что песня удалена, поэтому такие адреса получают
 * статус blocked и их прежняя доступность сохраняется. Ссылка убирается только
 * при явном 404/410 (или странице «не найдено»). Если сеть недоступна совсем,
 * файл статуса не перезаписывается — как и у Bandcamp.
 *
 * Запуск:
 *   npm run soundclick:status
 *   npm run soundclick:status -- --confirm-known
 *
 * Флаг --confirm-known переносит все адреса из точных карт в статус без сетевой
 * проверки: используется, когда ссылки вручную открыты и подтверждены в
 * браузере (автоматическая проверка упирается в WAF/Turnstile).
 *
 * Запускается из scripts/build_dist.sh и вручную. Скрипт не роняет сборку:
 * при антиботе или офлайне он завершается с кодом 0 и сохраняет прошлый статус.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  SOUNDCLICK_RELEASES,
  SOUNDCLICK_TRACKS,
} from "../dev/modules/music/scripts/page/soundclick.mjs";
import { loadMusicPlatforms } from "./lib/music-platforms.mjs";

loadMusicPlatforms();

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROJECT = path.resolve(HERE, "..");
const STATUS_FILE = path.join(PROJECT, "dev", "data", "soundclick-status.json");

const ORIGIN = "https://soundclick.com";
const USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const CONCURRENCY = 4;
const REQUEST_TIMEOUT_MS = 8000;
const TOTAL_BUDGET_MS = 60_000;

const CHALLENGE_RE = /Security Check\s*[—-]\s*SoundClick|ApplicationSecurity_Cloudflare_check|cf-turnstile|token\.awswaf\.com|aws-waf-token|awswaf\.com\/challenge/i;
const NOT_FOUND_RE = /<(title|h1)[^>]*>[^<]*(song\s+not\s+found|page\s+not\s+found|404|song\s+unavailable|this\s+song\s+(is\s+)?(not\s+available|has\s+been\s+removed))/i;

export function looksLikeSoundclickChallenge(html, headers = {}) {
  const wafAction = typeof headers.get === "function" ? headers.get("x-amzn-waf-action") : headers["x-amzn-waf-action"];
  if (wafAction) return true;
  return CHALLENGE_RE.test(String(html || ""));
}

// Возвращает "exists" | "missing" | "blocked".
export function classifySoundclickResponse(status, html, headers = {}) {
  const code = Number(status) || 0;
  if (code === 404 || code === 410) return "missing";
  if (looksLikeSoundclickChallenge(html, headers)) return "blocked";
  if (code >= 200 && code < 300) {
    return NOT_FOUND_RE.test(String(html || "")) ? "missing" : "exists";
  }
  // 403/429/5xx и прочие неоднозначные коды не доказывают отсутствие страницы.
  return "blocked";
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function isSoundclickUrl(url) {
  return typeof url === "string" && /^https:\/\/(www\.)?soundclick\.com\//.test(url);
}

function candidateUrls() {
  const urls = new Set();
  for (const url of Object.values(SOUNDCLICK_RELEASES)) if (isSoundclickUrl(url)) urls.add(url);
  for (const url of Object.values(SOUNDCLICK_TRACKS)) if (isSoundclickUrl(url)) urls.add(url);
  return [...urls].sort();
}

// Ключи каталога, которые даёт конкретный URL по точным картам.
// Для одиночного релиза страница /song/<id> даёт и release:, и track:.
function keysForUrl(url, albumTracksById = new Map()) {
  const releaseKeys = [];
  const trackKeys = [];
  for (const [key, mapped] of Object.entries(SOUNDCLICK_RELEASES)) {
    if (mapped !== url) continue;
    releaseKeys.push(`release:${key}`);
    const single = albumTracksById.get(key);
    if (single) trackKeys.push(`track:${key}/${single}`);
  }
  for (const [key, mapped] of Object.entries(SOUNDCLICK_TRACKS)) {
    if (mapped === url) trackKeys.push(`track:${key}`);
  }
  return { releaseKeys, trackKeys };
}

function normalizeKey(key) {
  return String(key || "")
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/[^a-z0-9\s/]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function singleTrackTitleKey(catalog, releaseKey) {
  for (const album of Array.isArray(catalog?.albums) ? catalog.albums : []) {
    if (normalizeKey(album.id) !== releaseKey || !Array.isArray(album.tracks)) continue;
    if (album.tracks.length === 1) return normalizeKey(album.tracks[0].title);
    const found = album.tracks.find((track) => normalizeKey(track.title) === releaseKey);
    return found ? normalizeKey(found.title) : null;
  }
  return null;
}

// Сводит результаты проверок с предыдущим статусом: blocked сохраняются,
// missing удаляются, exists добавляются. Чистая функция — удобно тестировать.
export function mergeSoundClickResults({ results, previous, albumTracksById = new Map() }) {
  const available = new Set(Array.isArray(previous?.urls) ? previous.urls.filter(isSoundclickUrl) : []);
  const keys = new Set(Array.isArray(previous?.keys) ? previous.keys.filter((k) => typeof k === "string") : []);

  let missing = 0;
  let blocked = 0;
  let exists = 0;

  for (const item of results) {
    const { releaseKeys, trackKeys } = keysForUrl(item.url, albumTracksById);
    if (item.outcome === "exists") {
      exists++;
      available.add(item.url);
      for (const key of [...releaseKeys, ...trackKeys]) keys.add(key);
    } else if (item.outcome === "missing") {
      missing++;
      available.delete(item.url);
      for (const key of [...releaseKeys, ...trackKeys]) keys.delete(key);
    } else {
      blocked++;
    }
  }

  return {
    urls: [...available].sort(),
    keys: [...keys].sort(),
    missingCount: missing,
    blockedCount: blocked,
    existsCount: exists,
  };
}

// Режим --confirm-known: ссылки подтверждены вручную в браузере, переносим
// точные карты в файл статуса без HTTP-запросов.
export function buildConfirmedKnownStatus(catalog) {
  const urls = new Set(candidateUrls());
  const keys = new Set();
  for (const [key, url] of Object.entries(SOUNDCLICK_RELEASES)) {
    if (!isSoundclickUrl(url)) continue;
    keys.add(`release:${key}`);
    const single = singleTrackTitleKey(catalog, key);
    if (single) keys.add(`track:${key}/${single}`);
  }
  for (const [key, url] of Object.entries(SOUNDCLICK_TRACKS)) {
    if (isSoundclickUrl(url)) keys.add(`track:${key}`);
  }
  return {
    checkedAt: new Date().toISOString(),
    origin: ORIGIN,
    checkedCount: urls.size,
    urls: [...urls].sort(),
    keys: [...keys].sort(),
  };
}

async function probe(url, signal) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await fetch(url, {
          method: "GET",
          redirect: "follow",
          signal: controller.signal,
          headers: {
            "user-agent": USER_AGENT,
            accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "accept-language": "en-US,en;q=0.9",
          },
        });
        const html = (await response.text()).slice(0, 300_000);
        const outcome = classifySoundclickResponse(response.status, html, response.headers);
        return { url, outcome };
      } catch {
        if (signal.aborted || attempt === 1) return { url, outcome: "offline" };
      }
    }
    return { url, outcome: "offline" };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
  }
}

function writeStatus(payload) {
  const temp = `${STATUS_FILE}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  fs.renameSync(temp, STATUS_FILE);
}

async function main() {
  const catalog = readJson(path.join(PROJECT, "dev", "data", "music-catalog.json"));

  if (process.argv.includes("--confirm-known")) {
    const payload = buildConfirmedKnownStatus(catalog);
    writeStatus(payload);
    console.log(
      `soundclick-status: записаны вручную подтверждённые адреса (${payload.urls.length} ссылок, ${payload.keys.length} ключей) → ${path.relative(PROJECT, STATUS_FILE)}`,
    );
    return;
  }

  const queue = candidateUrls();
  if (!queue.length) {
    console.log("soundclick-status: точные адреса SoundClick в картах не заданы, проверка пропущена.");
    return;
  }

  const controller = new AbortController();
  const budgetTimer = setTimeout(() => controller.abort(), TOTAL_BUDGET_MS);
  try {
    const results = [];
    let cursor = 0;
    const worker = async () => {
      while (cursor < queue.length && !controller.signal.aborted) {
        const url = queue[cursor++];
        results.push(await probe(url, controller.signal));
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));

    if (controller.signal.aborted || results.length < queue.length) {
      console.warn(`soundclick-status: превышен лимит времени, сохранённый статус ${path.relative(PROJECT, STATUS_FILE)} не изменён.`);
      return;
    }

    const offlineOnly = results.every((item) => item.outcome === "offline");
    if (offlineOnly) {
      console.warn(
        `soundclick-status: сеть недоступна; используется сохранённый ${path.relative(PROJECT, STATUS_FILE)}.`,
      );
      return;
    }

    const albumTracksById = new Map();
    for (const album of Array.isArray(catalog?.albums) ? catalog.albums : []) {
      const key = normalizeKey(album.id);
      const single = singleTrackTitleKey(catalog, key);
      if (key && single) albumTracksById.set(key, single);
    }

    const previous = readJson(STATUS_FILE);
    const merged = mergeSoundClickResults({ results, previous, albumTracksById });
    const payload = {
      checkedAt: new Date().toISOString(),
      origin: ORIGIN,
      checkedCount: queue.length,
      blockedCount: merged.blockedCount,
      urls: merged.urls,
      keys: merged.keys,
    };
    writeStatus(payload);
    console.log(
      `soundclick-status: проверено ${queue.length} адресов, доступно ${merged.existsCount}, заблокировано антиботом ${merged.blockedCount}, 404 — ${merged.missingCount}, подтверждено ключей ${merged.keys.length} → ${path.relative(PROJECT, STATUS_FILE)}`,
    );
    if (merged.blockedCount > 0) {
      console.warn(
        "soundclick-status: SoundClick отвечает проверкой WAF/Turnstile. Ранее подтверждённые ссылки сохранены; для ручного подтверждения адресов используйте npm run soundclick:status -- --confirm-known.",
      );
    }
  } catch (error) {
    console.warn(
      `soundclick-status: проверка пропущена (${error.message}); используется сохранённый ${path.relative(PROJECT, STATUS_FILE)}.`,
    );
  } finally {
    clearTimeout(budgetTimer);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}

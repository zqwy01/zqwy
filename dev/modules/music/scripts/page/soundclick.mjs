/* music/soundclick.mjs — привязка релизов и треков каталога к SoundClick.
 *
 * Система такая же, как у bandcamp.mjs: точные адреса хранятся в картах ниже,
 * а фактическая доступность приходит из dev/data/soundclick-status.json,
 * который обновляет scripts/build_soundclick_status.mjs (npm run soundclick:status).
 *
 * Отличие от Bandcamp: у SoundClick адреса треков числовые (/song/<id>) и их
 * нельзя заранее построить из названия. Поэтому URL есть только у позиций из
 * точных карт, а закладка в `music-track-bookmarks` появляется только для
 * известного адреса — без disabled-заглушек у остальных треков. Если страница
 * известна, но по данным статуса недоступна (или статус ещё не загружен),
 * закладка остаётся видимой в состоянии is-disabled, как у Bandcamp.
 *
 * SoundClick закрыт AWS WAF (HTTP 202 x-amzn-waf-action: challenge) и
 * Cloudflare Turnstile («Security Check — SoundClick»), поэтому при проверке
 * статуса антибот не считается 404: ранее подтверждённые ссылки сохраняются.
 */

import { normalize } from "./bandcamp.mjs";

const DEFAULT_ORIGIN = "https://soundclick.com";
const WWW_ORIGIN = "https://www.soundclick.com";

let ORIGIN = DEFAULT_ORIGIN;

// Точные адреса страниц релизов на SoundClick (для одиночных треков — их /song/<id>).
// Ключ — нормализованный id альбома из каталога.
export let SOUNDCLICK_RELEASES = {};

// Точные адреса отдельных треков на SoundClick.
// Ключ — «нормализованный id альбома / нормализованное название трека».
export let SOUNDCLICK_TRACKS = {};

export function setSoundclickConfig(config = {}) {
  ORIGIN = String(config.origin || DEFAULT_ORIGIN).replace(/\/$/, "");
  SOUNDCLICK_RELEASES = config.releases && typeof config.releases === "object" ? config.releases : {};
  SOUNDCLICK_TRACKS = config.tracks && typeof config.tracks === "object" ? config.tracks : {};
}

export function soundclickConfig() {
  return { origin: ORIGIN, releases: SOUNDCLICK_RELEASES, tracks: SOUNDCLICK_TRACKS };
}

export const SOUNDCLICK_ICON_PATH = "M5.1 5.5c-0.6 0.2 -1.2 0.4 -1.6 0.8c-0.5 0.4 -0.9 0.9 -1.1 1.4c-0.2 0.5 -0.4 1.2 -0.3 1.8c0 0.6 0.2 1.3 0.5 1.7c0.3 0.5 0.8 0.9 1.4 1.2c0.5 0.3 1.1 0.4 1.7 0.6c0.6 0.2 1.3 0.1 1.8 0.4c0.5 0.3 1.2 0.7 1.3 1.1c0.1 0.5 -0.2 1.2 -0.6 1.6c-0.4 0.4 -1.1 0.5 -1.7 0.5c-0.6 0.1 -1.2 0 -1.8 -0.1c-0.6 -0.1 -1.4 -0.5 -1.8 -0.4c-0.3 0.1 -0.7 0.6 -0.7 0.9c0 0.4 0.5 0.9 0.9 1.2c0.5 0.3 1.2 0.3 1.8 0.4c0.6 0.1 1.2 0.1 1.8 0c0.6 0 1.2 -0.1 1.8 -0.3c0.6 -0.2 1.1 -0.4 1.6 -0.8c0.4 -0.4 0.8 -0.9 1 -1.5c0.2 -0.5 0.3 -1.2 0.2 -1.8c-0.1 -0.6 -0.2 -1.2 -0.5 -1.7c-0.3 -0.5 -0.9 -0.8 -1.4 -1.1c-0.5 -0.3 -1.1 -0.4 -1.7 -0.6c-0.6 -0.2 -1.3 -0.1 -1.8 -0.4c-0.5 -0.3 -1.1 -0.8 -1.2 -1.3c-0.1 -0.5 0.4 -1.2 0.8 -1.5c0.4 -0.3 1.2 -0.3 1.8 -0.3c0.6 0 1.2 0.2 1.8 0.2c0.6 0.1 1.4 0.4 1.6 0.2c0.3 -0.3 0.2 -1.4 -0.1 -1.8c-0.3 -0.4 -1.1 -0.4 -1.7 -0.5c-0.6 -0.1 -1.2 -0.2 -1.8 -0.2c-0.6 0 -1.2 0 -1.8 0.1zM17.5 5.5c-0.6 0.1 -1.2 0.3 -1.7 0.6c-0.5 0.3 -1.1 0.6 -1.5 1c-0.4 0.4 -0.8 0.9 -1.1 1.4c-0.3 0.5 -0.5 1.1 -0.7 1.7c-0.2 0.6 -0.2 1.2 -0.3 1.8c0 0.6 0 1.2 0.2 1.8c0.1 0.6 0.3 1.2 0.6 1.7c0.3 0.5 0.6 1.1 1.1 1.5c0.4 0.4 1 0.7 1.5 1c0.5 0.3 1.1 0.4 1.7 0.5c0.6 0.1 1.2 0.1 1.8 0.1c0.6 0 1.4 0 1.8 -0.2c0.4 -0.2 1 -0.7 1.1 -1.1c0 -0.3 -0.3 -0.9 -0.7 -1.1c-0.4 -0.2 -1.2 0.3 -1.8 0.3c-0.6 0 -1.2 0 -1.8 -0.2c-0.6 -0.2 -1.2 -0.4 -1.6 -0.8c-0.4 -0.4 -0.8 -0.9 -1 -1.5c-0.2 -0.5 -0.3 -1.2 -0.3 -1.8c0 -0.6 0.1 -1.2 0.2 -1.8c0.2 -0.6 0.4 -1.2 0.8 -1.6c0.4 -0.5 0.9 -0.9 1.4 -1.1c0.5 -0.2 1.2 -0.3 1.8 -0.3c0.6 0 1.4 0.3 1.8 0.2c0.4 -0.1 0.9 -0.4 1 -0.7c0.1 -0.3 -0.3 -1 -0.7 -1.3c-0.4 -0.3 -1.2 -0.2 -1.8 -0.3c-0.6 0 -1.2 0 -1.8 0.1z";
export const SOUNDCLICK_ICON_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${SOUNDCLICK_ICON_PATH}"/></svg>`;

let availableUrls = new Set();
let availableKeys = new Set();
let statusCheckedAt = null;
let statusPromise = null;

export function soundclickCatalogKey(album, track) {
  if (!album) return null;
  const releaseKey = normalize(album.id);
  return track ? `${releaseKey}/${normalize(track.title)}` : releaseKey;
}

function isSoundclickUrl(url) {
  return typeof url === "string" && (url.startsWith(`${ORIGIN}/`) || url.startsWith(`${WWW_ORIGIN}/`));
}

// Для одиночного релиза его /song/<id> — это и страница релиза, и страница трека.
function singleTrackOf(album) {
  if (!album || !Array.isArray(album.tracks) || !album.tracks.length) return null;
  if (album.tracks.length === 1) return album.tracks[0];
  const idKey = normalize(album.id);
  return album.tracks.find((track) => normalize(track.title) === idKey) || null;
}

function keysFromMaps(urlSet) {
  const keys = new Set();
  for (const [key, url] of Object.entries(SOUNDCLICK_RELEASES)) {
    if (!urlSet.has(url)) continue;
    keys.add(`release:${key}`);
  }
  for (const [key, url] of Object.entries(SOUNDCLICK_TRACKS)) {
    if (!urlSet.has(url)) continue;
    keys.add(`track:${key}`);
  }
  return keys;
}

export function setSoundclickStatus(data) {
  const urls = Array.isArray(data) ? data : Array.isArray(data?.urls) ? data.urls : [];
  availableUrls = new Set(urls.filter(isSoundclickUrl));
  statusCheckedAt = typeof data?.checkedAt === "string" ? data.checkedAt : null;

  if (Array.isArray(data?.keys)) {
    availableKeys = new Set(data.keys.filter((key) => typeof key === "string"));
  } else {
    // Совместимость со старым форматом статуса (только urls), как в bandcamp.mjs.
    availableKeys = keysFromMaps(availableUrls);
  }
}

export function soundclickStatusMeta() {
  return { checkedAt: statusCheckedAt, availableCount: availableUrls.size, availableKeys: availableKeys.size };
}

export function soundclickUrlAvailable(url) {
  return isSoundclickUrl(url) && availableUrls.has(url);
}

export function soundclickReleaseAvailable(album) {
  const key = soundclickCatalogKey(album);
  return !!key && availableKeys.has(`release:${key}`);
}

export function soundclickTrackAvailable(album, track) {
  const key = soundclickCatalogKey(album, track);
  return !!key && availableKeys.has(`track:${key}`);
}

// Загружаем статус один раз на страницу; пока он не загружен, закладки
// известных адресов остаются неактивными — точно как в Bandcamp.
export function loadSoundclickStatus(
  url = "../../data/soundclick-status.json",
  configUrl = "../../data/music-platforms.json",
) {
  if (!statusPromise) {
    statusPromise = Promise.all([
      fetch(url, { cache: "no-store" }),
      fetch(configUrl, { cache: "no-store" }).catch(() => null),
    ])
      .then(async ([response, configResponse]) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const configData = configResponse?.ok ? await configResponse.json() : null;
        if (configData?.soundclick) setSoundclickConfig(configData.soundclick);
        const data = await response.json();
        setSoundclickStatus(data);
        return soundclickStatusMeta();
      })
      .catch(() => {
        setSoundclickStatus(null);
        return soundclickStatusMeta();
      });
  }
  return statusPromise;
}

export function soundclickExactReleaseUrl(album) {
  const key = soundclickCatalogKey(album);
  return key ? SOUNDCLICK_RELEASES[key] || null : null;
}

export function soundclickExactTrackUrl(album, track) {
  const key = soundclickCatalogKey(album, track);
  return key ? SOUNDCLICK_TRACKS[key] || null : null;
}

export function soundclickReleaseUrl(album) {
  if (!album) return null;
  const exact = soundclickExactReleaseUrl(album);
  if (exact) return exact;
  // Одиночный трек на SoundClick — это отдельная песня, её страница и есть релиз.
  const single = singleTrackOf(album);
  return single ? soundclickExactTrackUrl(album, single) : null;
}

export function soundclickTrackUrl(album, track) {
  if (!album || !track) return null;
  const exact = soundclickExactTrackUrl(album, track);
  if (exact) return exact;
  const release = soundclickReleaseUrl(album);
  if (release && release.includes("/song/") && singleTrackOf(album) === track) return release;
  return null;
}

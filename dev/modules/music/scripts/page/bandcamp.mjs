/* music/bandcamp.mjs — привязка релизов и треков каталога к zqwy.bandcamp.com.
 *
 * У каждого релиза/трека в `music-track-bookmarks` есть закладка Bandcamp.
 * Для уже опубликованных страниц указаны точные адреса (проверены на
 * https://zqwy.bandcamp.com/music и /album/be-simpler); для остальных ссылки
 * заранее строятся из названия по правилу Bandcamp: /album/<slug> и
 * /track/<slug>. Так после загрузки релиза закладка уже ведёт на нужную страницу.
 *
 * Фактическая доступность приходит из dev/data/bandcamp-status.json, который
 * обновляет scripts/build_bandcamp_status.mjs. Доступность проверяется по
 * ключу каталога (альбом / альбом+трек), а не только по адресу: иначе
 * одноимённый трек из другого релиза мог бы случайно получить ссылку на
 * уже существующую страницу Bandcamp. Пока статус не загружен, все кнопки
 * считаются недоступными: так не появляются кликабельные 404-ссылки.
 */

const ORIGIN = "https://zqwy.bandcamp.com";

// Точные адреса опубликованных релизов (альбом или одиночный трек).
// Ключ — нормализованный id альбома из каталога.
export const BANDCAMP_RELEASES = {
  "be simpler": `${ORIGIN}/album/be-simpler`,
  glioma: `${ORIGIN}/track/glioma`,
  biela: `${ORIGIN}/track/biela`,
};

// Точные адреса отдельных треков в альбомах.
// Ключ — «нормализованный id альбома / нормализованное название трека».
// В каталоге «Hes guilty», на Bandcamp «has_guilty».
export const BANDCAMP_TRACKS = {
  "be simpler/i did it": `${ORIGIN}/track/i-did-it`,
  "be simpler/cool and love": `${ORIGIN}/track/cool-and-love`,
  "be simpler/bridge of my addiction": `${ORIGIN}/track/bridge-of-my-addiction`,
  "be simpler/dream": `${ORIGIN}/track/dream`,
  "be simpler/hes guilty": `${ORIGIN}/track/has-guilty`,
};

let availableUrls = new Set();
let availableKeys = new Set();
let statusCheckedAt = null;
let statusPromise = null;

export function normalize(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/[^a-z0-9\s/]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function slug(value) {
  return normalize(value).replace(/\s+/g, "-");
}

export function bandcampCatalogKey(album, track) {
  if (!album) return null;
  const releaseKey = normalize(album.id);
  return track ? `${releaseKey}/${normalize(track.title)}` : releaseKey;
}

export function setBandcampStatus(data) {
  const urls = Array.isArray(data) ? data : Array.isArray(data?.urls) ? data.urls : [];
  availableUrls = new Set(urls.filter((url) => typeof url === "string" && url.startsWith(ORIGIN)));
  statusCheckedAt = typeof data?.checkedAt === "string" ? data.checkedAt : null;

  if (Array.isArray(data?.keys)) {
    availableKeys = new Set(data.keys.filter((key) => typeof key === "string"));
  } else {
    // Совместимость со старым форматом статуса (только urls).
    availableKeys = new Set();
    for (const [key, url] of Object.entries(BANDCAMP_RELEASES)) {
      if (availableUrls.has(url)) availableKeys.add(`release:${key}`);
    }
    for (const [key, url] of Object.entries(BANDCAMP_TRACKS)) {
      if (availableUrls.has(url)) availableKeys.add(`track:${key}`);
    }
  }
}

export function bandcampStatusMeta() {
  return { checkedAt: statusCheckedAt, availableCount: availableUrls.size, availableKeys: availableKeys.size };
}

export function bandcampUrlAvailable(url) {
  return typeof url === "string" && availableUrls.has(url);
}

export function bandcampReleaseAvailable(album) {
  const key = bandcampCatalogKey(album);
  return !!key && availableKeys.has(`release:${key}`);
}

export function bandcampTrackAvailable(album, track) {
  const key = bandcampCatalogKey(album, track);
  return !!key && availableKeys.has(`track:${key}`);
}

// Загружаем статус один раз на страницу; до успешного ответа все закладки
// остаются неактивными, чтобы не вести на несуществующие страницы.
export function loadBandcampStatus(url = "../../data/bandcamp-status.json") {
  if (!statusPromise) {
    statusPromise = fetch(url, { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((data) => {
        setBandcampStatus(data);
        return bandcampStatusMeta();
      })
      .catch(() => {
        setBandcampStatus(null);
        return bandcampStatusMeta();
      });
  }
  return statusPromise;
}

export function bandcampExactReleaseUrl(album) {
  const key = bandcampCatalogKey(album);
  return key ? BANDCAMP_RELEASES[key] || null : null;
}

export function bandcampExactTrackUrl(album, track) {
  const key = bandcampCatalogKey(album, track);
  return key ? BANDCAMP_TRACKS[key] || null : null;
}

export function bandcampReleaseUrl(album) {
  if (!album) return null;
  const exact = bandcampExactReleaseUrl(album);
  if (exact) return exact;
  const name = slug(album.id);
  return name ? `${ORIGIN}/album/${name}` : null;
}

export function bandcampTrackUrl(album, track) {
  if (!album || !track) return null;
  const exact = bandcampExactTrackUrl(album, track);
  if (exact) return exact;
  // Одиночный трек на Bandcamp — это и есть релиз, его страница /track/<slug>.
  const release = bandcampReleaseUrl(album);
  if (release && release.includes("/track/")) {
    if (album.tracks?.length === 1 || normalize(track.title) === normalize(album.id)) return release;
  }
  const name = slug(track.title);
  return name ? `${ORIGIN}/track/${name}` : null;
}

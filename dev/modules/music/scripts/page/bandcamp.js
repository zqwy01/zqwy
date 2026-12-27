/* music/bandcamp.js — привязка релизов и треков каталога к zqwy.bandcamp.com.
 *
 * У каждого релиза/трека в `music-track-bookmarks` есть закладка Bandcamp.
 * Для уже опубликованных страниц указаны точные адреса (проверены на
 * https://zqwy.bandcamp.com/music и /album/be-simpler); для остальных ссылки
 * заранее строятся из названия по правилу Bandcamp: /album/<slug> и
 * /track/<slug>. Так после загрузки релиза закладка уже ведёт на нужную страницу.
 */

const ORIGIN = "https://zqwy.bandcamp.com";

// Точные адреса опубликованных релизов (альбом или одиночный трек).
const RELEASES = {
  "be simpler": `${ORIGIN}/album/be-simpler`,
  glioma: `${ORIGIN}/track/glioma`,
  biela: `${ORIGIN}/track/biela`,
};

// Точные адреса отдельных треков в альбомах.
// В каталоге «Hes guilty», на Bandcamp «has_guilty».
const TRACKS = {
  "be simpler/i did it": `${ORIGIN}/track/i-did-it`,
  "be simpler/cool and love": `${ORIGIN}/track/cool-and-love`,
  "be simpler/bridge of my addiction": `${ORIGIN}/track/bridge-of-my-addiction`,
  "be simpler/dream": `${ORIGIN}/track/dream`,
  "be simpler/hes guilty": `${ORIGIN}/track/has-guilty`,
};

function normalize(value) {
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

export function bandcampReleaseUrl(album) {
  if (!album) return null;
  const key = normalize(album.id);
  if (RELEASES[key]) return RELEASES[key];
  const name = slug(album.id);
  return name ? `${ORIGIN}/album/${name}` : null;
}

export function bandcampTrackUrl(album, track) {
  if (!album || !track) return null;
  const key = `${normalize(album.id)}/${normalize(track.title)}`;
  if (TRACKS[key]) return TRACKS[key];
  // Одиночный трек на Bandcamp — это и есть релиз, его страница /track/<slug>.
  const release = bandcampReleaseUrl(album);
  if (release && release.includes("/track/")) {
    if (album.tracks?.length === 1 || normalize(track.title) === normalize(album.id)) return release;
  }
  const name = slug(track.title);
  return name ? `${ORIGIN}/track/${name}` : null;
}

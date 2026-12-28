/* music/soundclick.mjs — привязка треков каталога к SoundClick.
 *
 * Закладка SoundClick в `music-track-bookmarks` появляется только у треков
 * с известной страницей: точные адреса записаны в SOUNDCLICK_TRACKS.
 * Ключ — «нормализованный id альбома / нормализованное название трека»,
 * как в bandcamp.mjs, чтобы одноимённые треки из разных релизов не путались.
 *
 * Build-time проверка доступности и soundclick-status.json не используются:
 * SoundClick закрыт антибот-проверкой (AWS WAF / Turnstile) и отвечает
 * «Security Check — SoundClick» на автоматические запросы. Наличие URL
 * в карте означает, что закладка сразу кликабельна; заглушек для остальных
 * треков нет.
 */

import { normalize } from "./bandcamp.mjs";

export const SOUNDCLICK_TRACKS = {
  "be simpler/i did it": "https://soundclick.com/song/15402762",
  "the remaining one/barchans": "https://soundclick.com/song/15401034",
};

export function soundclickCatalogKey(album, track) {
  if (!album || !track) return null;
  return `${normalize(album.id)}/${normalize(track.title)}`;
}

export function soundclickTrackUrl(album, track) {
  const key = soundclickCatalogKey(album, track);
  return key ? SOUNDCLICK_TRACKS[key] || null : null;
}

export function soundclickTrackAvailable(album, track) {
  return !!soundclickTrackUrl(album, track);
}

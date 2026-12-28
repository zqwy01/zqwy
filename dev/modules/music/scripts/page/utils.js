/* music/utils.js — модуль скрипта music.js. */
export function install(P) {
  Object.assign(P, { player, assetUrl, downloadTrack, formatTime, plural, trackWord });


  function player() {
    return window.zqwyPlayer || null;
  }

  /* ---------- helpers ---------- */

  function assetUrl(relative) {
    const segments = String(relative).split("/").filter(Boolean);
    const tail = segments.map(encodeURIComponent).join("/");
    // Anchor to this module: document.baseURI changes on SPA navigation and
    // points at the server root on direct /music/ loads, losing a Pages subpath.
    return new URL(`../../../../${tail}`, import.meta.url).href;
  }

  // Save the track exactly as it is streamed by the player. The catalog's
  // `path` is the preferred existing format (normally .opus); the title is
  // sanitized because it becomes the downloaded file name.
  function downloadTrack(track) {
    if (!track?.path) return;
    const path = String(track.path);
    const extension = path.match(/\.[a-z0-9]+$/i)?.[0] || ".opus";
    const name = String(track.title || "track")
      .replace(/[\\/:*?"<>|]+/g, "_")
      .trim() || "track";
    const anchor = document.createElement("a");
    anchor.href = assetUrl(path);
    anchor.download = `${name}${extension}`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
    const total = Math.floor(seconds);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
  }

  function plural(count, one, few, many) {
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 === 1 && mod100 !== 11) return one;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
    return many;
  }

  // Russian keeps three forms; EN/DE use the site dictionary's singular/plural.
  function trackWord(count) {
    if (document.documentElement.lang === "ru") return plural(count, "трек", "трека", "треков");
    return P.t(count === 1 ? "musicTrackOne" : "musicTrackMany");
  }}

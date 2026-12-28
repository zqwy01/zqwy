import test from "node:test";
import assert from "node:assert/strict";

import {
  SOUNDCLICK_TRACKS,
  setSoundclickStatus,
  soundclickTrackUrl,
  soundclickTrackAvailable,
  soundclickReleaseUrl,
  soundclickReleaseAvailable,
  soundclickStatusMeta,
} from "../../dev/modules/music/scripts/page/soundclick.mjs";
import {
  classifySoundclickResponse,
  mergeSoundClickResults,
} from "../build_soundclick_status.mjs";

const albumBeSimpler = { id: "be_simpler", tracks: [{ title: "I did it" }, { title: "Other song" }] };
const trackIdidIt = albumBeSimpler.tracks[0];
const trackOther = albumBeSimpler.tracks[1];
const knownUrl = SOUNDCLICK_TRACKS["be simpler/i did it"];

test("SoundClick track URL exists only for known exact links and availability comes from status keys", () => {
  setSoundclickStatus({
    checkedAt: "2026-12-28T12:00:00.000Z",
    urls: [knownUrl],
    keys: ["track:be simpler/i did it"],
  });

  assert.equal(soundclickTrackUrl(albumBeSimpler, trackIdidIt), knownUrl);
  assert.equal(soundclickTrackAvailable(albumBeSimpler, trackIdidIt), true);

  // Треки без точного адреса не получают ни URL, ни disabled-закладку.
  assert.equal(soundclickTrackUrl(albumBeSimpler, trackOther), null);
  assert.equal(soundclickTrackAvailable(albumBeSimpler, trackOther), false);
  assert.equal(soundclickStatusMeta().checkedAt, "2026-12-28T12:00:00.000Z");
});

test("Known SoundClick link becomes pending when status does not confirm its key", () => {
  setSoundclickStatus({
    checkedAt: "2026-12-28T12:00:00.000Z",
    urls: [],
    keys: [],
  });
  assert.equal(soundclickTrackUrl(albumBeSimpler, trackIdidIt), knownUrl);
  assert.equal(soundclickTrackAvailable(albumBeSimpler, trackIdidIt), false);

  // Сбой загрузки статуса (null) сбрасывает подтверждённые ключи, как у Bandcamp.
  setSoundclickStatus(null);
  assert.equal(soundclickTrackAvailable(albumBeSimpler, trackIdidIt), false);
});

test("Foreign or malformed URLs are ignored by SoundClick status", () => {
  setSoundclickStatus({
    urls: [knownUrl, "https://evil.example/song/1", "http://soundclick.com/song/2", 42],
    keys: ["track:be simpler/i did it"],
  });
  assert.equal(soundclickStatusMeta().availableCount, 1);
  assert.equal(soundclickTrackAvailable(albumBeSimpler, trackIdidIt), true);
  setSoundclickStatus(null);
});

test("Single-track release exposes its /song/ page as release URL when release is confirmed", () => {
  const singleAlbum = { id: "barchans_single", tracks: [{ title: "Barchans" }] };
  setSoundclickStatus(null);
  assert.equal(soundclickReleaseUrl(singleAlbum), null);
  assert.equal(soundclickReleaseAvailable(singleAlbum), false);
});

test("classifySoundclickResponse treats WAF and Turnstile as blocked, never missing", () => {
  const wafHeaders = new Headers({ "x-amzn-waf-action": "challenge" });
  assert.equal(classifySoundclickResponse(202, "", wafHeaders), "blocked");
  assert.equal(classifySoundclickResponse(200, "", wafHeaders), "blocked");

  const turnstileHtml = '<title>Security Check — SoundClick</title><div class="cf-turnstile"></div>';
  assert.equal(classifySongSafe(turnstileHtml), "blocked");

  assert.equal(classifySoundclickResponse(404, "Not Found"), "missing");
  assert.equal(classifySoundclickResponse(410, "Gone"), "missing");
  assert.equal(classifySoundclickResponse(503, "Service Unavailable"), "blocked");
  assert.equal(
    classifySoundclickResponse(200, "<html><title>I Did It by zqwy | SoundClick</title><h1>I Did It</h1></html>"),
    "exists",
  );
  assert.equal(
    classifySoundclickResponse(200, "<html><title>Song not found</title><h1>Song not found</h1></html>"),
    "missing",
  );
});

function classifySongSafe(html) {
  return classifySoundclickResponse(200, html, new Headers());
}

test("mergeSoundClickResults keeps blocked links, adds confirmed ones and drops 404s", () => {
  const secondUrl = SOUNDCLICK_TRACKS["the remaining one/barchans"];
  const previous = {
    urls: [knownUrl],
    keys: ["track:be simpler/i did it"],
  };

  // Антибот заблокировал вторую ссылку: первая подтверждена, вторая не добавлена,
  // но и ранее подтверждённая при blocked не исчезает.
  const blockedOnly = mergeSoundClickResults({
    results: [{ url: knownUrl, outcome: "blocked" }],
    previous,
  });
  assert.deepEqual(blockedOnly.urls, [knownUrl]);
  assert.deepEqual(blockedOnly.keys, ["track:be simpler/i did it"]);
  assert.equal(blockedOnly.blockedCount, 1);

  const mixed = mergeSoundClickResults({
    results: [
      { url: knownUrl, outcome: "blocked" },
      { url: secondUrl, outcome: "exists" },
    ],
    previous,
  });
  assert.deepEqual(mixed.urls, [secondUrl, knownUrl].sort());
  assert.ok(mixed.keys.includes("track:be simpler/i did it"));
  assert.ok(mixed.keys.includes("track:the remaining one/barchans"));

  const removed = mergeSoundClickResults({
    results: [{ url: knownUrl, outcome: "missing" }],
    previous,
  });
  assert.deepEqual(removed.urls, []);
  assert.deepEqual(removed.keys, []);
});

import test from "node:test";
import assert from "node:assert/strict";

import {
  setSoundclickConfig,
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

// Synthetic fixtures: the test does not depend on personal data.
const albumDemo = { id: "demo", tracks: [{ title: "Alpha" }, { title: "Other song" }] };
const trackAlpha = albumDemo.tracks[0];
const trackOther = albumDemo.tracks[1];
const knownUrl = "https://soundclick.com/song/10000001";
const knownKey = "track:demo/alpha";

setSoundclickConfig({ tracks: { "demo/alpha": knownUrl } });

test("SoundClick track URL exists only for known exact links and availability comes from status keys", () => {
  setSoundclickStatus({
    checkedAt: "2026-12-28T12:00:00.000Z",
    urls: [knownUrl],
    keys: [knownKey],
  });

  assert.equal(soundclickTrackUrl(albumDemo, trackAlpha), knownUrl);
  assert.equal(soundclickTrackAvailable(albumDemo, trackAlpha), true);

  // Tracks without an exact address get neither a URL nor a disabled tab.
  assert.equal(soundclickTrackUrl(albumDemo, trackOther), null);
  assert.equal(soundclickTrackAvailable(albumDemo, trackOther), false);
  assert.equal(soundclickStatusMeta().checkedAt, "2026-12-28T12:00:00.000Z");
});

test("Known SoundClick link becomes pending when status does not confirm its key", () => {
  setSoundclickStatus({
    checkedAt: "2026-12-28T12:00:00.000Z",
    urls: [],
    keys: [],
  });
  assert.equal(soundclickTrackUrl(albumDemo, trackAlpha), knownUrl);
  assert.equal(soundclickTrackAvailable(albumDemo, trackAlpha), false);

  // A status load failure (null) clears confirmed keys, as with Bandcamp.
  setSoundclickStatus(null);
  assert.equal(soundclickTrackAvailable(albumDemo, trackAlpha), false);
});

test("Foreign or malformed URLs are ignored by SoundClick status", () => {
  setSoundclickStatus({
    urls: [knownUrl, "https://evil.example/song/1", "http://soundclick.com/song/2", 42],
    keys: [knownKey],
  });
  assert.equal(soundclickStatusMeta().availableCount, 1);
  assert.equal(soundclickTrackAvailable(albumDemo, trackAlpha), true);
  setSoundclickStatus(null);
});

test("Single-track release exposes its /song/ page as release URL when release is confirmed", () => {
  const singleAlbum = { id: "single_demo", tracks: [{ title: "Single" }] };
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
    classifySoundclickResponse(200, "<html><title>Alpha by Artist | SoundClick</title><h1>Alpha</h1></html>"),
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
  const secondUrl = "https://soundclick.com/song/10000002";
  const secondKey = "track:demo two/beta";
  setSoundclickConfig({ tracks: { "demo/alpha": knownUrl, "demo two/beta": secondUrl } });
  const previous = {
    urls: [knownUrl],
    keys: [knownKey],
  };

  // Anti-bot blocked the second link: the first is confirmed, the second not added,
  // but a previously confirmed key is not dropped when blocked.
  const blockedOnly = mergeSoundClickResults({
    results: [{ url: knownUrl, outcome: "blocked" }],
    previous,
  });
  assert.deepEqual(blockedOnly.urls, [knownUrl]);
  assert.deepEqual(blockedOnly.keys, [knownKey]);
  assert.equal(blockedOnly.blockedCount, 1);

  const mixed = mergeSoundClickResults({
    results: [
      { url: knownUrl, outcome: "blocked" },
      { url: secondUrl, outcome: "exists" },
    ],
    previous,
  });
  assert.deepEqual(mixed.urls, [secondUrl, knownUrl].sort());
  assert.ok(mixed.keys.includes(knownKey));
  assert.ok(mixed.keys.includes(secondKey));

  const removed = mergeSoundClickResults({
    results: [{ url: knownUrl, outcome: "missing" }],
    previous,
  });
  assert.deepEqual(removed.urls, []);
  assert.deepEqual(removed.keys, []);
});

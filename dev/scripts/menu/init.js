/* menu/init.js — модуль скрипта menu.js. */
import { prefersReducedMotion } from "../motion.js";

export function install(P) {
  // Cute text emoticons live in the notes source tree, one per line, so the
  // list can be edited without touching the UI code. A random line is picked
  // on load and swapped with a small animation every few seconds.
  const MUSIC_KAOMOJI_URL = new URL("../../src/notes/emoji/emoji.md", import.meta.url).href;
  const MUSIC_KAOMOJI_FALLBACK = ["¯\\_(ツ)_/¯", "(◕‿◕)"];
  const MUSIC_KAOMOJI_INTERVAL = 5 * 1000;
  let musicKaomojiPromise = null;
  let musicKaomojiRun = 0;
  let musicKaomojiCurrent = null;

  function syncMusicTitle(kaomoji, run) {
    if (run !== musicKaomojiRun) return;
    const title = document.querySelector('title[data-i18n="pageTitleMusic"]');
    if (!title) return;
    const nextTitle = `${P.t("pageTitleMusic")} ${kaomoji}`;
    title.textContent = nextTitle;
    document.title = nextTitle;
  }

  function stripFrontmatter(text) {
    const normalized = String(text || "").replace(/^\uFEFF/, "");
    if (!normalized.startsWith("---")) return normalized;
    const match = normalized.match(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/);
    return match ? normalized.slice(match[0].length) : normalized;
  }

  function parseMusicKaomoji(text) {
    return stripFrontmatter(text)
      .split(/\r?\n/)
      .map((line) => line.trim().replace(/^[-*+]\s+/, "").trim())
      .filter((line) => line && !line.startsWith("#") && line !== "---");
  }

  function loadMusicKaomoji() {
    if (!musicKaomojiPromise) {
      musicKaomojiPromise = fetch(MUSIC_KAOMOJI_URL, { cache: "no-cache" })
        .then((response) => {
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return response.text();
        })
        .then((text) => {
          const list = parseMusicKaomoji(text);
          return list.length ? list : MUSIC_KAOMOJI_FALLBACK;
        })
        .catch(() => MUSIC_KAOMOJI_FALLBACK);
    }
    return musicKaomojiPromise;
  }

  function animateMusicKaomojiIn(face) {
    if (!face.animate || prefersReducedMotion()) return;
    face.animate(
      [
        { opacity: 0 },
        { opacity: 1 },
      ],
      { duration: 260, easing: "ease-out" }
    );
  }

  async function swapMusicKaomoji(el, heading, kaomoji, run) {
    const previous = el.querySelector(".music-kaomoji");
    if (previous?.animate && !prefersReducedMotion()) {
      const animation = previous.animate(
        [
          { opacity: 1 },
          { opacity: 0 },
        ],
        { duration: 180, easing: "ease-in", fill: "forwards" }
      );
      await animation.finished.catch(() => {});
      // A newer timer tick, language switch or page swap won the race.
      if (run !== musicKaomojiRun) return;
    }
    const text = document.createElement("span");
    text.className = "music-title-text";
    text.textContent = heading;
    const face = document.createElement("span");
    face.className = "music-kaomoji";
    face.setAttribute("aria-hidden", "true");
    face.textContent = kaomoji;
    text.append(face);
    el.replaceChildren(text);
    animateMusicKaomojiIn(face);
  }

  async function applyMusicKaomoji({ keepCurrent = false } = {}) {
    const run = ++musicKaomojiRun;
    const existing = musicKaomojiCurrent
      || document.querySelector('[data-i18n="homeMusic"] .music-kaomoji')?.textContent?.trim()
      || null;
    if (keepCurrent && existing) {
      musicKaomojiCurrent = existing;
      const heading = P.t("homeMusic");
      await Promise.all(
        Array.from(
          document.querySelectorAll('[data-i18n="homeMusic"]'),
          (el) => swapMusicKaomoji(el, heading, existing, run)
        )
      );
      syncMusicTitle(existing, run);
      return;
    }

    const list = await loadMusicKaomoji();
    // A language switch or a page swap may have started a newer run while the
    // list was loading; only the latest run may write to the heading.
    if (run !== musicKaomojiRun) return;
    const heading = P.t("homeMusic");
    const kaomoji = list[Math.floor(Math.random() * list.length)];
    musicKaomojiCurrent = kaomoji;
    await Promise.all(
      Array.from(
        document.querySelectorAll('[data-i18n="homeMusic"]'),
        (el) => swapMusicKaomoji(el, heading, kaomoji, run)
      )
    );
    syncMusicTitle(kaomoji, run);
  }

  function handleLanguageChange() {
    // i18n rewrites data-i18n text/title during its flip animation, which
    // drops the face; restore now and again after the cascade has settled.
    applyMusicKaomoji({ keepCurrent: true });
    window.setTimeout(() => applyMusicKaomoji({ keepCurrent: true }), 500);
  }

  window.addEventListener("zqwy:languagechange", handleLanguageChange);
  window.addEventListener("zqwy:languagechange", () => {
    P.syncPwaInstallUI?.();
    P.syncPwaOfflineUI?.();
  });
  window.addEventListener("zqwy:pwa-install-change", () => P.syncPwaInstallUI?.());
  window.addEventListener("zqwy:pwa-offline-change", (event) => P.syncPwaOfflineUI?.(event.detail));
  window.setInterval(applyMusicKaomoji, MUSIC_KAOMOJI_INTERVAL);

  Object.assign(P, { initPage, applyMusicKaomoji });


  /* ---------- page lifecycle ---------- */

  async function initPage() {
    document.documentElement.removeAttribute("data-zqwy-ready");
    P.refresh();
    P.applyMenuView();
    // transition.js replaces document.title and <meta> come from the fetched
    // document; re-apply the data-i18n keys copied onto them before pagechange.
    P.translateStatic();
    P.applyMusicKaomoji();
    P.loadSettings();
    P.bindColorPicker?.();
    // Only after the stored palette is painted: colour changes from here on
    // interpolate, while the first paint stays instant and flash-free.
    document.documentElement.classList.add("zqwy-palette-ready");
    P.syncThemeColorMeta?.();
    P.loadBuildInfo();
    // SPA swaps replace the logo node; restore hover glow if the pointer is
    // still over it (e.g. returning from notes/services via the back logo).
    P.syncLogoHover?.();

    const catalogItems = Array.from(document.querySelectorAll(".menu-catalog > .site-menu-item"));
    catalogItems.forEach((el, i) => {
      el.style.setProperty("--i", String(i));
      // Closing plays the same stagger backwards, so keep the mirrored index.
      el.style.setProperty("--i-rev", String(catalogItems.length - 1 - i));
    });

    P.updateSearchLayout();
    document.fonts?.ready.then(P.updateSearchLayout);

    const params = new URLSearchParams(window.location.search);
    const initialQuery = params.get("q");
    const searchMode = params.get("searchmode");
    const scopedQuery = params.get("searchq");
    const musicQuery = params.get("musicq");
    const settingId = params.get("setting");

    if (scopedQuery !== null && P.els.input) {
      const scope = P.searchScope();
      P.els.input.value = scopedQuery;
      if (scope) P.setSearchMode(scope);
      if (scope) P.applyScopedFilter(scopedQuery, scope);
    } else if (musicQuery !== null && P.els.input) {
      P.els.input.value = musicQuery;
      P.setSearchMode("music");
      if (P.searchScope() === "music") {
        P.applyMusicSearchFilter(musicQuery);
      } else if (P.els.status && P.els.results) {
        P.performSearch(musicQuery, { mode: "music" });
      } else {
        P.submitMusicCatalogSearch(musicQuery);
      }
    } else if (initialQuery && P.els.status && P.els.results && P.els.input) {
      P.els.input.value = initialQuery;
      if (searchMode && P.SEARCH_MODES.includes(searchMode)) P.setSearchMode(searchMode);
      P.performSearch(initialQuery);
    } else if (params.get("catalog") === "1" || params.get("settings") === "1") {
      // Empty search from a secondary page lands on the home catalog.
      window.setTimeout(() => {
        if (params.get("settings") === "1" || settingId) P.openSettingsResult?.(settingId || "settings");
        else P.openMenu();
        const url = new URL(window.location.href);
        url.searchParams.delete("catalog");
        url.searchParams.delete("settings");
        url.searchParams.delete("setting");
        window.history.replaceState({}, "", url);
      }, 80);
    }
    try {
      await P.loadIndex?.();
    } catch {
      // Search remains usable with page matches and reports the index failure.
    }
    document.documentElement.setAttribute("data-zqwy-ready", "true");
  }}

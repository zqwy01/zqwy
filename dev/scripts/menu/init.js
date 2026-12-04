/* menu/init.js — модуль скрипта menu.js. */
export function install(P) {
  // Cute text emoticons live in the notes source tree, one per line, so the
  // list can be edited without touching the UI code. A random line is picked
  // on every page load and language switch.
  const MUSIC_KAOMOJI_URL = new URL("../../src/notes/emoji/emoji.md", import.meta.url).href;
  const MUSIC_KAOMOJI_FALLBACK = ["¯\\_(ツ)_/¯", "(◕‿◕)"];
  let musicKaomojiPromise = null;
  let musicKaomojiRun = 0;

  function parseMusicKaomoji(text) {
    return text
      .split(/\r?\n/)
      .map((line) => line.trim().replace(/^[-*+]\s+/, "").trim())
      .filter((line) => line && !line.startsWith("#"));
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

  async function applyMusicKaomoji() {
    const run = ++musicKaomojiRun;
    const list = await loadMusicKaomoji();
    // A language switch or a page swap may have started a newer run while the
    // list was loading; only the latest run may write to the heading.
    if (run !== musicKaomojiRun) return;
    const heading = P.t("musicHeading");
    const kaomoji = list[Math.floor(Math.random() * list.length)];
    document.querySelectorAll('[data-i18n="musicHeading"]').forEach((el) => {
      const face = document.createElement("span");
      face.className = "music-kaomoji";
      face.setAttribute("aria-hidden", "true");
      face.textContent = ` ${kaomoji}`;
      el.replaceChildren(document.createTextNode(heading), face);
    });
  }

  window.addEventListener("zqwy:languagechange", applyMusicKaomoji);

  Object.assign(P, { initPage, applyMusicKaomoji });


  /* ---------- page lifecycle ---------- */

  function initPage() {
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
    if (initialQuery && P.els.status && P.els.results && P.els.input) {
      P.els.input.value = initialQuery;
      P.performSearch(initialQuery);
    } else if (params.get("catalog") === "1") {
      // Empty search from a secondary page lands on the home catalog.
      window.setTimeout(() => {
        P.openMenu();
        const url = new URL(window.location.href);
        url.searchParams.delete("catalog");
        window.history.replaceState({}, "", url);
      }, 80);
    }
  }}

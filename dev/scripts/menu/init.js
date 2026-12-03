/* menu/init.js — модуль скрипта menu.js. */
export function install(P) {
  Object.assign(P, { initPage });


  /* ---------- page lifecycle ---------- */

  function initPage() {
    P.refresh();
    P.applyMenuView();
    // transition.js replaces document.title and <meta> come from the fetched
    // document; re-apply the data-i18n keys copied onto them before pagechange.
    P.translateStatic();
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

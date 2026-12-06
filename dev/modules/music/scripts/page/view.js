/* music/view.js — модуль скрипта music.js. */
import { prefersReducedMotion } from "../../../../scripts/motion.js";

export function install(P) {
  Object.assign(P, { refresh, applyView, loadSavedView, changeView, applyFullscreen, applyCollapsed, fitSidebarToTitles, fitAlbumListHeight, pulseViewButton, setToolsExpanded, toggleTools });

  // Re-measure the list only after the collapse/expand transition settles.
  let listHeightTimer = 0;
  let listSpaceObserver = null;


  function refresh() {
    P.ensureLightbox();
    P.cancelAlbumSwitch?.(); // drop an in-flight release swap when the page is rebuilt
    P.ui = {
      albumList: document.getElementById("albumList"),
      albumFilter: document.getElementById("albumFilter"),
      musicCount: document.getElementById("musicCount"),
      musicToolsRow: document.querySelector(".music-tools-row"),
      albumToolsToggle: document.getElementById("albumToolsToggle"),
      albumToolsGroup: document.getElementById("albumToolsGroup"),
      musicLayout: document.querySelector(".music-layout"),
      viewButtons: [...document.querySelectorAll("[data-album-view]")],
      albumPanel: document.getElementById("albumPanel"),
      fullscreenBtn: document.getElementById("releasesFullscreen"),
      fullscreenLabel: document.getElementById("releasesFullscreenLabel"),
      expandBtn: document.getElementById("tracksExpand"),
      trackList: document.getElementById("trackList"),
      albumTitle: document.getElementById("albumTitle"),
      albumSubtitle: document.getElementById("albumSubtitle"),
      albumCoverImg: document.getElementById("albumCoverImg"),
      albumCoverLetter: document.getElementById("albumCoverLetter"),
      albumCover: document.getElementById("albumCover"),
      albumEmpty: document.getElementById("albumEmpty"),
      lightbox: document.getElementById("coverLightbox"),
      lightboxImg: document.getElementById("coverLightboxImg"),
      lightboxLetter: document.getElementById("coverLightboxLetter"),
      lightboxCaption: document.getElementById("coverLightboxCaption"),
      lightboxCopy: document.getElementById("coverLightboxCopy"),
      lightboxCopyStatus: document.getElementById("coverLightboxCopyStatus"),
    };
    watchAlbumListSpace();
    syncToolsInert();
    // Sync filter with the global search input (music mode) on refresh.
    const searchInput = document.getElementById("siteSearchInput");
    const form = searchInput?.closest("form");
    if (searchInput && form?.classList.contains("is-music-mode") && document.body?.dataset.searchScope === "music") {
      P.state.filterQuery = searchInput.value || "";
    }
    if (P.ui.expandBtn) {
      const label = P.state.collapsed ? P.t("musicShowReleases") : P.t("musicHideReleases");
      P.ui.expandBtn.setAttribute("aria-pressed", String(P.state.collapsed));
      P.ui.expandBtn.setAttribute("aria-label", label);
      P.ui.expandBtn.setAttribute("title", P.state.collapsed
        ? P.t("musicShowReleasesTip")
        : P.t("musicHideReleasesTip"));
    }
  }

  /* ---------- fold-out top tabs ---------- */

  function syncToolsInert() {
    if (!P.ui.albumToolsGroup) return;
    // Folded controls must not catch Tab focus while invisible. In tracks-only
    // mode the rail is always out (only the toggle hides), so keep it live too.
    const expanded = P.ui.musicToolsRow?.classList.contains("is-expanded");
    P.ui.albumToolsGroup.inert = !P.state.collapsed && !expanded;
  }

  function setToolsExpanded(on) {
    const expanded = !!on;
    P.ui.musicToolsRow?.classList.toggle("is-expanded", expanded);
    syncToolsInert();
    if (!P.ui.albumToolsToggle) return;
    const toggle = P.ui.albumToolsToggle;
    const key = expanded ? "musicHideTools" : "musicShowTools";
    toggle.classList.toggle("is-active", expanded);
    toggle.setAttribute("aria-expanded", String(expanded));
    toggle.dataset.i18nAriaLabel = key;
    toggle.dataset.i18nTitle = key;
    const label = P.t(key);
    toggle.setAttribute("aria-label", label);
    toggle.title = label;
  }

  function toggleTools() {
    setToolsExpanded(!P.ui.musicToolsRow?.classList.contains("is-expanded"));
  }

  /* ---------- release view mode ---------- */

  function applyView(nextView, persist = true) {
    P.state.view = P.VIEW_MODES.has(nextView) ? nextView : "list";
    document.body.dataset.musicView = P.state.view;
    for (const node of [P.ui.albumList, P.ui.musicLayout]) {
      node?.classList.remove("is-list", "is-cards", "is-large");
      node?.classList.add(`is-${P.state.view}`);
    }
    const viewOrder = ["list", "cards", "large"];
    document.querySelector(".album-view-toggle")?.style.setProperty("--view-index", String(viewOrder.indexOf(P.state.view)));
    P.ui.viewButtons?.forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.albumView === P.state.view));
    });
    if (persist) {
      try { localStorage.setItem(P.STORAGE_VIEW, P.state.view); } catch {}
    }
  }

  function loadSavedView() {
    let saved = "";
    try { saved = localStorage.getItem(P.STORAGE_VIEW) || ""; } catch {}
    P.applyView(P.VIEW_MODES.has(saved) ? saved : "list", false);
  }

  function changeView(nextView) {
    const previous = P.captureReleaseRects();
    P.applyView(nextView);
    P.renderAlbums();
    P.animateReleaseRects(previous);
  }

  /* ---------- full-screen releases mode ---------- */

  function applyFullscreen(on) {
    const previous = P.captureReleaseRects();
    P.state.fullscreen = !!on;
    document.body.classList.toggle("music-releases-fullscreen", P.state.fullscreen);
    P.ui.musicLayout?.classList.toggle("is-fullscreen", P.state.fullscreen);
    P.ui.fullscreenBtn?.setAttribute("aria-pressed", String(P.state.fullscreen));
    if (P.ui.fullscreenLabel) {
      P.ui.fullscreenLabel.textContent = P.state.fullscreen ? P.t("musicHideReleases") : P.t("musicReleasesFullscreen");
    }
    if (P.ui.fullscreenBtn) {
      const label = P.state.fullscreen ? P.t("musicHideReleases") : P.t("musicReleasesFullscreen");
      P.ui.fullscreenBtn.setAttribute("aria-label", label);
      P.ui.fullscreenBtn.setAttribute("title", label);
    }
    P.renderAlbums();
    P.animateReleaseRects(previous);
  }

  // Hide the release sidebar entirely and let the selected album's tracks use
  // the whole page. The same button restores the release list.
  function applyCollapsed(on) {
    P.state.collapsed = !!on;
    document.body.classList.toggle("music-releases-collapsed", P.state.collapsed);
    if (P.state.collapsed) P.setToolsExpanded(false);
    syncToolsInert();
    if (P.state.collapsed && P.state.fullscreen) P.applyFullscreen(false);
    const label = P.state.collapsed ? P.t("musicShowReleases") : P.t("musicHideReleases");
    if (P.ui.expandBtn) {
      P.ui.expandBtn.setAttribute("aria-pressed", String(P.state.collapsed));
      P.ui.expandBtn.setAttribute("aria-label", label);
      P.ui.expandBtn.setAttribute("title", P.state.collapsed
        ? P.t("musicShowReleasesTip")
        : P.t("musicHideReleasesTip"));
    }
    if (!P.state.collapsed) {
      P.fitSidebarToTitles();
      // Filter/toolbar are still transitioning back to their full height, so
      // measure after the animation instead of overestimating the free space.
      window.clearTimeout(listHeightTimer);
      listHeightTimer = window.setTimeout(() => P.fitAlbumListHeight(), 460);
    }
  }

  // The release column hugs the longest visible title, leaving the rest of the
  // width for the track list. Measured with the real font of the row label.
  function fitSidebarToTitles() {
    if (!P.ui.albumList || !P.ui.musicLayout || P.state.fullscreen || !P.measureCtx) return;
    const labels = [...P.ui.albumList.querySelectorAll(".album-item-title, .album-card-title")];
    if (!labels.length) return;
    const style = getComputedStyle(labels[0]);
    // Measure with a constant weight: the active row becomes bold, and using
    // its weight here would resize the column on every release selection.
    P.measureCtx.font = `${style.fontStyle} 400 ${style.fontSize} ${style.fontFamily}`;
    let max = 0;
    labels.forEach((label) => {
      max = Math.max(max, P.measureCtx.measureText(label.textContent || "").width);
    });
    const large = P.state.view === "large";
    const cards = P.state.view === "cards" || large;
    const extra = large ? 150 : cards ? 96 : 62; // cover/gap/arrow or count + padding
    const baseMin = large ? 300 : cards ? 220 : 170;
    // Keep the release column proportional to the viewport on wide screens
    // instead of freezing it at a 340–480px phone-era cap. Leave room for the
    // track list even on smaller landscape windows.
    const viewport = document.documentElement.clientWidth || window.innerWidth || 0;
    const room = Math.max(0, viewport - 48 - (large ? 520 : cards ? 440 : 360));
    const fluidCap = Math.round(viewport * (large ? 0.42 : cards ? 0.36 : 0.32));
    const upper = large ? 900 : cards ? 680 : 560;
    const min = Math.round(Math.max(baseMin, Math.min(upper, viewport * (large ? 0.24 : cards ? 0.2 : 0.16))));
    const maxWidth = Math.max(min, Math.min(upper, fluidCap, room));
    const width = Math.round(Math.min(maxWidth, Math.max(min, max + extra)));
    const property = large ? "--album-columns-large" : cards ? "--album-columns-cards" : "--album-columns";
    P.ui.musicLayout.style.setProperty(property, `${width}px`);
  }

  // The list view uses every pixel of the page height that is left below it,
  // then scrolls inside itself. Measure the real top offset instead of
  // subtracting a hard-coded header height from 100dvh: the page header,
  // filter and toolbar change size across widths and languages.
  function fitAlbumListHeight() {
    const list = P.ui.albumList;
    if (!list) return;
    // In full-screen and collapsed modes CSS owns the height (none / 0) and
    // the list is not in its normal place, so keep the last sane value and
    // let the collapse/expand transition reuse it.
    if (P.state.fullscreen || P.state.collapsed) return;
    const viewport = window.innerHeight || document.documentElement.clientHeight || 0;
    const top = list.getBoundingClientRect().top;
    if (!viewport || !top) return;
    // Leave the same 24px breathing gap the sticky sidebar uses.
    const available = Math.max(210, Math.round(viewport - top - 24));
    document.documentElement.style.setProperty("--album-list-max-height", `${available}px`);
  }

  // Anything above the list (page heading, filter, toolbar with the release
  // count) can change height after the catalog renders, for example when a
  // web font finishes loading or a heading wraps. Watch those blocks so the
  // measured max-height never goes stale.
  function watchAlbumListSpace() {
    if (typeof ResizeObserver !== "function") return;
    listSpaceObserver?.disconnect();
    listSpaceObserver = new ResizeObserver(() => fitAlbumListHeight());
    const above = [
      document.querySelector(".music-head"),
      P.ui.albumFilter,
      document.querySelector(".music-tools-row"),
    ];
    for (const node of above) {
      if (node) listSpaceObserver.observe(node);
    }
  }

  function pulseViewButton(button) {
    if (!button || prefersReducedMotion()) return;
    button.classList.remove("is-switching");
    void button.offsetWidth;
    button.classList.add("is-switching");
    const done = () => {
      button.classList.remove("is-switching");
      button.removeEventListener("animationend", done);
    };
    button.addEventListener("animationend", done);
  }}

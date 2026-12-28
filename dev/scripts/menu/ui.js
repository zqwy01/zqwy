/* menu/ui.js — модуль скрипта menu.js. */
export function install(P) {
  Object.assign(P, { refresh, updateMenuOrigin, finishClose, openMenu, closeMenu, updateSearchLayout, clearReturnReveal, syncSearchModeUI, setSearchMode, toggleSearchMode, applyMusicSearchFilter, applyScopedFilter, clearScopedFilter, openCatalogPanel, openSettingsPanel, openSettingsResult });


  /* Returning from a module page must not paint the closed home page while the
     catalog starts opening. The page content stays hidden for the whole time
     the catalog is open (body.menu-returning in base.css), while the catalog
     itself runs its ordinary open animation: the mask grows from the logo and
     the items appear one after another. The loader fades out on top of those
     first frames, so the visitor sees the catalog unfolding rather than a
     blank page. */
  function clearReturnReveal() {
    document.body.classList.remove("menu-returning");
  }

  function refresh() {
    // A SPA page swap throws away the old DOM; drop marks and counters that
    // belonged to it before wiring the fresh elements.
    P.clearWordHighlights();
    P.clearReturnReveal();
    const container = document.querySelector("#menuButtonContainer");
    const menu = document.querySelector("#siteMenu");

    // A page swap destroys the old DOM: drop any in-flight close state before
    // the new elements are wired up (transition.js may then click the logo to
    // reopen the catalog on a "back" link).
    P.closing = false;
    if (P.closeTimer) { window.clearTimeout(P.closeTimer); P.closeTimer = null; }
    menu?.classList.remove("is-closing");
    container?.querySelector(".menu-open-button")?.classList.remove("is-pointer-hover");

    // Remember where the row belongs in the document so it can be put back
    // after the catalog closes (and after SPA page swaps rebuild the DOM).
    // If refresh() arrives while the row is docked, keep the saved slot.
    if (!P.rowPlaceholder || !P.rowPlaceholder.isConnected) {
      P.rowHome = container?.parentElement || null;
      P.rowNext = container?.nextSibling || null;
    }
    P.rowPlaceholder = P.rowPlaceholder?.isConnected ? P.rowPlaceholder : null;

    P.els = {
      container,
      menu,
      panel: menu?.querySelector(".site-menu") || null,
      logo: container?.querySelector(".menu-open-button") || null,
      row: container?.querySelector(".menu-trigger-row") || null,
      form: document.querySelector("#siteSearch"),
      input: document.querySelector("#siteSearchInput"),
      status: document.getElementById("search-status"),
      results: document.getElementById("search-results"),
      resultsArea: document.querySelector(".home-search-area"),
      settingsForm: document.getElementById("site-settings-form"),
      saved: document.getElementById("settings-saved"),
      reset: document.getElementById("settings-reset"),
      pwaInstallBtn: document.getElementById("pwa-install-btn"),
      pwaInstallStatus: document.getElementById("pwa-install-status"),
      pwaOfflineStatus: document.getElementById("pwa-offline-status"),
      pwaOfflineProgress: document.getElementById("pwa-offline-progress"),
      pwaOfflinePhase: document.getElementById("pwa-offline-phase"),
      pwaOfflinePercent: document.getElementById("pwa-offline-percent"),
      pwaOfflineBar: document.getElementById("pwa-offline-bar"),
      pwaOfflineCurrent: document.getElementById("pwa-offline-current"),
      pwaOfflineDetail: document.getElementById("pwa-offline-detail"),
      pwaOfflineFiles: document.getElementById("pwa-offline-files"),
      pwaOfflineFolderBtn: document.getElementById("pwa-offline-folder-btn"),
      pwaOfflinePermissionBtn: document.getElementById("pwa-offline-permission-btn"),
      pwaOfflineDownloadBtn: document.getElementById("pwa-offline-download-btn"),
      pwaOfflineCancelBtn: document.getElementById("pwa-offline-cancel-btn"),
      pwaOfflineClearBtn: document.getElementById("pwa-offline-clear-btn"),
    };

    // The dropdown lives inside the form so it follows search to every page;
    // creating it here also covers pages fetched by the SPA navigator.
    if (P.els.form && P.els.input && !document.getElementById("searchSuggestions")) {
      const list = document.createElement("div");
      list.className = "search-suggestions";
      list.id = "searchSuggestions";
      list.setAttribute("role", "listbox");
      list.setAttribute("aria-label", P.t("suggestions"));
      list.hidden = true;
      P.els.form.appendChild(list);

      P.els.input.setAttribute("role", "combobox");
      P.els.input.setAttribute("aria-autocomplete", "list");
      P.els.input.setAttribute("aria-controls", "searchSuggestions");
      P.els.input.setAttribute("aria-expanded", "false");
    }
    P.els.suggestions = document.getElementById("searchSuggestions");
    P.currentSuggestions = [];
    P.activeSuggestion = -1;

    // One search field, mode toggles. "music"/"links"/"games"/"wiki" filter that
    // module's catalog; "site" restores normal site search.
    P.els.modeToggle = document.getElementById("searchModeToggle");
    P.els.modeToggles = [];
    if (P.els.form && P.els.input) {
      const wrapId = "searchModeBookmarks";
      let wrap = document.getElementById(wrapId);
      if (!wrap) {
        wrap = document.createElement("div");
        wrap.className = "search-mode-bookmarks";
        wrap.id = wrapId;
        P.els.form.appendChild(wrap);
      }
      P.els.modeBookmarks = wrap;
      const scope = P.searchScope();
      // All search modes are available in every service; on a scoped page the
      // matching mode is preselected so the local catalog can still be filtered.
      const modes = P.SEARCH_MODES || ["music", "links", "games", "wiki", "settings"];
      wrap.replaceChildren();
      for (const mode of modes) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "search-mode-toggle";
        btn.dataset.searchMode = mode;
        if (mode === "music") btn.id = "searchModeToggle"; // backward compat
        btn.innerHTML = modeIconSvg(modeMeta(mode)?.icon || mode);
        wrap.appendChild(btn);
        P.els.modeToggles.push(btn);
      }
      P.els.modeToggle = P.els.modeToggles[0] || null;
      P.els.form.classList.add("has-mode-toggle");
      if (scope) {
        P.searchMode = scope;
        P.saveSearchMode(scope);
      } else {
        P.searchMode = "site";
      }
    } else {
      P.searchMode = "site";
      document.getElementById("searchModeBookmarks")?.remove();
      P.els.modeBookmarks = null;
      P.els.modeToggle = null;
      P.els.modeToggles = [];
      P.els.form?.classList.remove("has-mode-toggle", "is-music-mode");
    }
    P.syncSearchModeUI();
    // If landing on a scoped page with its own mode active, re-apply the filter.
    const scopeNow = P.searchScope();
    if (scopeNow && P.searchMode === scopeNow && P.els.input?.value) {
      P.applyScopedFilter(P.els.input.value, scopeNow);
    }

    P.els.hasMenu = !!(P.els.menu && P.els.panel && P.els.logo && P.els.logo.tagName === "BUTTON");
    P.updateMenuOrigin();
    P.syncPwaInstallUI?.();
    P.syncPwaOfflineUI?.();
    if (!P._searchMotionBound) {
      P._searchMotionBound = true;
      window.addEventListener("zqwy:motionchange", () => {
        if (P.searchWidthMotion?.raf) cancelAnimationFrame(P.searchWidthMotion.raf);
        P.searchWidthMotion = null;
        P.updateSearchLayout();
      });
    }
  }

  /* The row is an ordinary in-flow element. While the catalog is open the
     document is scroll-locked, so the row lives inside the panel's own scroll
     container — otherwise it stays pinned at the top and looks like a header
     instead of scrolling with the catalog. Two details keep that move invisible:

     1. An empty placeholder holds the row's old slot in the page. Without it
        the headings jump up under the logo while the mask reveal is still
        growing, which looks like text landing on the logo for one frame.
     2. --menu-row-open-top stores the row's closed viewport top. home.css uses
        it as the docked padding, so the logo and search keep the exact same
        coordinates instead of shifting by the padding difference.

     These variables are the centre of the logo button in viewport pixels and
     are used by base.css as the origin of the mask reveal. */
  function updateMenuOrigin(force = false) {
    if (!P.els.menu || !P.els.logo) return;
    // While the catalog is open the row is docked inside the scroll container.
    // Scrolling moves the logo off-screen, and Android Chrome fires `resize`
    // when the URL bar hides/shows — recomputing from an off-screen logo would
    // push the mask origin above the viewport and expose the backdrop as a
    // rounded "panel" at the bottom. The origin must stay fixed for the whole
    // open/close cycle; 200vmax covers the panel regardless, but the closing
    // animation needs the same origin it opened with.
    if (!force && (P.closing || P.els.menu.classList.contains("is-open"))) return;
    const rect = P.els.logo.getBoundingClientRect();
    const viewW = window.innerWidth || document.documentElement.clientWidth;
    const viewH = window.innerHeight || document.documentElement.clientHeight;
    const clamp = (value, max) => Math.round(Math.max(0, Math.min(max, value)));
    P.els.menu.style.setProperty("--menu-origin-x", `${clamp(rect.left + rect.width / 2, viewW)}px`);
    P.els.menu.style.setProperty("--menu-origin-y", `${clamp(rect.top + rect.height / 2, viewH)}px`);
  }

  /* ---------- menu overlay (home page only) ---------- */

  function dockRowToPanel() {
    const row = P.els.container;
    const host = P.els.panel;
    const content = host?.querySelector(".site-menu-content") || host;
    if (!row || !host || row.parentElement === host) return;

    // The logo sits inside the row's padding; the docked container starts at
    // the top of the panel. Store the logo's closed viewport top so home.css
    // can reproduce the exact same coordinates inside the overlay.
    if (P.els.menu && P.els.logo) {
      P.els.menu.style.setProperty("--menu-row-open-top", `${P.els.logo.getBoundingClientRect().top}px`);
    }

    if (row.parentElement === P.rowHome && P.rowHome?.isConnected) {
      const placeholder = document.createElement("div");
      placeholder.className = "menu-row-placeholder";
      placeholder.setAttribute("aria-hidden", "true");
      placeholder.style.height = `${row.offsetHeight}px`;
      P.rowHome.insertBefore(placeholder, row);
      P.rowPlaceholder = placeholder;
    }
    // Keep the row as a sibling of .site-menu-content, not a child: the
    // catalog background/reveal lives on a separate layer and the row must
    // never inherit its mask.
    host.insertBefore(row, content);
  }

  function dockRowToPage() {
    const row = P.els.container;
    if (!row || !P.rowHome || !P.rowHome.isConnected) return;
    if (row.parentElement !== P.rowHome) {
      if (P.rowNext && P.rowNext.parentNode === P.rowHome) P.rowHome.insertBefore(row, P.rowNext);
      else P.rowHome.appendChild(row);
    }
    if (P.rowPlaceholder?.parentElement === P.rowHome) P.rowHome.insertBefore(row, P.rowPlaceholder);
    P.rowPlaceholder?.remove();
    P.rowPlaceholder = null;
  }

  function finishClose() {
    dockRowToPage();
    P.closing = false;
    if (P.closeTimer) { window.clearTimeout(P.closeTimer); P.closeTimer = null; }
    P.els.menu?.classList.remove("is-closing");
    // Closing leaves the backdrop under the cursor for the whole animation, so
    // the button may lose native :hover at the end. Keep the glow while the
    // pointer is still over the logo (and on the way back from notes/services).
    if (P.els.logo) {
      const hovered = P.els.logo.matches?.(":hover") || P.pointerOverLogo === true;
      P.els.logo.classList.toggle("is-pointer-hover", hovered);
    }
    if (P.lastFocus && typeof P.lastFocus.focus === "function" && document.contains(P.lastFocus)) P.lastFocus.focus();
    else P.els.logo?.focus();
    P.lastFocus = null;
    // The DOM move above can drop :hover until the pointer moves; re-check once
    // layout has settled so the glow survives the handoff.
    requestAnimationFrame(() => P.syncLogoHover?.());
  }

  function openMenu(options = {}) {
    if (!P.els.hasMenu) return;
    if (P.els.menu.classList.contains("is-open")) {
      P.els.menu.setAttribute("aria-hidden", "false");
      P.els.logo.setAttribute("aria-expanded", "true");
      return;
    }
    const returning = options.returning === true;
    // A second click on the logo during the closing animation must reopen the
    // catalog immediately instead of being swallowed by the `closing` guard.
    if (P.closing) {
      if (P.closeTimer) { window.clearTimeout(P.closeTimer); P.closeTimer = null; }
      P.closing = false;
      P.els.menu.classList.remove("is-closing");
    }
    P.clearReturnReveal();
    if (returning) {
      // Hide the incoming home page at once. The catalog then animates from
      // its closed state exactly like a manual open, so there is no flash of
      // the closed page before the reveal.
      document.body.classList.add("menu-returning");
    }
    P.lastFocus = document.activeElement;
    P.prevOverflow = document.body.style.overflow;
    // Freeze the reveal origin from the logo's closed position, before the row
    // is moved into the scroll container and before any resize can report a
    // scrolled-away logo. It must not change again until the catalog closes.
    P.updateMenuOrigin(true);
    dockRowToPanel();
    // Compute the closed mask before the overlay becomes visible. Without
    // this flush some engines paint one frame with the fully open mask and the
    // catalog buttons flash over the logo.
    if (P.els.panel) void P.els.panel.offsetWidth;
    P.els.menu.classList.add("is-open");
    P.els.menu.setAttribute("aria-hidden", "false");
    P.els.logo.setAttribute("aria-expanded", "true");
    P.els.logo.setAttribute("aria-label", P.t("menuClose"));
    document.body.classList.add("menu-is-open");
    document.body.style.overflow = "hidden";
    P.els.panel.scrollTop = 0;
    // Docking moves the logo node; re-sync hover so glow doesn't drop on open.
    requestAnimationFrame(() => P.syncLogoHover?.());
  }

  /* Settings and other catalog groups are collapsible panels. Search results
     point into them, so open every ancestor and then the target group. The
     toggles own the height animation; reusing their click keeps one code path. */
  function openCatalogPanel(id) {
    const panel = document.getElementById(id);
    if (!panel) return false;
    const parentPanel = panel.parentElement?.closest(".collapsible-panel");
    if (parentPanel?.id) openCatalogPanel(parentPanel.id);
    const toggle = document.querySelector(`[data-toggle="${id}"]`);
    if (toggle && toggle.getAttribute("aria-expanded") !== "true") toggle.click();
    return true;
  }

  function openSettingsPanel() {
    return openCatalogPanel("cat-settings");
  }

  function openSettingsResult(id) {
    const fields = {
      "settings-language": 'select[name="language"]',
      "settings-theme": 'input[name="theme"]',
      "settings-palette": 'input[name="palette"]',
      "settings-animations": 'input[name="disableAnimations"]',
      "settings-search": 'input[name="rememberQuery"]',
      "settings-graph-engines": '[data-graph-engine="d3"]',
      "settings-menu-view": '[data-menu-view="list"]',
    };
    const reveal = () => {
      openSettingsPanel();
      const target = document.querySelector(fields[id] || "#cat-settings");
      if (!target) return;
      window.setTimeout(() => {
        const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
        if (target instanceof HTMLElement && typeof target.focus === "function") {
          target.focus({ preventScroll: true });
        }
      }, 180);
    };
    if (P.els.menu?.classList.contains("is-open")) reveal();
    else {
      P.openMenu();
      window.setTimeout(reveal, 140);
    }
  }

  function closeMenu() {
    if (!P.els.hasMenu || !P.els.menu.classList.contains("is-open") || P.closing) return;
    P.clearReturnReveal();
    P.closing = true;
    // Keep the row docked inside the panel until finishClose(). Moving it back
    // immediately removes its height from the scroll container, so every
    // catalog item jumps up by one row before the circular mask even starts.
    // Staying docked lets the panel collapse around the logo as one piece.
    P.els.menu.classList.remove("is-open");
    P.els.menu.classList.add("is-closing");
    P.els.menu.setAttribute("aria-hidden", "true");
    P.els.logo.setAttribute("aria-expanded", "false");
    P.els.logo.setAttribute("aria-label", P.t("menuOpen"));
    document.body.classList.remove("menu-is-open");
    document.body.style.overflow = P.prevOverflow;
    // Focusing now would scroll the panel back to the logo when the catalog
    // was scrolled down. finishClose() restores focus after the row is back in
    // the page.
    // Keep the overlay mounted until the slower close animation has finished.
    P.closeTimer = window.setTimeout(P.finishClose, 700);
  }

  /* ---------- compact search that grows with its text ---------- */

  function animateSearchWidth(target) {
    const row = P.els.row;
    if (!row) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
      || document.documentElement.dataset.motion === "off";
    const inline = parseFloat(row.style.getPropertyValue("--search-width"));
    const current = Number.isFinite(inline) ? inline : target;
    if (reduce) {
      if (P.searchWidthMotion?.raf) cancelAnimationFrame(P.searchWidthMotion.raf);
      P.searchWidthMotion = null;
      row.style.setProperty("--search-width", `${Math.round(target)}px`);
      return;
    }
    if (!P.searchWidthMotion) {
      // First layout: snap to the computed size (no slide on load).
      row.style.setProperty("--search-width", `${Math.round(target)}px`);
      P.searchWidthMotion = { value: target, v: 0, target, raf: 0, last: 0 };
      return;
    }
    const m = P.searchWidthMotion;
    m.target = target;
    if (Math.abs(m.value - target) < 0.35 && Math.abs(m.v) < 1) {
      m.value = target; m.v = 0;
      if (m.raf) { cancelAnimationFrame(m.raf); m.raf = 0; }
      row.style.setProperty("--search-width", `${Math.round(target)}px`);
      return;
    }
    if (m.raf) return;
    m.last = performance.now();
    const omega = 12; // critically damped: smooth, no overshoot, retarget-safe
    const tick = (now) => {
      const motion = P.searchWidthMotion;
      if (!motion || !P.els.row) return;
      motion.raf = 0;
      const dt = Math.min(0.05, Math.max(0.001, (now - motion.last) / 1000));
      motion.last = now;
      const d = motion.value - motion.target;
      const e = Math.exp(-omega * dt);
      const k = (motion.v + omega * d) * dt;
      motion.value = motion.target + (d + k) * e;
      motion.v = (motion.v - omega * k) * e;
      const done = Math.abs(motion.value - motion.target) < 0.35 && Math.abs(motion.v) < 1.5;
      if (done) {
        motion.value = motion.target;
        motion.v = 0;
        P.els.row.style.setProperty("--search-width", `${Math.round(motion.target)}px`);
        return;
      }
      P.els.row.style.setProperty("--search-width", `${motion.value.toFixed(2)}px`);
      motion.raf = requestAnimationFrame(tick);
    };
    m.raf = requestAnimationFrame(tick);
  }

  function updateSearchLayout() {
    if (!P.els.row || !P.els.logo || !P.els.input) return;
    const rowW = P.els.row.getBoundingClientRect().width;
    const logoW = P.els.logo.getBoundingClientRect().width;
    if (!rowW || !logoW) return;

    const rowStyle = window.getComputedStyle(P.els.row);
    const gap = parseFloat(rowStyle.getPropertyValue("--menu-row-gap")) || 8;
    const inputStyle = window.getComputedStyle(P.els.input);

    let wanted = 120;
    const ctx = document.createElement("canvas").getContext("2d");
    if (ctx) {
      ctx.font = [
        inputStyle.fontStyle, inputStyle.fontVariant, inputStyle.fontWeight,
        inputStyle.fontSize, inputStyle.fontFamily,
      ].join(" ");
      const sample = P.els.input.value || P.els.input.placeholder || P.t("search");
      wanted = ctx.measureText(sample).width + 34;
    }
    wanted = Math.max(120, wanted);
    // Fluid minimum from the stylesheet: the field should not shrink below the
    // comfortable size on wide screens even before the visitor types anything.
    wanted = Math.max(wanted, Math.min(520, Math.max(120, window.innerWidth * 0.22)));
    // The field grows to the right until its right edge reaches the row edge.
    // After that the right edge stays pinned and the extra width grows to the
    // left, pushing the logo. The whole layout must fit between two 8px row
    // insets: logo + gap + search field.
    const inset = 8;
    const maxSearch = Math.max(0, rowW - logoW - gap - inset * 2);
    animateSearchWidth(Math.min(wanted, maxSearch));
    P.updateMenuOrigin();
  }

  function modeMeta(mode) {
    const map = {
      music:    { placeholder: "searchMusicPlaceholder",    title: "searchMusicTitle",    on: "searchModeMusicOn",    off: "searchModeMusicOff",    icon: "music" },
      links:    { placeholder: "searchLinksPlaceholder",    title: "searchLinksTitle",    on: "searchModeLinksOn",    off: "searchModeLinksOff",    icon: "links" },
      games:    { placeholder: "searchGamesPlaceholder",    title: "searchGamesTitle",    on: "searchModeGamesOn",    off: "searchModeGamesOff",    icon: "games" },
      wiki:     { placeholder: "searchWikiPlaceholder",     title: "searchWikiTitle",     on: "searchModeWikiOn",     off: "searchModeWikiOff",     icon: "wiki" },
      settings: { placeholder: "searchSettingsPlaceholder", title: "searchSettingsTitle", on: "searchModeSettingsOn", off: "searchModeSettingsOff", icon: "settings" },
    };
    return map[mode] || null;
  }

  function modeIconSvg(kind) {
    if (kind === "links") return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M10.59 13.41a1 1 0 0 0 1.41 1.41l3-3a3 3 0 0 0-4.24-4.24l-1.06 1.06a1 1 0 1 0 1.41 1.41l1.06-1.06a1 1 0 1 1 1.41 1.41l-3 3Zm2.82-2.82a1 1 0 0 0-1.41-1.41l-3 3a3 3 0 1 0 4.24 4.24l1.06-1.06a1 1 0 1 0-1.41-1.41l-1.06 1.06a1 1 0 1 1-1.41-1.41l3-3ZM12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8Z"/></svg>';
    if (kind === "games") return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M7 7h10a5 5 0 0 1 4.58 7.06l-1.1 2.5A2.5 2.5 0 0 1 18.2 18a2.5 2.5 0 0 1-2.16-1.25L15.13 15h-6.26l-.91 1.75A2.5 2.5 0 0 1 5.8 18a2.5 2.5 0 0 1-2.28-1.44l-1.1-2.5A5 5 0 0 1 7 7Zm0 2a3 3 0 0 0-2.75 4.23l1.1 2.5a.5.5 0 0 0 .9-.02l1.47-2.83A1 1 0 0 1 8.6 13h6.8a1 1 0 0 1 .88.54l1.47 2.83a.5.5 0 0 0 .9.02l1.1-2.5A3 3 0 0 0 17 9H7Zm1 1h2v1h1v2H9v-1H8v-2Zm7 .5a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm2-1a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z"/></svg>';
    if (kind === "wiki") return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M6 3h9l3 3v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm8 1.5V7h2.5L14 4.5ZM8 11h8v2H8v-2Zm0 4h8v2H8v-2Zm0-8h4v2H8V7Z"/></svg>';
    if (kind === "settings") return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M19.14 12.94a7.43 7.43 0 0 0 .05-.94 7.43 7.43 0 0 0-.05-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.28 7.28 0 0 0-1.63-.94l-.36-2.54A.5.5 0 0 0 13.9 2h-3.8a.5.5 0 0 0-.49.42l-.36 2.54c-.58.23-1.12.54-1.63.94l-2.39-.96a.5.5 0 0 0-.6.22L2.71 8.48a.5.5 0 0 0 .12.64l2.03 1.58a7.43 7.43 0 0 0-.05.94 7.43 7.43 0 0 0 .05.94l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32a.5.5 0 0 0 .6.22l2.39-.96c.5.4 1.05.72 1.63.94l.36 2.54a.5.5 0 0 0 .49.42h3.8a.5.5 0 0 0 .49-.42l.36-2.54c.58-.22 1.13-.54 1.63-.94l2.39.96a.5.5 0 0 0 .6-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58ZM12 15.5A3.5 3.5 0 1 1 15.5 12 3.5 3.5 0 0 1 12 15.5Z"/></svg>';
    return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6Z"/></svg>';
  }

  function syncSearchModeUI() {
    const scope = P.searchScope();
    const activeMode = (P.searchMode && P.searchMode !== "site") ? P.searchMode : "";
    const activeForUi = !!activeMode;
    const activeMeta = modeMeta(activeMode);
    // A mode filters the local page only when it matches the current service.
    const localScoped = !!(scope && activeMode === scope);

    if (P.els.form) P.els.form.classList.toggle("is-music-mode", activeForUi);
    if (P.els.modeBookmarks) P.els.modeBookmarks.hidden = false;

    const buttons = P.els.modeToggles?.length ? P.els.modeToggles : (P.els.modeToggle ? [P.els.modeToggle] : []);
    for (const btn of buttons) {
      const mode = btn.dataset.searchMode || "music";
      const isOn = activeForUi && activeMode === mode;
      const meta = modeMeta(mode);
      btn.hidden = false;
      btn.classList.toggle("is-active", isOn);
      btn.setAttribute("aria-pressed", String(isOn));
      if (meta) {
        btn.innerHTML = modeIconSvg(meta.icon);
        const actionLabel = P.t(isOn ? meta.off : meta.on);
        btn.setAttribute("aria-label", actionLabel);
        btn.title = actionLabel;
      }
    }

    if (P.els.input) {
      const ph = activeForUi && activeMeta ? P.t(activeMeta.placeholder) : P.t("searchPlaceholder");
      const title = activeForUi && activeMeta ? P.t(activeMeta.title) : P.t("searchTitle");
      P.els.input.placeholder = ph;
      P.els.input.title = title;
      P.els.input.setAttribute("data-i18n-placeholder", activeForUi && activeMeta ? activeMeta.placeholder : "searchPlaceholder");
      P.els.input.setAttribute("data-i18n-title", activeForUi && activeMeta ? activeMeta.title : "searchTitle");
      // Local catalog filtering has no site suggestions; cross-service search does.
      P.els.input.setAttribute("aria-autocomplete", localScoped ? "none" : "list");
    }
    P.updateSearchLayout();
  }

  function applyMusicSearchFilter(query) {
    const value = String(query || "");
    // Legacy support if the old filter exists.
    const filter = document.getElementById("albumFilter");
    if (filter) {
      if (filter.value !== value) filter.value = value;
      filter.dispatchEvent(new Event("input", { bubbles: true }));
    }
    // Drive the music page module (no direct import coupling).
    window.dispatchEvent(new CustomEvent("zqwy:musicfilter", { detail: { query: value } }));
  }

  function normalizeText(value) {
    return String(value || "").toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim();
  }

  function applyLinksFilter(query) {
    const q = normalizeText(query);
    document.querySelectorAll(".links-page .links-grid").forEach((grid) => {
      let visible = 0;
      grid.querySelectorAll("li").forEach((li) => {
        const card = li.querySelector(".link-card");
        const text = normalizeText(card?.textContent || li.textContent);
        const show = !q || text.includes(q);
        li.hidden = !show;
        if (show) visible += 1;
      });
      const section = grid.closest(".links-section");
      if (section) section.hidden = !!q && visible === 0;
    });
  }

  function applyGamesFilter(query) {
    const q = normalizeText(query);
    document.querySelectorAll(".game-page .links-grid").forEach((grid) => {
      let visible = 0;
      grid.querySelectorAll("li").forEach((li) => {
        const card = li.querySelector(".game-card, .link-card");
        const text = normalizeText(card?.textContent || li.textContent);
        const show = !q || text.includes(q);
        li.hidden = !show;
        if (show) visible += 1;
      });
      const section = grid.closest(".links-section");
      if (section) section.hidden = !!q && visible === 0;
    });
  }

  function setNativeInputValue(input, value) {
    if (!input) return false;
    if (input.value === value) return true;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
    if (setter) setter.call(input, value);
    else input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }

  function applyWikiFilter(query) {
    const q = String(query || "");
    // Dedicated wiki-module filters (graph/dictionary/obsidian) use their own inputs.
    const graphInput = document.getElementById("graphSearch");
    if (graphInput) { setNativeInputValue(graphInput, q); return; }
    const dictInput = document.getElementById("dictionarySearch");
    if (dictInput) { setNativeInputValue(dictInput, q); return; }
    const obsInput = document.getElementById("obsidianSearch");
    if (obsInput) { setNativeInputValue(obsInput, q); return; }

    const nq = normalizeText(q);
    const page = document.querySelector(".notes-page, .notes-index, .wiki-page");
    if (!page) return;
    const links = [...page.querySelectorAll(".note-tree-link, .notes-index a, .wiki-note-link")];
    links.forEach((link) => {
      const text = normalizeText(link.textContent);
      const show = !nq || text.includes(nq);
      link.hidden = !show;
      const li = link.closest("li");
      if (li) li.hidden = !show;
    });
    // Hide folders with no visible links when filtering.
    page.querySelectorAll(".notes-folder").forEach((folder) => {
      if (!nq) {
        folder.hidden = false;
        folder.open = false;
        return;
      }
      const hasVisible = !!folder.querySelector(".note-tree-link:not([hidden]), a:not([hidden])");
      folder.hidden = !hasVisible;
      if (hasVisible) folder.open = true;
    });
  }

  function applyScopedFilter(query, scope = P.searchScope()) {
    const value = String(query || "");
    if (scope === "music") return P.applyMusicSearchFilter(value);
    if (scope === "links") return applyLinksFilter(value);
    if (scope === "games") return applyGamesFilter(value);
    if (scope === "wiki") return applyWikiFilter(value);
  }

  function clearScopedFilter(scope = P.searchScope()) {
    P.applyScopedFilter("", scope);
  }

  function setSearchMode(mode, options = {}) {
    const scope = P.searchScope();
    const prev = P.searchMode;
    // Toggle the selected mode on/off. Every mode is available on every page.
    const next = (P.SEARCH_MODES.includes(mode) && mode !== prev) ? mode : "site";

    P.searchMode = next;
    P.saveSearchMode(next);
    P.syncSearchModeUI();

    if (scope && next === scope) {
      P.hideSuggestions();
      P.clearWordHighlights();
      P.applyScopedFilter(P.els.input?.value || "", scope);
      return;
    }

    // Leaving the current service's local filter restores its full catalog.
    if (scope && prev === scope) P.clearScopedFilter(scope);

    if (options.submit === true) {
      const q = (P.els.input?.value || "").trim();
      if (!q) return;
      P.hideSuggestions();
      if (P.els.status && P.els.results) P.performSearch(q);
      else P.submitSiteSearch(q);
      return;
    }

    const q = (P.els.input?.value || "").trim();
    if (q) {
      P.hideSuggestions();
      P.updateSuggestions();
    } else {
      P.hideSuggestions();
    }
  }

  function toggleSearchMode(mode) {
    if (!mode) return;
    P.setSearchMode(P.searchMode === mode ? "site" : mode);
  }}

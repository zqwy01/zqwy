/* menu/ui.js — модуль скрипта menu.js. */
export function install(P) {
  Object.assign(P, { refresh, updateMenuOrigin, finishClose, openMenu, closeMenu, updateSearchLayout, clearReturnReveal, syncSearchModeUI, setSearchMode, toggleSearchMode, applyMusicSearchFilter });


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

    // One search field, two modes. "music" searches/filters the music catalog;
    // "site" restores normal site search. The toggle is available on all pages.
    P.els.modeToggle = document.getElementById("searchModeToggle");
    if (P.els.form && P.els.input) {
      if (!P.els.modeToggle) {
        const wrap = document.createElement("div");
        wrap.className = "search-mode-bookmarks";
        wrap.id = "searchModeBookmarks";

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "search-mode-toggle";
        btn.id = "searchModeToggle";
        btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6Z"/></svg>';
        wrap.appendChild(btn);
        P.els.form.appendChild(wrap);
        P.els.modeToggle = btn;
        P.els.modeBookmarks = wrap;
      } else {
        P.els.modeBookmarks = document.getElementById("searchModeBookmarks") || P.els.modeToggle.parentElement;
      }
      P.els.form.classList.add("has-mode-toggle");
      const saved = P.loadSearchMode();
      const onMusicPage = P.isMusicScope();
      // Default to music mode on the music page; elsewhere default to site search.
      P.searchMode = saved ? (saved === "music" ? "music" : "site") : (onMusicPage ? "music" : "site");
    } else {
      P.searchMode = "site";
      P.els.modeBookmarks?.remove();
      P.els.modeToggle?.remove();
      P.els.modeToggle = null;
      P.els.modeBookmarks = null;
      P.els.form?.classList.remove("has-mode-toggle", "is-music-mode");
    }
    P.syncSearchModeUI();
    // If landing on music page in music mode with a prefilled query, apply it.
    if (P.isMusicScope() && P.searchMode === "music" && P.els.input?.value) {
      P.applyMusicSearchFilter(P.els.input.value);
    }

    P.els.hasMenu = !!(P.els.menu && P.els.panel && P.els.logo && P.els.logo.tagName === "BUTTON");
    P.updateMenuOrigin();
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
    if (P.lastFocus && typeof P.lastFocus.focus === "function" && document.contains(P.lastFocus)) P.lastFocus.focus();
    else P.els.logo?.focus();
    P.lastFocus = null;
  }

  function openMenu(options = {}) {
    if (!P.els.hasMenu || P.els.menu.classList.contains("is-open")) return;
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
    // The logo is anchored to the centre of the row and the search field grows
    // to its RIGHT, so only the space from the logo's right edge to the row's
    // right edge is available. Using the whole row width here used to push the
    // pair off-centre and move the logo as the query grew.
    const maxSearch = Math.max(0, rowW / 2 - logoW / 2 - gap - 8);
    P.els.row.style.setProperty("--search-width", `${Math.round(Math.min(wanted, maxSearch))}px`);
    P.updateMenuOrigin();
  }

  function syncSearchModeUI() {
    const onMusicPage = P.isMusicScope();
    const musicMode = P.searchMode === "music";
    if (P.els.form) P.els.form.classList.toggle("is-music-mode", musicMode);
    if (P.els.modeBookmarks) P.els.modeBookmarks.hidden = false;
    if (P.els.modeToggle) {
      P.els.modeToggle.hidden = false;
      P.els.modeToggle.classList.toggle("is-active", musicMode);
      P.els.modeToggle.setAttribute("aria-pressed", String(musicMode));
      const actionLabel = P.t(musicMode ? "searchModeMusicOff" : "searchModeMusicOn");
      P.els.modeToggle.setAttribute("aria-label", actionLabel);
      P.els.modeToggle.title = actionLabel;
    }
    if (P.els.input) {
      const ph = musicMode ? P.t("searchMusicPlaceholder") : P.t("searchPlaceholder");
      const title = musicMode ? P.t("searchMusicTitle") : P.t("searchTitle");
      P.els.input.placeholder = ph;
      P.els.input.title = title;
      P.els.input.setAttribute("data-i18n-placeholder", musicMode ? "searchMusicPlaceholder" : "searchPlaceholder");
      P.els.input.setAttribute("data-i18n-title", musicMode ? "searchMusicTitle" : "searchTitle");
      // Music mode uses catalog filtering/search (no site page suggestions).
      P.els.input.setAttribute("aria-autocomplete", musicMode ? "none" : "list");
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

  function setSearchMode(mode, options = {}) {
    const onMusicPage = P.isMusicScope();
    const next = mode === "music" ? "music" : "site";
    const prev = P.searchMode;
    P.searchMode = next;
    P.saveSearchMode(next);
    P.syncSearchModeUI();

    if (next === "music") {
      P.hideSuggestions();
      P.clearWordHighlights();
      if (onMusicPage) P.applyMusicSearchFilter(P.els.input?.value || "");
      else if (options.submit === true) {
        const q = (P.els.input?.value || "").trim();
        P.submitMusicCatalogSearch(q);
      }
      return;
    }

    // Leaving music mode.
    if (onMusicPage && prev === "music") P.applyMusicSearchFilter("");
    if (options.submit === true) {
      const q = (P.els.input?.value || "").trim();
      if (q && P.els.status && P.els.results) P.performSearch(q);
      else if (q) P.submitSiteSearch(q);
    } else {
      const q = (P.els.input?.value || "").trim();
      if (q) P.updateSuggestions();
    }
  }

  function toggleSearchMode() {
    P.setSearchMode(P.searchMode === "music" ? "site" : "music");
  }}

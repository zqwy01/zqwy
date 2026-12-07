/* menu/ui.js — модуль скрипта menu.js. */
export function install(P) {
  Object.assign(P, { refresh, updateMenuOrigin, finishClose, openMenu, closeMenu, updateSearchLayout, clearReturnReveal, syncSearchModeUI, setSearchMode, toggleSearchMode, applyMusicSearchFilter, applyScopedFilter });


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

    // One search field, mode toggle. "music"/"links"/"games"/"wiki" filter that
    // module's catalog; "site" restores normal site search. Toggle is available on all pages.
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
      const scope = P.searchScope();
      // Entering a scoped app auto-enables its filter mode; main/home has no filters.
      if (scope) {
        P.searchMode = scope;
        P.saveSearchMode(scope);
      } else {
        P.searchMode = "site";
        P.saveSearchMode("site");
      }
    } else {
      P.searchMode = "site";
      P.els.modeBookmarks?.remove();
      P.els.modeToggle?.remove();
      P.els.modeToggle = null;
      P.els.modeBookmarks = null;
      P.els.form?.classList.remove("has-mode-toggle", "is-music-mode");
    }
    P.syncSearchModeUI();
    // If landing on a scoped page in scoped mode with a prefilled query, apply it.
    const scopeNow = P.searchScope();
    if (scopeNow && P.searchMode === scopeNow && P.els.input?.value) {
      P.applyScopedFilter(P.els.input.value, scopeNow);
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

  function modeMeta(mode) {
    const map = {
      music: { placeholder: "searchMusicPlaceholder", title: "searchMusicTitle", on: "searchModeMusicOn", off: "searchModeMusicOff", icon: "music" },
      links: { placeholder: "searchLinksPlaceholder", title: "searchLinksTitle", on: "searchModeLinksOn", off: "searchModeLinksOff", icon: "links" },
      games: { placeholder: "searchGamesPlaceholder", title: "searchGamesTitle", on: "searchModeGamesOn", off: "searchModeGamesOff", icon: "games" },
      wiki:  { placeholder: "searchWikiPlaceholder",  title: "searchWikiTitle",  on: "searchModeWikiOn",  off: "searchModeWikiOff",  icon: "wiki" },
    };
    return map[mode] || null;
  }

  function modeIconSvg(kind) {
    if (kind === "links") return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M10.59 13.41a1 1 0 0 0 1.41 1.41l3-3a3 3 0 0 0-4.24-4.24l-1.06 1.06a1 1 0 1 0 1.41 1.41l1.06-1.06a1 1 0 1 1 1.41 1.41l-3 3Zm2.82-2.82a1 1 0 0 0-1.41-1.41l-3 3a3 3 0 1 0 4.24 4.24l1.06-1.06a1 1 0 1 0-1.41-1.41l-1.06 1.06a1 1 0 1 1-1.41-1.41l3-3ZM12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8Z"/></svg>';
    if (kind === "games") return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M7 7h10a5 5 0 0 1 4.58 7.06l-1.1 2.5A2.5 2.5 0 0 1 18.2 18a2.5 2.5 0 0 1-2.16-1.25L15.13 15h-6.26l-.91 1.75A2.5 2.5 0 0 1 5.8 18a2.5 2.5 0 0 1-2.28-1.44l-1.1-2.5A5 5 0 0 1 7 7Zm0 2a3 3 0 0 0-2.75 4.23l1.1 2.5a.5.5 0 0 0 .9-.02l1.47-2.83A1 1 0 0 1 8.6 13h6.8a1 1 0 0 1 .88.54l1.47 2.83a.5.5 0 0 0 .9.02l1.1-2.5A3 3 0 0 0 17 9H7Zm1 1h2v1h1v2H9v-1H8v-2Zm7 .5a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm2-1a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z"/></svg>';
    if (kind === "wiki") return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M6 3h9l3 3v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm8 1.5V7h2.5L14 4.5ZM8 11h8v2H8v-2Zm0 4h8v2H8v-2Zm0-8h4v2H8V7Z"/></svg>';
    return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6Z"/></svg>';
  }

  function syncSearchModeUI() {
    const scope = P.searchScope();
    const active = scope && P.searchMode === scope;
    const meta = modeMeta(active ? P.searchMode : (scope || "music"));
    if (P.els.form) P.els.form.classList.toggle("is-music-mode", active);
    if (P.els.modeBookmarks) P.els.modeBookmarks.hidden = !scope;
    if (P.els.modeToggle) {
      P.els.modeToggle.hidden = !scope;
      P.els.modeToggle.classList.toggle("is-active", active);
      P.els.modeToggle.setAttribute("aria-pressed", String(active));
      if (meta) P.els.modeToggle.innerHTML = modeIconSvg(meta.icon);
      const actionLabel = meta ? P.t(active ? meta.off : meta.on) : P.t("search");
      P.els.modeToggle.setAttribute("aria-label", actionLabel);
      P.els.modeToggle.title = actionLabel;
    }
    if (P.els.input) {
      const ph = active && meta ? P.t(meta.placeholder) : P.t("searchPlaceholder");
      const title = active && meta ? P.t(meta.title) : P.t("searchTitle");
      P.els.input.placeholder = ph;
      P.els.input.title = title;
      P.els.input.setAttribute("data-i18n-placeholder", active && meta ? meta.placeholder : "searchPlaceholder");
      P.els.input.setAttribute("data-i18n-title", active && meta ? meta.title : "searchTitle");
      // Scoped mode filters local catalog (no site page suggestions).
      P.els.input.setAttribute("aria-autocomplete", active ? "none" : "list");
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
    // On a scoped page only that scope or site is meaningful.
    const next = (scope && mode === scope) ? scope : (scope ? "site" : (P.SEARCH_MODES.includes(mode) ? mode : "site"));
    const prev = P.searchMode;
    P.searchMode = next;
    P.saveSearchMode(next);
    P.syncSearchModeUI();

    if (scope && next === scope) {
      P.hideSuggestions();
      P.clearWordHighlights();
      P.applyScopedFilter(P.els.input?.value || "", scope);
      return;
    }

    // Leaving scoped mode on scoped page.
    if (scope && prev === scope) P.clearScopedFilter(scope);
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
    const scope = P.searchScope();
    if (!scope) return;
    P.setSearchMode(P.searchMode === scope ? "site" : scope);
  }}

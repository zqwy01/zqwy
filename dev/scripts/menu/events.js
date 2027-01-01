/* menu/events.js — модуль скрипта menu.js. */
import { applyMotionLevel, applyAnimationsDisabled, prefersReducedMotion } from "../motion.js";

export function bindEvents(P) {

  // The expand transition settles the panel's inline `max-height` either on
  // `transitionend` or on a fallback timer. A newer toggle replaces the pending
  // settle, so an older timer cannot snap the panel to `none` mid-animation.
  const pendingSettles = new WeakMap();
  function cancelPendingSettle(panel) {
    const state = pendingSettles.get(panel);
    if (!state) return;
    pendingSettles.delete(panel);
    window.clearTimeout(state.timer);
    panel.removeEventListener("transitionend", state.onEnd);
  }

  /* ---------- one delegated listener set for the whole site ---------- */

  // The logo glow is CSS :hover. During menu close the row is docked inside
  // the overlay and then moved back into the page at the very end; that DOM
  // move can drop native :hover even when the pointer never moved. Same when
  // returning from a service page (the old logo node is replaced). Track the
  // real pointer position and mirror it with a class so the glow persists.
  const syncLogoHover = (x = P.pointerX, y = P.pointerY) => {
    const logo = P.els?.logo;
    if (!logo || !logo.isConnected) return;
    let over = false;
    if (typeof x === "number" && typeof y === "number") {
      const hit = document.elementFromPoint(x, y);
      over = !!(hit && (hit === logo || logo.contains(hit)));
      // During menu close the overlay is pointer-events:none so hit-testing
      // skips the (docked) logo; also DOM moves can drop :hover. Fall back to
      // the logo's geometry when the pointer position is known.
      if (!over) {
        const r = logo.getBoundingClientRect();
        over = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
      }
    } else {
      over = !!logo.matches?.(":hover");
    }
    P.pointerOverLogo = over;
    logo.classList.toggle("is-pointer-hover", over);
  };
  P.syncLogoHover = syncLogoHover;

  document.addEventListener("pointermove", (ev) => {
    P.pointerX = ev.clientX;
    P.pointerY = ev.clientY;
    if (!P.els?.logo) return;
    const over = ev.target instanceof Element && !!ev.target.closest("#menuOpenButton");
    if (over || P.pointerOverLogo) syncLogoHover(ev.clientX, ev.clientY);
  }, { passive: true });

  document.addEventListener("pointerover", (ev) => {
    const target = ev.target instanceof Element ? ev.target : null;
    if (target?.closest("#menuOpenButton")) {
      P.pointerOverLogo = true;
      P.els?.logo?.classList.add("is-pointer-hover");
    }
  });
  document.addEventListener("pointerout", (ev) => {
    const target = ev.target instanceof Element ? ev.target : null;
    if (!target?.closest("#menuOpenButton")) return;
    const related = ev.relatedTarget instanceof Element ? ev.relatedTarget : null;
    if (related?.closest("#menuOpenButton")) return;
    // Ignore spurious pointerout caused by overlay/pointer-events changes
    // during menu transitions when the cursor is still physically over logo.
    const x = typeof ev.clientX === "number" ? ev.clientX : P.pointerX;
    const y = typeof ev.clientY === "number" ? ev.clientY : P.pointerY;
    const logo = P.els?.logo;
    if (logo && typeof x === "number" && typeof y === "number") {
      const r = logo.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
        P.pointerOverLogo = true;
        logo.classList.add("is-pointer-hover");
        return;
      }
    }
    P.pointerOverLogo = false;
    P.els?.logo?.classList.remove("is-pointer-hover");
  });
  document.addEventListener("pointerleave", () => {
    P.pointerOverLogo = false;
    P.els?.logo?.classList.remove("is-pointer-hover");
  });
  window.addEventListener("blur", () => {
    P.pointerOverLogo = false;
    P.els?.logo?.classList.remove("is-pointer-hover");
  });

  // A link inside the catalog navigates with the SPA. Close first, in the
  // capture phase, so the logo/search block is back in the page before
  // transition.js replaces .page-content with the next document.
  document.addEventListener("click", (ev) => {
    const target = ev.target instanceof Element ? ev.target : null;
    if (!target || !P.els.hasMenu || !P.els.menu?.classList.contains("is-open")) return;
    if (target.closest("#menuOpenButton") || target.closest("[data-menu-close]")) return;
    if (target.closest("a[href]")) P.closeMenu();
  }, true);

  document.addEventListener("click", (ev) => {
    const target = ev.target instanceof Element ? ev.target : null;
    if (!target) return;

    const suggestion = target.closest("[data-suggestion]");
    if (suggestion && P.els.suggestions?.contains(suggestion)) {
      P.chooseSuggestion(Number(suggestion.dataset.suggestion));
      return;
    }

    const modeBtn = target.closest(".search-mode-toggle[data-search-mode]");
    if (modeBtn && P.els.form?.contains(modeBtn)) {
      P.toggleSearchMode(modeBtn.dataset.searchMode);
      return;
    }

    if (target.closest("#menuOpenButton") && P.els.hasMenu) {
      if (target.closest("[data-back]")) return;
      P.els.menu.classList.contains("is-open") ? P.closeMenu() : P.openMenu();
      return;
    }
    if (target.closest("[data-menu-close]")) { P.closeMenu(); return; }

    // The picker is a button group in site settings. Restrict to actual
    // buttons: the content container carries the layout in `data-menu-layout`,
    // so a broad `[data-menu-view]` match would swallow clicks on catalog
    // sections and their toggles.
    const viewButton = target.closest("button[data-menu-view]");
    if (viewButton && P.els.menu?.contains(viewButton)) {
      P.setMenuView(viewButton.dataset.menuView);
      return;
    }

    if (target.closest("#pwa-install-btn")) {
      P.handlePwaInstall?.();
      return;
    }
    if (target.closest("#pwa-offline-folder-btn")) {
      P.handlePwaOfflineChooseFolder?.();
      return;
    }
    if (target.closest("#pwa-offline-permission-btn")) {
      P.handlePwaOfflineGrantAccess?.();
      return;
    }
    if (target.closest("#pwa-offline-download-btn")) {
      P.handlePwaOfflineDownload?.();
      return;
    }
    if (target.closest("#pwa-offline-cancel-btn")) {
      P.handlePwaOfflineCancel?.();
      return;
    }
    if (target.closest("#pwa-offline-clear-btn")) {
      P.handlePwaOfflineClear?.();
      return;
    }

    if (target.closest("#settings-reset")) {
      localStorage.removeItem(P.SETTINGS_KEY);
      P.menuView = "list";
      P.applyMenuView();
      P.previewTheme = null;
      P.previewPalette = null;
      P.previewCustomColorValue = null;
      P.previewLanguage = null;
      P.previewFont = null;
      P.previewAnimations = null;
      P.applyFont("system");
      P.els.settingsForm?.reset();
      if (P.els.input) P.els.input.value = "";
      applyAnimationsDisabled(false);
      P.applyTheme("dark", true, "default");
      P.applyLanguage("en", true);
      P.loadBuildInfo();
      if (P.els.settingsForm) {
        const langSelect = P.els.settingsForm.querySelector('select[name="language"]');
        if (langSelect) langSelect.value = "en";
        const paletteRadio = P.els.settingsForm.querySelector('input[name="palette"][value="default"]');
        if (paletteRadio) paletteRadio.checked = true;
        const fontSelect = P.els.settingsForm.querySelector('select[name="font"]');
        if (fontSelect) fontSelect.value = "system";
        P.els.settingsForm.querySelectorAll("[data-custom-palette-controls]").forEach((el) => { el.hidden = true; });
        P.drawColorPicker?.(P.DEFAULT_CUSTOM_COLOR);
      }
      P.updateSearchLayout();
      P.setSavedMessage(P.t("resetDone"));
      P.syncPwaInstallUI?.();
      P.syncPwaOfflineUI?.();
      return;
    }

    const toggle = target.closest("[data-toggle]");
    if (toggle) {
      const panel = document.getElementById(toggle.getAttribute("data-toggle"));
      if (!panel) return;
      const isOpen = toggle.getAttribute("aria-expanded") === "true";
      cancelPendingSettle(panel);
      if (isOpen) {
        panel.style.maxHeight = `${panel.scrollHeight}px`;
        void panel.offsetHeight;
        panel.classList.remove("is-open");
        panel.style.maxHeight = "0px";
        toggle.setAttribute("aria-expanded", "false");
        panel.addEventListener("transitionend", function done(event) {
          if (event.propertyName !== "max-height") return;
          panel.removeEventListener("transitionend", done);
          // Reopening during the collapse must keep the panel's own state.
          if (panel.classList.contains("is-open")) return;
          panel.style.maxHeight = "";
        });
      } else {
        panel.style.maxHeight = "0px";
        void panel.offsetHeight;
        panel.classList.add("is-open");
        panel.style.maxHeight = `${panel.scrollHeight}px`;
        toggle.setAttribute("aria-expanded", "true");
        // `transitionend` is not guaranteed on mobile: a transition can be
        // collapsed to zero duration, or the engine can skip the repaint while
        // the catalog is clipped. Leaving the measured pixel height behind
        // clips everything that grows afterwards (the build line, an extra
        // hint) and shows the black catalog background over the form. Keep the
        // event as the happy path, but also settle on a timer.
        const state = { timer: 0, onEnd: null };
        const settle = () => {
          if (pendingSettles.get(panel) !== state) return;
          pendingSettles.delete(panel);
          panel.removeEventListener("transitionend", state.onEnd);
          window.clearTimeout(state.timer);
          if (!panel.classList.contains("is-open")) return;
          panel.style.maxHeight = "none";
          // Only nudge compact panels into view. A panel taller than the
          // catalog (settings) would align its top to the scroll container and
          // drag the docked logo/search off-screen right after the click.
          // Leave the scroll position alone instead; the visitor can scroll the
          // form, and the row still scrolls with the catalog when they do.
          const menu = panel.closest(".site-menu");
          const menuHeight = menu?.clientHeight || 0;
          if (!menuHeight || panel.scrollHeight <= menuHeight) {
            panel.scrollIntoView({ block: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" });
          }
        };
        state.onEnd = (event) => {
          if (event.propertyName === "max-height") settle();
        };
        state.timer = window.setTimeout(settle, 480);
        pendingSettles.set(panel, state);
        panel.addEventListener("transitionend", state.onEnd);
      }
    }
  });

  // Theme/palette preview immediately; only Save writes to localStorage.
  document.addEventListener("change", (ev) => {
    const target = ev.target instanceof Element ? ev.target : null;
    if (!target || !P.els.settingsForm?.contains(target)) return;
    if (target.matches('input[name="theme"]')) P.previewThemeChoice(target.value);
    if (target.matches('input[name="palette"]')) {
      P.previewPaletteChoice(target.value);
      P.els.settingsForm.querySelectorAll("[data-custom-palette-controls]").forEach((el) => {
        el.hidden = target.value !== "custom";
      });
      if (target.value === "custom") P.drawColorPicker?.();
    }
    if (target.matches('select[name="language"]')) P.previewLanguageChoice(target.value);
    if (target.matches('select[name="font"]')) P.previewFontChoice(target.value);
    if (target.matches('input[name="motionLevel"], select[name="motionLevel"]')) P.previewMotionChoice(target.value);
    if (target.matches('input[name="disableAnimations"]')) P.previewAnimationsChoice(target.checked);
  });

  document.addEventListener("input", (ev) => {
    if (ev.target === P.els.input) {
      P.updateSearchLayout();
      const scope = P.searchScope();
      // Scoped mode on scoped page: filter local catalog in place.
      if (scope && P.searchMode === scope) {
        P.hideSuggestions();
        P.applyScopedFilter(P.els.input.value || "", scope);
        return;
      }
      // One shared index load is in flight at a time; render suggestions only
      // after the visitor pauses so typing does not queue a dozen renders.
      if (P.suggestionTimer) window.clearTimeout(P.suggestionTimer);
      P.suggestionTimer = window.setTimeout(() => {
        P.suggestionTimer = 0;
        P.updateSuggestions();
      }, 140);
    }
  });

  // Keep focus in the field when a suggestion is pressed: the delayed blur
  // below would otherwise close the list before the click is delivered.
  document.addEventListener("mousedown", (ev) => {
    if (ev.target instanceof Element && ev.target.closest(".search-suggestions")) ev.preventDefault();
  });
  document.addEventListener("focusout", (ev) => {
    if (ev.target !== P.els.input) return;
    if (P.suggestionBlurTimer) window.clearTimeout(P.suggestionBlurTimer);
    P.suggestionBlurTimer = window.setTimeout(() => {
      P.hideSuggestions();
      P.suggestionBlurTimer = 0;
    }, 140);
  });

  document.addEventListener("submit", async (ev) => {
    if (ev.target === P.els.settingsForm) {
      ev.preventDefault();
      P.saveSettings();
      P.previewTheme = null;
      P.previewLanguage = null;
      P.previewFont = null;
      return;
    }
    if (ev.target !== P.els.form) return;
    ev.preventDefault();
    if (P.suggestionTimer) { window.clearTimeout(P.suggestionTimer); P.suggestionTimer = 0; }
    const query = (P.els.input?.value || "").trim();

    // A mode filters the local catalog only on its own service page.
    const scope = P.searchScope();
    if (scope && P.searchMode === scope) {
      P.hideSuggestions();
      P.applyScopedFilter(query, scope);
      P.els.input?.blur();
      return;
    }

    if (!query) {
      P.clearWordHighlights();
      P.lastSearchQuery = "";
      P.lastResultCount = 0;
      P.lastIndexError = false;
    }
    if (P.els.status && P.els.results) {
      P.performSearch(query);
      return;
    }
    // A specific mode searches the shared index. Looking for its words in the
    // current page would hide the actual results whenever the page happens to
    // contain the query.
    const activeMode = (P.searchMode && P.searchMode !== "site") ? P.searchMode : "";
    if (activeMode) {
      if (!query) P.submitScopedCatalog("", activeMode);
      else P.submitSiteSearch(query);
      return;
    }
    // No results area on this page: first look right here. Mark every matching
    // word and jump to the first one instead of leaving the page.
    let localIndex = null;
    P.els.input?.setAttribute("aria-busy", "true");
    try { localIndex = await P.loadIndex(); } catch { /* page search still works */ }
    finally { P.els.input?.removeAttribute("aria-busy"); }
    const localMatches = P.findPageMatches(query, localIndex);
    if (localMatches.length) {
      P.lastSearchQuery = query;
      P.lastResultCount = localMatches.length;
      P.lastIndexError = false;
      P.markTextMatches(query, localIndex);
      P.activateWordHighlight(0);
      P.els.input?.blur();
      return;
    }
    // Otherwise hand the query to the home page (keeping the selected mode).
    P.submitSiteSearch(query);
  });

  const isTypingTarget = (target) => target instanceof Element &&
    !!target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]');

  document.addEventListener("keydown", (ev) => {
    // Navigate the prefix list while the search field has focus.
    if (P.els.input && ev.target === P.els.input && P.els.suggestions && !P.els.suggestions.hidden) {
      if (ev.key === "ArrowDown") {
        ev.preventDefault();
        P.setActiveSuggestion(P.activeSuggestion + 1);
        return;
      }
      if (ev.key === "ArrowUp") {
        ev.preventDefault();
        P.setActiveSuggestion(P.activeSuggestion - 1);
        return;
      }
      if (ev.key === "Enter" && P.currentSuggestions.length) {
        ev.preventDefault();
        P.chooseSuggestion(P.activeSuggestion >= 0 ? P.activeSuggestion : 0);
        return;
      }
      if (ev.key === "Escape") {
        ev.preventDefault();
        P.hideSuggestions();
        return;
      }
    }

    // Enter on an unchanged query walks through every highlighted word.
    // A changed query falls through to the normal form submit (new search).
    if (!(P.isMusicScope() && P.searchMode === "music") &&
        ev.key === "Enter" && P.els.input && ev.target === P.els.input &&
        P.lastSearchQuery && P.normalize(P.els.input.value) === P.normalize(P.lastSearchQuery) &&
        P.wordHighlights.length) {
      ev.preventDefault();
      P.activateWordHighlight(P.activeWordIndex + (ev.shiftKey ? -1 : 1));
      return;
    }

    // Ctrl/Cmd+F focuses the site's own search instead of the browser's find.
    if ((ev.ctrlKey || ev.metaKey) && (ev.key === "f" || ev.key === "F" || ev.code === "KeyF")) {
      const input = P.els.input || document.getElementById("siteSearchInput");
      if (input) {
        ev.preventDefault();
        if (P.els.hasMenu && P.els.menu.classList.contains("is-open")) P.closeMenu();
        input.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
        input.focus({ preventScroll: true });
        input.select();
      }
      return;
    }
    // Finder-style "type to search": a plain character typed anywhere on the
    // page scrolls to the search field, focuses it and keeps the character.
    if (P.els.input && !isTypingTarget(ev.target) && !ev.ctrlKey && !ev.metaKey && !ev.altKey &&
        ev.key && ev.key.length === 1 && /[\p{L}\p{N}]/u.test(ev.key)) {
      ev.preventDefault();
      const input = P.els.input;
      if (P.els.hasMenu && P.els.menu.classList.contains("is-open")) P.closeMenu();
      input.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
      input.focus({ preventScroll: true });
      const start = input.selectionStart ?? input.value.length;
      const end = input.selectionEnd ?? start;
      input.setRangeText(ev.key, start, end, "end");
      // The shared input listener updates results and suggestions.
      input.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }

    if (ev.key === "Escape" && P.els.hasMenu && P.els.menu.classList.contains("is-open")) P.closeMenu();
  });

  P.systemQuery?.addEventListener?.("change", () => {
    const settings = P.readSettings() || {};
    const theme = P.previewTheme || settings.theme;
    if (theme === "system") P.applyTheme("system", true, P.previewPalette || settings.palette || "default");
  });

  P.initPage();
  window.addEventListener("resize", P.updateSearchLayout);
  window.addEventListener("zqwy:pagechange", P.initPage);
  // transition.js opens the catalog when a module page's "back" logo returns
  // home. menu.js hides the incoming page content, so the ordinary reveal can
  // play without flashing the closed home page first.
  window.addEventListener("zqwy:menuopen", (event) => {
    if (!P.els.hasMenu || P.els.menu.classList.contains("is-open")) return;
    P.openMenu({ returning: event.detail?.returning === true });
  });}

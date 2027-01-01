/* menu/theme.js — модуль скрипта menu.js. */
export function install(P) {
  Object.assign(P, {
    PALETTES: Array.isArray(P.PALETTES) ? P.PALETTES : ["default", "sepia", "nord", "forest", "ocean", "rose", "custom"],
    applyTheme,
    applyFont,
    previewThemeChoice,
    previewPaletteChoice,
    previewLanguageChoice,
    previewFontChoice,
    syncThemeColorMeta,
  });

  function normalizeTheme(theme) {
    return ["dark", "light", "system"].includes(theme) ? theme : "dark";
  }

  function normalizePalette(palette) {
    return P.PALETTES.includes(palette) ? palette : "default";
  }

  function resolveTheme(theme) {
    const normalized = normalizeTheme(theme);
    if (normalized !== "system") return normalized;
    return P.systemQuery && P.systemQuery.matches ? "light" : "dark";
  }

  // Generated palettes write these variables on <html>; switching back to a
  // static palette must remove all of them so CSS defaults take over again.
  const GENERATED_CSS_VARS = [
    "--bg", "--bg-elevated", "--bg-elevated-2", "--text", "--muted", "--accent", "--border",
    "--menu-text-color", "--menu-background", "--menu-button-background", "--menu-button-background-hover",
    "--menu-logo-glow", "--menu-search-bg", "--menu-search-text", "--menu-search-border",
    "--menu-search-placeholder", "--focus-border", "color-scheme",
  ];

  function clearGeneratedVars(root) {
    GENERATED_CSS_VARS.forEach((key) => root.style.removeProperty(key));
  }

  /* A colour-only change should glide, not replay the full light/dark wash.
     The class stays on for one transition and CSS retargets it on every drag
     step, so rapid picker updates never snap to the newest colour. */
  function startPaletteTransition() {
    const root = document.documentElement;
    root.classList.add("zqwy-palette-changing");
    if (P.paletteAnimTimer) window.clearTimeout(P.paletteAnimTimer);
    P.paletteAnimTimer = window.setTimeout(() => {
      root.classList.remove("zqwy-palette-changing");
      P.paletteAnimTimer = 0;
    }, 380);
  }

  function getPaletteColor() {
    const settings = P.readSettings?.() || {};
    return P.normalizeColor
      ? P.normalizeColor(P.previewCustomColorValue ?? settings.customColor ?? P.DEFAULT_CUSTOM_COLOR, P.DEFAULT_CUSTOM_COLOR)
      : (P.previewCustomColorValue ?? settings.customColor ?? P.DEFAULT_CUSTOM_COLOR);
  }

  function syncThemeColorMeta() {
    let color = "#000000";
    try {
      const value = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
      if (value) color = value;
    } catch {}
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
      meta.setAttribute("content", color);
    });
  }

  function applyTheme(theme, animate = false, paletteOverride, smooth = false) {
    const resolved = resolveTheme(theme);
    const root = document.documentElement;
    const palette = normalizePalette(
      paletteOverride ?? P.previewPalette ?? P.readSettings?.()?.palette ?? root.dataset.palette ?? "default"
    );
    const previous = root.dataset.palette;
    const generated = palette === "custom";
    const color = generated ? getPaletteColor() : null;
    if (smooth || (generated && previous !== palette) || (!generated && previous === "custom")) {
      startPaletteTransition();
    }

    if (animate) {
      root.classList.add("zqwy-theme-changing");
      root.setAttribute("data-theme-change-to", resolved);
      void root.offsetWidth;
      if (P.themeAnimTimer) window.clearTimeout(P.themeAnimTimer);
      P.themeAnimTimer = window.setTimeout(() => {
        root.classList.remove("zqwy-theme-changing");
        root.removeAttribute("data-theme-change-to");
        P.themeAnimTimer = 0;
        syncThemeColorMeta();
      }, 560);
    } else if (!P.themeAnimTimer) {
      root.classList.remove("zqwy-theme-changing");
      root.removeAttribute("data-theme-change-to");
    }

    root.dataset.theme = resolved === "light" ? "light" : "dark";
    root.dataset.palette = palette;
    if (generated && color && P.customColorVars) {
      const vars = P.customColorVars(color, resolved);
      for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
    } else clearGeneratedVars(root);
    syncThemeColorMeta();
    window.dispatchEvent(new CustomEvent("zqwy:themechange", { detail: { theme: resolved, palette, color } }));
  }

  function previewThemeChoice(theme) {
    if (!["dark", "light", "system"].includes(theme)) return;
    P.previewTheme = theme;
    P.applyTheme(theme, true);
    P.setSavedMessage(P.t("themePreview"), 0);
  }

  function previewPaletteChoice(palette) {
    if (!P.PALETTES.includes(palette)) return;
    P.previewPalette = palette;
    const theme = P.previewTheme || P.readSettings?.()?.theme || document.documentElement.dataset.theme || "dark";
    // Generated palettes morph in place; the light/dark wash is reserved for
    // an actual theme flip so a colour drag never flashes the whole page.
    const generated = palette === "custom";
    P.applyTheme(theme, !generated, palette, generated);
    P.setSavedMessage(P.t("themePreview"), 0);
  }

  function previewLanguageChoice(next) {
    if (!P.LANGUAGES.includes(next)) return;
    P.previewLanguage = next;
    P.applyLanguage(next, true);
    P.setSavedMessage(P.t("languagePreview"), 0);
  }

  function normalizeFont(font) {
    return P.FONTS.includes(font) ? font : "system";
  }

  function applyFont(font) {
    const next = normalizeFont(font);
    document.documentElement.dataset.font = next;
    P.updateSearchLayout?.();
    return next;
  }

  function previewFontChoice(font) {
    if (!P.FONTS.includes(font)) return;
    P.previewFont = font;
    applyFont(font);
    P.setSavedMessage(P.t("fontPreview"), 0);
  }
}

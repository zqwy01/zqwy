/* menu/settings.js — модуль скрипта menu.js. */
export function install(P) {
  Object.assign(P, { setSavedMessage, readSettings, saveSettings, loadSettings });


  /* ---------- settings (site-wide) ---------- */

  function setSavedMessage(message, timeout = 2000) {
    if (!P.els.saved) return;
    if (P.savedTimer) { window.clearTimeout(P.savedTimer); P.savedTimer = 0; }
    P.els.saved.textContent = message;
    if (timeout > 0) {
      P.savedTimer = window.setTimeout(() => {
        if (P.els.saved) P.els.saved.textContent = "";
        P.savedTimer = 0;
      }, timeout);
    }
  }

  function readSettings() {
    try {
      const raw = localStorage.getItem(P.SETTINGS_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  }

  function saveSettings(extra = {}, silent = false) {
    const base = P.readSettings() || {};
    const form = P.els.settingsForm;
    const graphEngines = form
      ? {}
      : (base.graphEngines && typeof base.graphEngines === "object" ? { ...base.graphEngines } : {});
    // The settings form only exists on the home page. Pages without it must
    // preserve the previously saved engine list instead of clearing it.
    form?.querySelectorAll("input[data-graph-engine]").forEach((input) => {
      graphEngines[input.dataset.graphEngine || input.value] = input.checked;
    });
    const paletteValue = form?.querySelector('input[name="palette"]:checked')?.value || base.palette || "default";
    const paletteHue = P.normalizePaletteHue
      ? P.normalizePaletteHue(form?.querySelector('input[name="paletteHue"]')?.value ?? base.paletteHue ?? 210)
      : Number(form?.querySelector('input[name="paletteHue"]')?.value ?? base.paletteHue ?? 210);
    const customColor = P.normalizeColor
      ? P.normalizeColor(
          form?.querySelector('input[name="colorHex"]')?.value ??
          P.previewCustomColorValue ?? base.customColor ?? P.DEFAULT_CUSTOM_COLOR,
          P.DEFAULT_CUSTOM_COLOR
        )
      : (base.customColor || P.DEFAULT_CUSTOM_COLOR);
    const settings = {
      ...base,
      theme: form?.querySelector('input[name="theme"]:checked')?.value || base.theme || "dark",
      palette: P.PALETTES.includes(paletteValue) ? paletteValue : "default",
      paletteHue,
      customColor,
      // Bootstrap runs before the modules, so keep ready-to-apply variables in
      // storage for both themes: no flash of the default palette on reload.
      customColorVars: P.customColorVars
        ? { light: P.customColorVars(customColor, "light"), dark: P.customColorVars(customColor, "dark") }
        : base.customColorVars,
      rememberQuery: form
        ? !!form.querySelector('input[name="rememberQuery"]')?.checked
        : !!base.rememberQuery,
      language: form?.querySelector('input[name="language"]:checked')?.value || base.language || "ru",
      graphEngines,
      ...extra,
    };
    try { localStorage.setItem(P.SETTINGS_KEY, JSON.stringify(settings)); } catch {}
    P.previewPaletteHueValue = settings.paletteHue;
    P.previewCustomColorValue = settings.customColor;
    P.applyTheme(settings.theme, false, settings.palette, settings.paletteHue);
    P.applyLanguage(settings.language);
    P.loadBuildInfo();
    if (!silent) P.setSavedMessage(P.t("saved"));
  }

  function loadSettings() {
    const settings = P.readSettings() || { theme: "dark", palette: "default", paletteHue: 210, rememberQuery: false, language: "ru" };
    const effectiveTheme = P.previewTheme || settings.theme || "dark";
    const effectivePalette = P.previewPalette || settings.palette || "default";
    const effectiveLanguage = P.previewLanguage || settings.language || "ru";
    const effectiveHue = P.normalizePaletteHue ? P.normalizePaletteHue(P.previewPaletteHueValue ?? settings.paletteHue ?? 210) : (P.previewPaletteHueValue ?? settings.paletteHue ?? 210);
    const effectiveColor = P.normalizeColor
      ? P.normalizeColor(P.previewCustomColorValue ?? settings.customColor ?? P.DEFAULT_CUSTOM_COLOR, P.DEFAULT_CUSTOM_COLOR)
      : (P.previewCustomColorValue ?? settings.customColor ?? P.DEFAULT_CUSTOM_COLOR);
    P.previewPaletteHueValue = effectiveHue;
    P.previewCustomColorValue = effectiveColor;
    P.applyTheme(effectiveTheme, false, effectivePalette, effectiveHue);
    P.drawColorPicker?.(effectiveColor);
    P.applyLanguage(effectiveLanguage);
    if (P.els.settingsForm) {
      const radio = P.els.settingsForm.querySelector(`input[name="theme"][value="${effectiveTheme}"]`);
      if (radio) radio.checked = true;
      const paletteRadio = P.els.settingsForm.querySelector(`input[name="palette"][value="${effectivePalette}"]`);
      if (paletteRadio) paletteRadio.checked = true;
      const hueInput = P.els.settingsForm.querySelector('input[name="paletteHue"]');
      if (hueInput) hueInput.value = String(effectiveHue);
      P.els.settingsForm.querySelectorAll("[data-hue-palette-controls]").forEach((el) => {
        el.hidden = effectivePalette !== "hue";
      });
      P.els.settingsForm.querySelectorAll("[data-custom-palette-controls]").forEach((el) => {
        el.hidden = effectivePalette !== "custom";
      });
      const remember = P.els.settingsForm.querySelector('input[name="rememberQuery"]');
      if (remember) remember.checked = !!settings.rememberQuery;
      const langRadio = P.els.settingsForm.querySelector(`input[name="language"][value="${effectiveLanguage}"]`);
      if (langRadio) langRadio.checked = true;
      const graphEngines = settings.graphEngines || {};
      P.els.settingsForm.querySelectorAll("input[data-graph-engine]").forEach((input) => {
        const id = input.dataset.graphEngine || input.value;
        if (!input.disabled) input.checked = graphEngines[id] !== false;
      });
      if (P.els.input && settings.rememberQuery && settings.lastQuery) P.els.input.value = settings.lastQuery;
    }
  }
}

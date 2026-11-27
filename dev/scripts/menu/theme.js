/* menu/theme.js — модуль скрипта menu.js. */
export function install(P) {
  Object.assign(P, {
    PALETTES: Array.isArray(P.PALETTES) ? P.PALETTES : ["default", "sepia", "nord", "forest", "ocean", "rose", "hue", "custom"],
    applyTheme,
    previewThemeChoice,
    previewPaletteChoice,
    previewPaletteHue,
    previewLanguageChoice,
    syncThemeColorMeta,
    normalizePaletteHue,
    drawPaletteHueWheel,
    bindPaletteHueWheel,
  });

  function normalizeTheme(theme) {
    return ["dark", "light", "system"].includes(theme) ? theme : "dark";
  }

  function normalizePalette(palette) {
    return P.PALETTES.includes(palette) ? palette : "default";
  }

  function normalizePaletteHue(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return 210;
    return ((n % 360) + 360) % 360;
  }

  function resolveTheme(theme) {
    const normalized = normalizeTheme(theme);
    if (normalized !== "system") return normalized;
    return P.systemQuery && P.systemQuery.matches ? "light" : "dark";
  }

  function hsl(h, s, l) {
    return `hsl(${Math.round(h)} ${Math.round(s)}% ${Math.round(l)}%)`;
  }

  function hueVars(hue, themeResolved) {
    const h = normalizePaletteHue(hue);
    const light = themeResolved === "light";
    const bg = light ? hsl(h, 28, 96) : hsl(h, 22, 8);
    const bgElevated = light ? hsl(h, 24, 92) : hsl(h, 18, 12);
    const bgElevated2 = light ? hsl(h, 22, 88) : hsl(h, 16, 16);
    const text = light ? hsl(h, 24, 12) : hsl(h, 20, 94);
    const muted = light ? hsl(h, 14, 38) : hsl(h, 12, 72);
    const border = light ? hsl(h, 18, 78) : hsl(h, 14, 28);
    const accent = light ? hsl(h, 45, 32) : hsl(h, 35, 72);
    const focus = light ? `hsla(${h}, 30%, 20%, 0.28)` : `hsla(${h}, 25%, 92%, 0.28)`;
    return {
      "--bg": bg,
      "--bg-elevated": bgElevated,
      "--bg-elevated-2": bgElevated2,
      "--text": text,
      "--muted": muted,
      "--accent": accent,
      "--border": border,
      "--menu-text-color": text,
      "--menu-background": bg,
      "--menu-button-background": bgElevated,
      "--menu-button-background-hover": bgElevated2,
      "--menu-logo-glow": light ? `hsla(${h}, 30%, 20%, 0.28)` : `hsla(${h}, 30%, 92%, 0.35)`,
      "--menu-search-bg": light ? hsl(h, 30, 98) : bgElevated,
      "--menu-search-text": text,
      "--menu-search-border": border,
      "--menu-search-placeholder": muted,
      "--focus-border": focus,
      "color-scheme": light ? "light" : "dark",
    };
  }

  function applyHueVars(root, hue, themeResolved) {
    const vars = hueVars(hue, themeResolved);
    for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  }

  function clearGeneratedVars(root) {
    Object.keys(hueVars(210, "dark")).forEach((k) => root.style.removeProperty(k));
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

  function getPaletteHue(themeResolved) {
    const settings = P.readSettings?.() || {};
    return normalizePaletteHue(P.previewPaletteHueValue ?? settings.paletteHue ?? 210);
  }

  function applyTheme(theme, animate = false, paletteOverride, hueOverride, smooth = false) {
    const resolved = resolveTheme(theme);
    const root = document.documentElement;
    const palette = normalizePalette(
      paletteOverride ?? P.previewPalette ?? P.readSettings?.()?.palette ?? root.dataset.palette ?? "default"
    );
    const previous = root.dataset.palette;
    const generated = palette === "hue" || palette === "custom";
    const hue = palette === "hue" ? normalizePaletteHue(hueOverride ?? getPaletteHue(resolved)) : null;
    const color = palette === "custom" ? getPaletteColor() : null;
    if (smooth || (generated && previous !== palette) || (!generated && (previous === "hue" || previous === "custom"))) {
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
    if (palette === "hue" && hue !== null) applyHueVars(root, hue, resolved);
    else if (palette === "custom" && color && P.customColorVars) {
      const vars = P.customColorVars(color, resolved);
      for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
    } else clearGeneratedVars(root);
    syncThemeColorMeta();
    P.drawPaletteHueWheel?.(hue ?? getPaletteHue(resolved));
    window.dispatchEvent(new CustomEvent("zqwy:themechange", { detail: { theme: resolved, palette, hue, color } }));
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
    const generated = palette === "hue" || palette === "custom";
    P.applyTheme(theme, !generated, palette, undefined, generated);
    P.setSavedMessage(P.t("themePreview"), 0);
  }

  function previewPaletteHue(value, animate = false) {
    const theme = P.previewTheme || P.readSettings?.()?.theme || document.documentElement.dataset.theme || "dark";
    const resolved = resolveTheme(theme);
    const hue = normalizePaletteHue(value);
    P.previewPaletteHueValue = hue;
    P.previewPalette = "hue";
    P.applyTheme(theme, animate, "hue", hue, true);
    P.setSavedMessage(P.t("themePreview"), 0);
  }

  function previewLanguageChoice(next) {
    if (!P.LANGUAGES.includes(next)) return;
    P.previewLanguage = next;
    P.applyLanguage(next, true);
    P.setSavedMessage(P.t("languagePreview"), 0);
  }

  function drawPaletteHueWheel(hueValue) {
    const canvas = document.getElementById("paletteHueWheel");
    if (!(canvas instanceof HTMLCanvasElement)) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width, h = canvas.height;
    const cx = w / 2, cy = h / 2, r = Math.min(w, h) / 2 - 2;
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < 360; i++) {
      const a0 = ((i - 90) * Math.PI) / 180;
      const a1 = ((i - 88.5) * Math.PI) / 180;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, a0, a1);
      ctx.closePath();
      ctx.fillStyle = `hsl(${i} 85% 55%)`;
      ctx.fill();
    }
    // inner hole for a cleaner control
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    // selected marker
    const hue = normalizePaletteHue(hueValue ?? P.previewPaletteHueValue ?? 210);
    const ang = ((hue - 90) * Math.PI) / 180;
    const mr = r * 0.74;
    const mx = cx + Math.cos(ang) * mr;
    const my = cy + Math.sin(ang) * mr;
    ctx.beginPath();
    ctx.arc(mx, my, 8, 0, Math.PI * 2);
    ctx.fillStyle = `hsl(${hue} 85% 55%)`;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue("--text").trim() || "#fff";
    ctx.stroke();
  }

  function bindPaletteHueWheel() {
    const canvas = document.getElementById("paletteHueWheel");
    if (!(canvas instanceof HTMLCanvasElement) || canvas.dataset.bound === "1") return;
    canvas.dataset.bound = "1";
    const pick = (ev) => {
      const rect = canvas.getBoundingClientRect();
      const x = ev.clientX - rect.left - rect.width / 2;
      const y = ev.clientY - rect.top - rect.height / 2;
      const hue = (Math.atan2(y, x) * 180 / Math.PI + 90 + 360) % 360;
      const range = document.getElementById("paletteHueRange");
      if (range) range.value = String(Math.round(hue));
      P.previewPaletteHue?.(hue, false);
      const hueRadio = P.els.settingsForm?.querySelector('input[name="palette"][value="hue"]');
      if (hueRadio) hueRadio.checked = true;
      P.els.settingsForm?.querySelectorAll("[data-hue-palette-controls]").forEach((el) => { el.hidden = false; });
    };
    let dragging = false;
    canvas.addEventListener("pointerdown", (ev) => { dragging = true; canvas.setPointerCapture?.(ev.pointerId); pick(ev); });
    canvas.addEventListener("pointermove", (ev) => { if (dragging) pick(ev); });
    const stop = () => { dragging = false; };
    canvas.addEventListener("pointerup", stop);
    canvas.addEventListener("pointercancel", stop);
  }
}

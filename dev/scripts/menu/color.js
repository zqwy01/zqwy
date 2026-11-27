/* menu/color.js — custom palette colour picker.
 *
 * The picker is intentionally self-contained: it works with the existing
 * palette variables and stores one base colour in the site settings. A real
 * EyeDropper (where the browser exposes it) can also fill the field.
 */
export function install(P) {
  Object.assign(P, {
    DEFAULT_CUSTOM_COLOR: "#7C6CFF",
    normalizeColor,
    customColorVars,
    drawColorPicker,
    bindColorPicker,
    previewCustomColor,
  });

  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

  function normalizeColor(value, fallback = null) {
    if (typeof value !== "string") return fallback;
    let v = value.trim().toLowerCase();
    let rgb = null;
    let m = v.match(/^#?([0-9a-f]{3})$/i);
    if (m) {
      rgb = m[1].split("").map((c) => parseInt(c + c, 16));
    } else {
      m = v.match(/^#?([0-9a-f]{6})$/i);
      if (m) rgb = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
      else {
        m = v.match(/^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/i);
        if (m) rgb = [m[1], m[2], m[3]].map((n) => clamp(Number(n), 0, 255));
      }
    }
    if (!rgb) return fallback;
    return "#" + rgb.map((n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0")).join("").toUpperCase();
  }

  function rgbToHsl([r, g, b]) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;
    let h = 0, s = 0;
    if (d) {
      s = d / (1 - Math.abs(2 * l - 1));
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    return { h, s: s * 100, l: l * 100 };
  }

  function rgbToHsv([r, g, b]) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const d = max - min;
    let h = 0;
    if (d) {
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    return { h, s: max ? (d / max) * 100 : 0, v: max * 100 };
  }

  function hsvToHex(h, s, v) {
    s = clamp(s, 0, 100) / 100;
    v = clamp(v, 0, 100) / 100;
    const c = v * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = v - c;
    const sector = Math.floor(((h % 360) + 360) % 360 / 60) % 6;
    const rgb = [
      [c, x, 0], [x, c, 0], [0, c, x],
      [0, x, c], [x, 0, c], [c, 0, x],
    ][sector].map((n) => Math.round((n + m) * 255));
    return "#" + rgb.map((n) => n.toString(16).padStart(2, "0")).join("").toUpperCase();
  }

  function hsl(h, s, l) {
    return `hsl(${Math.round(h)} ${Math.round(clamp(s, 0, 100))}% ${Math.round(clamp(l, 0, 100))}%)`;
  }

  /* Build the whole theme from one picked colour: the tint stays subtle on
     surfaces, while the accent is nudged towards a legible lightness. */
  function customColorVars(value, themeResolved) {
    const hex = normalizeColor(value, P.DEFAULT_CUSTOM_COLOR);
    const rgb = hex.slice(1).match(/../g).map((part) => parseInt(part, 16));
    const { h, s, l } = rgbToHsl(rgb);
    const light = themeResolved === "light";
    const tint = clamp(s, 6, 70);
    const surfaceSat = clamp(tint * (light ? 0.36 : 0.32), 4, 26);
    const bg = light ? hsl(h, surfaceSat, 96) : hsl(h, surfaceSat, 8);
    const bgElevated = light ? hsl(h, surfaceSat, 92) : hsl(h, surfaceSat, 12);
    const bgElevated2 = light ? hsl(h, surfaceSat, 88) : hsl(h, surfaceSat, 16);
    const text = light ? hsl(h, surfaceSat, 12) : hsl(h, surfaceSat, 94);
    const muted = light ? hsl(h, surfaceSat, 38) : hsl(h, surfaceSat, 72);
    const border = light ? hsl(h, surfaceSat, 78) : hsl(h, surfaceSat, 28);
    const accentSat = clamp(s, 18, 92);
    const accent = hsl(h, accentSat, light ? clamp(l, 20, 42) : clamp(l, 58, 82));
    const focus = `hsla(${Math.round(h)}, ${Math.round(accentSat)}%, ${light ? 20 : 92}%, 0.28)`;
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
      "--menu-logo-glow": `hsla(${Math.round(h)}, ${Math.round(accentSat)}%, ${light ? 20 : 92}%, ${light ? 0.28 : 0.36})`,
      "--menu-search-bg": light ? hsl(h, surfaceSat, 98) : bgElevated,
      "--menu-search-text": text,
      "--menu-search-border": border,
      "--menu-search-placeholder": muted,
      "--focus-border": focus,
      "color-scheme": light ? "light" : "dark",
    };
  }

  function currentColor() {
    const settings = P.readSettings?.() || {};
    return normalizeColor(P.previewCustomColorValue ?? settings.customColor ?? P.DEFAULT_CUSTOM_COLOR, P.DEFAULT_CUSTOM_COLOR);
  }

  function drawColorPicker(value = currentColor()) {
    const hex = normalizeColor(value, currentColor());
    const rgb = hex.slice(1).match(/../g).map((part) => parseInt(part, 16));
    const hsv = rgbToHsv(rgb);
    const picker = document.querySelector("[data-color-picker]");
    if (!picker) return;
    const stage = picker.querySelector("[data-color-stage]");
    const cursor = picker.querySelector("[data-color-cursor]");
    const hue = picker.querySelector('input[name="colorHue"]');
    const hexInput = picker.querySelector('input[name="colorHex"]');
    const swatch = picker.querySelector("[data-color-swatch]");
    const hint = picker.querySelector("[data-eyedropper-hint]");
    const eyedropper = picker.querySelector("[data-eyedropper]");

    if (stage) stage.style.setProperty("--picker-hue", String(Math.round(hsv.h)));
    if (cursor) {
      cursor.style.left = `${clamp(hsv.s, 0, 100)}%`;
      cursor.style.top = `${100 - clamp(hsv.v, 0, 100)}%`;
    }
    if (hue) hue.value = String(Math.round(hsv.h));
    if (hexInput && document.activeElement !== hexInput) hexInput.value = hex;
    if (swatch) swatch.style.background = hex;
    if (eyedropper) eyedropper.disabled = !window.EyeDropper;
    if (hint) hint.hidden = !!window.EyeDropper;
  }

  function previewCustomColor(value) {
    const hex = normalizeColor(value, currentColor());
    const settings = P.readSettings?.() || {};
    const theme = P.previewTheme || settings.theme || document.documentElement.dataset.theme || "dark";
    P.previewCustomColorValue = hex;
    P.previewPalette = "custom";
    const radio = P.els.settingsForm?.querySelector('input[name="palette"][value="custom"]');
    if (radio) radio.checked = true;
    P.els.settingsForm?.querySelectorAll("[data-custom-palette-controls]").forEach((el) => { el.hidden = false; });
    P.applyTheme(theme, false, "custom", undefined, true);
    P.drawColorPicker?.(hex);
    P.setSavedMessage?.(P.t("themePreview"), 0);
  }

  function bindColorPicker() {
    const picker = document.querySelector("[data-color-picker]");
    if (!picker || picker.dataset.bound === "1") return;
    picker.dataset.bound = "1";

    const stage = picker.querySelector("[data-color-stage]");
    const hue = picker.querySelector('input[name="colorHue"]');
    const hexInput = picker.querySelector('input[name="colorHex"]');
    const eyedropper = picker.querySelector("[data-eyedropper]");

    const valueFromStage = (ev) => {
      const rect = stage.getBoundingClientRect();
      const s = clamp(((ev.clientX - rect.left) / rect.width) * 100, 0, 100);
      const v = clamp((1 - (ev.clientY - rect.top) / rect.height) * 100, 0, 100);
      const h = Number(hue?.value || 0);
      previewCustomColor(hsvToHex(h, s, v));
    };

    if (stage) {
      let dragging = false;
      stage.addEventListener("pointerdown", (ev) => {
        if (ev.button !== 0 && ev.pointerType === "mouse") return;
        dragging = true;
        stage.setPointerCapture?.(ev.pointerId);
        valueFromStage(ev);
      });
      stage.addEventListener("pointermove", (ev) => { if (dragging) valueFromStage(ev); });
      const stop = () => { dragging = false; };
      stage.addEventListener("pointerup", stop);
      stage.addEventListener("pointercancel", stop);
      stage.addEventListener("keydown", (ev) => {
        const hex = normalizeColor(hexInput?.value || currentColor(), currentColor());
        const hsv = rgbToHsv(hex.slice(1).match(/../g).map((part) => parseInt(part, 16)));
        const step = ev.shiftKey ? 10 : 2;
        let { s, v } = hsv;
        if (ev.key === "ArrowLeft") s -= step;
        else if (ev.key === "ArrowRight") s += step;
        else if (ev.key === "ArrowUp") v += step;
        else if (ev.key === "ArrowDown") v -= step;
        else return;
        ev.preventDefault();
        previewCustomColor(hsvToHex(hsv.h, s, v));
      });
    }

    hue?.addEventListener("input", () => {
      const hex = currentColor();
      const hsv = rgbToHsv(hex.slice(1).match(/../g).map((part) => parseInt(part, 16)));
      previewCustomColor(hsvToHex(Number(hue.value), hsv.s, hsv.v));
    });

    hexInput?.addEventListener("input", () => {
      const hex = normalizeColor(hexInput.value);
      if (hex) previewCustomColor(hex);
    });
    hexInput?.addEventListener("change", () => { drawColorPicker(currentColor()); });

    eyedropper?.addEventListener("click", async () => {
      if (!window.EyeDropper) {
        P.setSavedMessage?.(P.t("eyedropperUnsupported"), 0);
        return;
      }
      try {
        const result = await new window.EyeDropper().open();
        if (result?.sRGBHex) previewCustomColor(result.sRGBHex);
      } catch (error) {
        // The user closing the system picker is not an error worth reporting.
        if (error?.name !== "AbortError") P.setSavedMessage?.(P.t("eyedropperFailed"), 0);
      }
    });

    drawColorPicker(currentColor());
  }
}

/* menu/settings.js — модуль скрипта menu.js. */
import { applyAnimationsDisabled } from "../motion.js";

export function install(P) {
  Object.assign(P, {
    setSavedMessage,
    readSettings,
    saveSettings,
    loadSettings,
    previewAnimationsChoice,
    syncPwaInstallUI,
    handlePwaInstall,
    syncPwaOfflineUI,
    handlePwaOfflineDownload,
    handlePwaOfflineCancel,
    handlePwaOfflineClear,
  });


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

  function syncPwaInstallUI() {
    const btn = P.els?.pwaInstallBtn;
    const status = P.els?.pwaInstallStatus;
    if (!btn) return;
    const api = window.zqwyPWA;
    const state = api?.getState?.() || { canInstall: false, installed: false };
    const installed = !!state.installed || !!api?.isInstalled?.();
    const canInstall = !!state.canInstall && !installed;

    btn.hidden = false;
    btn.disabled = installed || !canInstall;
    btn.dataset.pwaInstalled = installed ? "true" : "false";
    btn.dataset.pwaCanInstall = canInstall ? "true" : "false";

    if (status) {
      if (installed) status.textContent = P.t("pwaInstalled");
      else if (canInstall) status.textContent = P.t("pwaInstallReady");
      else status.textContent = P.t("pwaInstallUnavailable");
    }
  }

  async function handlePwaInstall() {
    const btn = P.els?.pwaInstallBtn;
    const status = P.els?.pwaInstallStatus;
    const api = window.zqwyPWA;
    if (!btn || !api) {
      if (status) status.textContent = P.t("pwaInstallUnavailable");
      return;
    }
    if (api.isInstalled?.()) {
      P.syncPwaInstallUI();
      return;
    }
    if (!api.canInstall?.()) {
      P.syncPwaInstallUI();
      return;
    }
    btn.disabled = true;
    if (status) status.textContent = P.t("pwaInstalling");
    try {
      const result = await api.promptInstall();
      if (result?.outcome === "accepted") {
        if (status) status.textContent = P.t("pwaInstalled");
      } else if (result?.outcome === "dismissed") {
        if (status) status.textContent = P.t("pwaInstallDismissed");
      } else {
        P.syncPwaInstallUI();
      }
    } catch {
      if (status) status.textContent = P.t("pwaInstallUnavailable");
    } finally {
      P.syncPwaInstallUI();
    }
  }

  function formatBytes(bytes) {
    const value = Number(bytes) || 0;
    if (value < 1024) return value + " B";
    const units = ["KB", "MB", "GB"];
    let size = value / 1024;
    let unit = 0;
    while (size >= 1024 && unit < units.length - 1) {
      size /= 1024;
      unit += 1;
    }
    return size.toFixed(size >= 100 ? 0 : 1) + " " + units[unit];
  }

  function syncPwaOfflineUI(detail) {
    const status = P.els?.pwaOfflineStatus;
    if (!status) return;
    const downloadBtn = P.els?.pwaOfflineDownloadBtn;
    const cancelBtn = P.els?.pwaOfflineCancelBtn;
    const clearBtn = P.els?.pwaOfflineClearBtn;
    const progress = P.els?.pwaOfflineProgress;
    const bar = P.els?.pwaOfflineBar;
    const api = window.zqwyPWA?.offline;
    const state = detail || api?.getStatus?.() || { status: "idle", totalFiles: 0, doneFiles: 0, totalBytes: 0 };
    const running = state.status === "downloading";
    const totalFiles = Number(state.totalFiles) || 0;
    const doneFiles = Number(state.doneFiles) || 0;
    const totalBytes = Number(state.totalBytes) || 0;
    const failedFiles = Number(state.failedFiles) || 0;
    const percent = totalFiles ? Math.min(100, Math.round((doneFiles / totalFiles) * 100)) : 0;
    const supported = "serviceWorker" in navigator;

    if (downloadBtn) {
      downloadBtn.hidden = running;
      downloadBtn.disabled = !supported;
    }
    if (cancelBtn) cancelBtn.hidden = !running;
    if (clearBtn) clearBtn.hidden = !(state.status === "done" || state.status === "error" || state.status === "cancelled");
    if (progress) progress.hidden = !running;
    if (bar) bar.value = percent;

    if (!supported) status.textContent = P.t("pwaOfflineNoSw");
    else if (running) status.textContent = P.t("pwaOfflineDownloading", { files: doneFiles, total: totalFiles, percent });
    else if (state.status === "done") status.textContent = P.t("pwaOfflineReady", { files: totalFiles, size: formatBytes(totalBytes) });
    else if (state.status === "cancelled") status.textContent = P.t("pwaOfflineCancelled");
    else if (state.status === "error") {
      status.textContent = failedFiles > 0
        ? P.t("pwaOfflineFailed", { failed: failedFiles, total: totalFiles })
        : (state.error || P.t("pwaOfflineFailed", { failed: 1, total: totalFiles }));
    } else status.textContent = P.t("pwaOfflineIdle");
  }

  async function handlePwaOfflineDownload() {
    const api = window.zqwyPWA?.offline;
    if (!api) {
      P.syncPwaOfflineUI({ status: "error" });
      return;
    }
    P.syncPwaOfflineUI({ ...api.getStatus(), status: "downloading" });
    try {
      await api.download();
    } catch {
      P.syncPwaOfflineUI({ ...api.getStatus(), status: "error" });
    }
  }

  async function handlePwaOfflineCancel() {
    await window.zqwyPWA?.offline?.cancel?.();
  }

  async function handlePwaOfflineClear() {
    const api = window.zqwyPWA?.offline;
    if (!api) return;
    await api.clear();
    P.syncPwaOfflineUI();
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
      customColor,
      // Bootstrap runs before the modules, so keep ready-to-apply variables in
      // storage for both themes: no flash of the default palette on reload.
      customColorVars: P.customColorVars
        ? { light: P.customColorVars(customColor, "light"), dark: P.customColorVars(customColor, "dark") }
        : base.customColorVars,
      rememberQuery: form
        ? !!form.querySelector('input[name="rememberQuery"]')?.checked
        : !!base.rememberQuery,
      disableAnimations: form
        ? !!form.querySelector('input[name="disableAnimations"]')?.checked
        : !!base.disableAnimations,
      language: form?.querySelector('input[name="language"]:checked')?.value || base.language || "en",
      graphEngines,
      ...extra,
    };
    try { localStorage.setItem(P.SETTINGS_KEY, JSON.stringify(settings)); } catch {}
    P.previewCustomColorValue = settings.customColor;
    applyAnimationsDisabled(settings.disableAnimations);
    P.previewAnimations = null;
    P.applyTheme(settings.theme, false, settings.palette);
    P.applyLanguage(settings.language);
    P.loadBuildInfo();
    if (!silent) P.setSavedMessage(P.t("saved"));
  }

  function previewAnimationsChoice(disabled) {
    P.previewAnimations = !!disabled;
    applyAnimationsDisabled(disabled);
    P.setSavedMessage(disabled ? P.t("animationsPreview") : "", 0);
  }

  function loadSettings() {
    const settings = P.readSettings() || {
      theme: "dark", palette: "default", rememberQuery: false, disableAnimations: false, language: "en",
    };
    const effectiveTheme = P.previewTheme || settings.theme || "dark";
    const effectivePalette = P.previewPalette || settings.palette || "default";
    const effectiveLanguage = P.previewLanguage || settings.language || "en";
    const effectiveColor = P.normalizeColor
      ? P.normalizeColor(P.previewCustomColorValue ?? settings.customColor ?? P.DEFAULT_CUSTOM_COLOR, P.DEFAULT_CUSTOM_COLOR)
      : (P.previewCustomColorValue ?? settings.customColor ?? P.DEFAULT_CUSTOM_COLOR);
    P.previewCustomColorValue = effectiveColor;
    const effectiveAnimations = P.previewAnimations ?? !!settings.disableAnimations;
    applyAnimationsDisabled(effectiveAnimations);
    P.applyTheme(effectiveTheme, false, effectivePalette);
    P.drawColorPicker?.(effectiveColor);
    P.applyLanguage(effectiveLanguage);
    if (P.els.settingsForm) {
      const radio = P.els.settingsForm.querySelector(`input[name="theme"][value="${effectiveTheme}"]`);
      if (radio) radio.checked = true;
      const paletteRadio = P.els.settingsForm.querySelector(`input[name="palette"][value="${effectivePalette}"]`);
      if (paletteRadio) paletteRadio.checked = true;
      P.els.settingsForm.querySelectorAll("[data-custom-palette-controls]").forEach((el) => {
        el.hidden = effectivePalette !== "custom";
      });
      const remember = P.els.settingsForm.querySelector('input[name="rememberQuery"]');
      if (remember) remember.checked = !!settings.rememberQuery;
      const disableAnimations = P.els.settingsForm.querySelector('input[name="disableAnimations"]');
      if (disableAnimations) disableAnimations.checked = effectiveAnimations;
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

/* menu/settings.js — модуль скрипта menu.js. */
import { applyMotionLevel, normalizeMotionLevel } from "../motion.js";

export function install(P) {
  Object.assign(P, {
    setSavedMessage,
    readSettings,
    saveSettings,
    loadSettings,
    previewMotionChoice,
    previewAnimationsChoice,
    syncPwaInstallUI,
    handlePwaInstall,
    syncPwaOfflineUI,
    handlePwaOfflineChooseFolder,
    handlePwaOfflineGrantAccess,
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

  const OFFLINE_GROUPS = {
    music: "pwaOfflineGroupMusic",
    covers: "pwaOfflineGroupCovers",
    projects: "pwaOfflineGroupProjects",
    notes: "pwaOfflineGroupNotes",
    assets: "pwaOfflineGroupAssets",
    games: "pwaOfflineGroupGames",
    wiki: "pwaOfflineGroupWiki",
    modules: "pwaOfflineGroupModules",
    data: "pwaOfflineGroupData",
    app: "pwaOfflineGroupApp",
  };
  const OFFLINE_ACTIONS = {
    saved: "pwaOfflineActionSaved",
    skipped: "pwaOfflineActionSkipped",
    edited: "pwaOfflineActionEdited",
    failed: "pwaOfflineActionFailed",
  };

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

  function formatEta(ms) {
    const sec = Math.max(0, Math.round((Number(ms) || 0) / 1000));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
  }

  function setActionLabel(btn, key) {
    if (!btn) return;
    btn.dataset.i18n = key;
    btn.textContent = P.t(key);
  }

  function syncPwaOfflineUI(detail) {
    const status = P.els?.pwaOfflineStatus;
    if (!status) return;
    const folderBtn = P.els?.pwaOfflineFolderBtn;
    const permissionBtn = P.els?.pwaOfflinePermissionBtn;
    const downloadBtn = P.els?.pwaOfflineDownloadBtn;
    const cancelBtn = P.els?.pwaOfflineCancelBtn;
    const clearBtn = P.els?.pwaOfflineClearBtn;
    const progress = P.els?.pwaOfflineProgress;
    const phase = P.els?.pwaOfflinePhase;
    const percentEl = P.els?.pwaOfflinePercent;
    const bar = P.els?.pwaOfflineBar;
    const current = P.els?.pwaOfflineCurrent;
    const details = P.els?.pwaOfflineDetail;
    const filesList = P.els?.pwaOfflineFiles;
    const api = window.zqwyPWA?.offline;
    const state = detail || api?.getStatus?.() || {
      status: "idle", mode: "cache", totalFiles: 0, doneFiles: 0, totalBytes: 0, doneBytes: 0,
    };
    const running = state.status === "downloading";
    const totalFiles = Number(state.totalFiles) || 0;
    const doneFiles = Number(state.doneFiles) || 0;
    const totalBytes = Number(state.totalBytes) || 0;
    const doneBytes = Number(state.doneBytes) || 0;
    const failedFiles = Number(state.failedFiles) || 0;
    const keptEdited = Number(state.keptEditedFiles) || 0;
    const percent = totalBytes
      ? Math.min(100, Math.round((doneBytes / totalBytes) * 100))
      : (totalFiles ? Math.min(100, Math.round((doneFiles / totalFiles) * 100)) : 0);
    const supported = "serviceWorker" in navigator;
    const folderSupported = !!api?.hasFolderSupport?.();
    const folderName = state.folderName || (state.mode === "folder" ? api?.getFolderName?.() : "") || "";
    const permissionRequired = state.error === "PERMISSION_REQUIRED";

    if (folderBtn) {
      folderBtn.hidden = !folderSupported;
      folderBtn.disabled = running;
      setActionLabel(folderBtn, folderName ? "pwaOfflineChangeFolder" : "pwaOfflineChooseFolder");
    }
    if (permissionBtn) {
      permissionBtn.hidden = !folderName || !permissionRequired || running;
      permissionBtn.disabled = folderBtn?.disabled;
      setActionLabel(permissionBtn, "pwaOfflineGrantAccess");
    }
    if (downloadBtn) {
      downloadBtn.hidden = running;
      downloadBtn.disabled = !supported;
      setActionLabel(downloadBtn, folderName ? "pwaOfflineSync" : "pwaOfflineDownload");
    }
    if (cancelBtn) cancelBtn.hidden = !running;
    if (clearBtn) {
      clearBtn.hidden = !(state.status === "done" || state.status === "error"
        || state.status === "cancelled" || (folderName && state.status === "idle"));
      clearBtn.disabled = running;
      setActionLabel(clearBtn, folderName ? "pwaOfflineClearFolder" : "pwaOfflineClear");
    }
    if (progress) progress.hidden = !running;
    if (bar) bar.value = percent;
    if (percentEl) percentEl.textContent = percent + "%";

    const groupLabel = state.currentGroup
      ? P.t(OFFLINE_GROUPS[state.currentGroup] || "pwaOfflineGroupApp")
      : "";
    if (phase) phase.textContent = groupLabel || P.t("pwaOfflineDownloading", { files: doneFiles, total: totalFiles, percent });
    if (current) {
      if (state.phase === "finalizing" || (!state.currentFile && doneFiles >= totalFiles && totalFiles > 0)) {
        current.textContent = P.t("pwaOfflineFinalizing");
        current.title = "";
      } else if (state.currentFile) {
        current.textContent = P.t("pwaOfflineCurrent", { group: groupLabel, file: state.currentFile });
        current.title = state.currentFile;
      } else {
        current.textContent = "";
        current.title = "";
      }
    }
    if (details) {
      details.textContent = P.t("pwaOfflineProgressDetail", {
        files: doneFiles,
        total: totalFiles,
        done: formatBytes(doneBytes),
        size: formatBytes(totalBytes),
        speed: formatBytes(state.speed) + "/s",
        eta: formatEta(state.eta),
      });
    }
    if (filesList) {
      const recent = Array.isArray(state.recentFiles) ? state.recentFiles.slice(0, 6) : [];
      filesList.replaceChildren(...recent.map((item) => {
        const li = document.createElement("li");
        const action = P.t(OFFLINE_ACTIONS[item.action] || "pwaOfflineActionSaved");
        li.textContent = action + " · " + (item.path || item.name);
        li.title = item.path || "";
        return li;
      }));
    }

    if (!supported) status.textContent = P.t("pwaOfflineNoSw");
    else if (running) status.textContent = P.t("pwaOfflineDownloading", { files: doneFiles, total: totalFiles, percent });
    else if (permissionRequired) status.textContent = P.t("pwaOfflinePermissionRequired", { folder: folderName });
    else if (state.error === "FOLDER_UNSUPPORTED") status.textContent = P.t("pwaOfflineFolderUnsupported");
    else if (state.error === "NO_FOLDER") status.textContent = P.t("pwaOfflineNoFolder");
    else if (state.error === "MANIFEST_ERROR") status.textContent = P.t("pwaOfflineManifestError");
    else if (folderName && state.status === "done") {
      let text = P.t("pwaOfflineFolderReady", { folder: folderName, files: totalFiles, size: formatBytes(totalBytes) });
      if (keptEdited) text += " " + P.t("pwaOfflineKeptEdited", { files: keptEdited });
      status.textContent = text;
    } else if (folderName && state.status === "cancelled") status.textContent = P.t("pwaOfflineCancelled");
    else if (folderName) status.textContent = P.t("pwaOfflineFolderChosen", { folder: folderName });
    else if (state.status === "done") status.textContent = P.t("pwaOfflineReady", { files: totalFiles, size: formatBytes(totalBytes) });
    else if (state.status === "cancelled") status.textContent = P.t("pwaOfflineCancelled");
    else if (state.status === "error") {
      status.textContent = failedFiles > 0
        ? P.t("pwaOfflineFailed", { failed: failedFiles, total: totalFiles })
        : (P.I18N[P.language]?.[state.error] || state.error || P.t("pwaOfflineFailed", { failed: 1, total: totalFiles }));
    } else status.textContent = (folderSupported ? P.t("pwaOfflineIdleFolder") : P.t("pwaOfflineIdle"));
  }

  async function handlePwaOfflineChooseFolder() {
    const api = window.zqwyPWA?.offline;
    if (!api) return;
    try {
      const chosen = await api.chooseFolder();
      if (!chosen || chosen.status === "error") {
        P.syncPwaOfflineUI(api.getStatus());
        return;
      }
      if (chosen.permission === "granted") await api.syncFolder();
      else P.syncPwaOfflineUI(api.getStatus());
    } catch (error) {
      // Пользователь закрыл диалог выбора папки — это не ошибка.
      if (error?.name === "AbortError") return;
      P.syncPwaOfflineUI({ ...api.getStatus(), status: "error", error: "FOLDER_ERROR" });
    }
  }

  async function handlePwaOfflineGrantAccess() {
    const api = window.zqwyPWA?.offline;
    if (!api) return;
    const permission = await api.grantFolderAccess();
    if (permission === "granted") await api.syncFolder();
    else P.syncPwaOfflineUI(api.getStatus());
  }

  async function handlePwaOfflineDownload() {
    const api = window.zqwyPWA?.offline;
    if (!api) {
      P.syncPwaOfflineUI({ status: "error" });
      return;
    }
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
    if (!window.confirm(P.t("pwaOfflineClearConfirm"))) return;
    await api.clear({ deleteFiles: true });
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
    const fontValue = form?.querySelector('input[name="font"]:checked')?.value || base.font || "system";
    const customColor = P.normalizeColor
      ? P.normalizeColor(
          form?.querySelector('input[name="colorHex"]')?.value ??
          P.previewCustomColorValue ?? base.customColor ?? P.DEFAULT_CUSTOM_COLOR,
          P.DEFAULT_CUSTOM_COLOR
        )
      : (base.customColor || P.DEFAULT_CUSTOM_COLOR);
    const motionRaw = form?.querySelector('input[name="motionLevel"]:checked')?.value
      ?? form?.querySelector('select[name="motionLevel"]')?.value
      ?? base.motionLevel;
    const legacyDisabled = form
      ? !!form.querySelector('input[name="disableAnimations"]')?.checked
      : !!base.disableAnimations;
    const motionLevel = normalizeMotionLevel(motionRaw, legacyDisabled);
    const settings = {
      ...base,
      theme: form?.querySelector('input[name="theme"]:checked')?.value || base.theme || "dark",
      palette: P.PALETTES.includes(paletteValue) ? paletteValue : "default",
      font: P.FONTS.includes(fontValue) ? fontValue : "system",
      customColor,
      // Bootstrap runs before the modules, so keep ready-to-apply variables in
      // storage for both themes: no flash of the default palette on reload.
      customColorVars: P.customColorVars
        ? { light: P.customColorVars(customColor, "light"), dark: P.customColorVars(customColor, "dark") }
        : base.customColorVars,
      rememberQuery: form
        ? !!form.querySelector('input[name="rememberQuery"]')?.checked
        : !!base.rememberQuery,
      motionLevel,
      disableAnimations: motionLevel === "off",
      language: form?.querySelector('select[name="language"]')?.value || base.language || "en",
      graphEngines,
      ...extra,
    };
    try { localStorage.setItem(P.SETTINGS_KEY, JSON.stringify(settings)); } catch {}
    P.previewCustomColorValue = settings.customColor;
    applyMotionLevel(settings.motionLevel);
    P.previewMotionLevel = null;
    P.previewFont = null;
    P.applyFont(settings.font);
    P.applyTheme(settings.theme, false, settings.palette);
    P.applyLanguage(settings.language);
    P.loadBuildInfo();
    if (!silent) P.setSavedMessage(P.t("saved"));
  }

  function previewMotionChoice(level) {
    const next = normalizeMotionLevel(level, false);
    P.previewMotionLevel = next;
    applyMotionLevel(next);
    P.setSavedMessage(next === "full" ? "" : P.t("animationsPreview"), 0);
  }

  function previewAnimationsChoice(disabled) {
    previewMotionChoice(disabled ? "off" : "full");
  }

  function loadSettings() {
    const settings = P.readSettings() || {
      theme: "dark", palette: "default", font: "system", rememberQuery: false, motionLevel: "full", disableAnimations: false, language: "en",
    };
    const effectiveTheme = P.previewTheme || settings.theme || "dark";
    const effectivePalette = P.previewPalette || settings.palette || "default";
    const effectiveLanguage = P.previewLanguage || settings.language || "en";
    const effectiveColor = P.normalizeColor
      ? P.normalizeColor(P.previewCustomColorValue ?? settings.customColor ?? P.DEFAULT_CUSTOM_COLOR, P.DEFAULT_CUSTOM_COLOR)
      : (P.previewCustomColorValue ?? settings.customColor ?? P.DEFAULT_CUSTOM_COLOR);
    P.previewCustomColorValue = effectiveColor;
    const effectiveMotion = normalizeMotionLevel(P.previewMotionLevel ?? settings.motionLevel, settings.disableAnimations);
    const effectiveFont = P.FONTS.includes(P.previewFont ?? settings.font) ? (P.previewFont ?? settings.font) : "system";
    applyMotionLevel(effectiveMotion);
    P.applyFont(effectiveFont);
    P.applyTheme(effectiveTheme, false, effectivePalette);
    P.drawColorPicker?.(effectiveColor);
    P.applyLanguage(effectiveLanguage);
    if (P.els.settingsForm) {
      const radio = P.els.settingsForm.querySelector(`input[name="theme"][value="${effectiveTheme}"]`);
      if (radio) radio.checked = true;
      const paletteRadio = P.els.settingsForm.querySelector(`input[name="palette"][value="${effectivePalette}"]`);
      if (paletteRadio) paletteRadio.checked = true;
      const fontRadio = P.els.settingsForm.querySelector(`input[name="font"][value="${effectiveFont}"]`);
      if (fontRadio) fontRadio.checked = true;
      P.els.settingsForm.querySelectorAll("[data-custom-palette-controls]").forEach((el) => {
        el.hidden = effectivePalette !== "custom";
      });
      const remember = P.els.settingsForm.querySelector('input[name="rememberQuery"]');
      if (remember) remember.checked = !!settings.rememberQuery;
      const motionInput = P.els.settingsForm.querySelector(`input[name="motionLevel"][value="${effectiveMotion}"]`);
      if (motionInput) motionInput.checked = true;
      const motionSelect = P.els.settingsForm.querySelector('select[name="motionLevel"]');
      if (motionSelect) motionSelect.value = effectiveMotion;
      const disableAnimations = P.els.settingsForm.querySelector('input[name="disableAnimations"]');
      if (disableAnimations) disableAnimations.checked = effectiveMotion === "off";
      const langSelect = P.els.settingsForm.querySelector('select[name="language"]');
      if (langSelect) langSelect.value = effectiveLanguage;
      const graphEngines = settings.graphEngines || {};
      P.els.settingsForm.querySelectorAll("input[data-graph-engine]").forEach((input) => {
        const id = input.dataset.graphEngine || input.value;
        if (!input.disabled) input.checked = graphEngines[id] !== false;
      });
      if (P.els.input && settings.rememberQuery && settings.lastQuery) P.els.input.value = settings.lastQuery;
    }
  }
}

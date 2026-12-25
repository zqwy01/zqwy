/* Регистрация service worker, синхронизация head-ссылок при SPA-навигации
   и управление полной локальной библиотекой (кэш браузера или папка на диске).
   Подключается во все страницы dist/ генератором scripts/build_pwa.mjs. */

const appBase = new URL("../", import.meta.url);
const swUrl = new URL("sw.js", appBase).href;
const manifestUrl = new URL("manifest.webmanifest", appBase).href;
const appleIconUrl = new URL("src/icons/apple-touch-icon.png", appBase).href;
const OFFLINE_MANIFEST = new URL("data/offline-manifest.json", appBase).href;
const FOLDER_META_KEY = "zqwy.offline.folder.v1";
const LIBRARY_MARKER = ".zqwy-library.json";

// Head при SPA-переходах не меняется, поэтому относительные ссылки из
// исходной страницы могут указывать не туда. Приводим их к корню приложения.
function syncHeadLinks() {
  const manifest = document.querySelector('link[rel="manifest"]');
  if (manifest && manifest.href !== manifestUrl) manifest.href = manifestUrl;

  const appleIcon = document.querySelector('link[rel="apple-touch-icon"]');
  if (appleIcon && appleIcon.href !== appleIconUrl) appleIcon.href = appleIconUrl;
}

syncHeadLinks();
window.addEventListener("zqwy:pagechange", syncHeadLinks);

let deferredInstallPrompt = null;
const installListeners = new Set();

function isStandalone() {
  return window.matchMedia?.("(display-mode: standalone)")?.matches
    || window.matchMedia?.("(display-mode: window-controls-overlay)")?.matches
    || navigator.standalone === true;
}

function emitInstallState() {
  const detail = {
    canInstall: !!deferredInstallPrompt,
    installed: isStandalone(),
  };
  window.dispatchEvent(new CustomEvent("zqwy:pwa-install-change", { detail }));
  installListeners.forEach((fn) => {
    try { fn(detail); } catch {}
  });
}

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  emitInstallState();
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  emitInstallState();
});

window.zqwyPWA = {
  canInstall: () => !!deferredInstallPrompt && !isStandalone(),
  isInstalled: () => isStandalone(),
  async promptInstall() {
    if (!deferredInstallPrompt) return { outcome: "unavailable" };
    const prompt = deferredInstallPrompt;
    deferredInstallPrompt = null;
    emitInstallState();
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      emitInstallState();
      return choice || { outcome: "dismissed" };
    } catch {
      emitInstallState();
      return { outcome: "error" };
    }
  },
  onChange(fn) {
    if (typeof fn !== "function") return () => {};
    installListeners.add(fn);
    return () => installListeners.delete(fn);
  },
  getState() {
    return { canInstall: !!deferredInstallPrompt && !isStandalone(), installed: isStandalone() };
  },
  offline: {
    getStatus: () => ({ ...offlineStatus }),
    hasFolderSupport: () => typeof window.showDirectoryPicker === "function",
    hasFolder: () => !!folderState,
    getFolderName: () => folderState?.name || readFolderMeta()?.name || "",
    folderPermission: () => checkFolderPermission(),
    chooseFolder: () => chooseFolder(),
    grantFolderAccess: () => grantFolderAccess(),
    syncFolder: () => syncFolder(),
    download: () => (folderState ? syncFolder() : sendOfflineCommand("DOWNLOAD_OFFLINE")),
    downloadToCache: () => sendOfflineCommand("DOWNLOAD_OFFLINE"),
    cancel: () => cancelOffline(),
    clear: (options) => clearOffline(options),
    getEditableFiles: () => getEditableFiles(),
    readFile: (path) => readFolderFile(path),
    writeFile: (path, content) => writeFolderFile(path, content),
    onChange(fn) {
      if (typeof fn !== "function") return () => {};
      offlineListeners.add(fn);
      return () => offlineListeners.delete(fn);
    },
  },
};

/* ---------- полная локальная библиотека ---------- */

let offlineStatus = {
  status: "idle",
  mode: "cache",
  version: "",
  folderName: "",
  totalFiles: 0,
  doneFiles: 0,
  totalBytes: 0,
  doneBytes: 0,
  savedFiles: 0,
  skippedFiles: 0,
  keptEditedFiles: 0,
  failedFiles: 0,
  currentFile: "",
  currentGroup: "",
  currentName: "",
  phase: "idle",
  speed: 0,
  eta: 0,
  recentFiles: [],
  error: "",
};
const offlineListeners = new Set();
const statusWaiters = [];

function emitOfflineStatus(detail) {
  offlineStatus = { ...offlineStatus, ...detail };
  window.dispatchEvent(new CustomEvent("zqwy:pwa-offline-change", { detail: offlineStatus }));
  offlineListeners.forEach((fn) => {
    try { fn(offlineStatus); } catch {}
  });
}

async function getActiveWorker() {
  if (!("serviceWorker" in navigator)) return null;
  try {
    if (navigator.serviceWorker.controller) return navigator.serviceWorker.controller;
    const registration = await navigator.serviceWorker.ready;
    return registration.active || navigator.serviceWorker.controller;
  } catch {
    return null;
  }
}

async function ensureController() {
  if (!("serviceWorker" in navigator)) return null;
  if (navigator.serviceWorker.controller) return navigator.serviceWorker.controller;
  return await new Promise((resolve) => {
    let done = false;
    const finish = (worker) => {
      if (done) return;
      done = true;
      navigator.serviceWorker.removeEventListener("controllerchange", onChange);
      resolve(worker);
    };
    const onChange = () => finish(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener("controllerchange", onChange);
    navigator.serviceWorker.ready.then((reg) => {
      if (navigator.serviceWorker.controller) finish(navigator.serviceWorker.controller);
      else if (reg.active) finish(reg.active);
    }).catch(() => finish(null));
    setTimeout(() => finish(navigator.serviceWorker.controller || null), 4000);
  });
}

async function sendOfflineCommand(type, waitForStatus = true) {
  const worker = await getActiveWorker();
  if (!worker) {
    const detail = { status: "error", error: "Service worker недоступен" };
    emitOfflineStatus(detail);
    return detail;
  }
  const reply = waitForStatus
    ? new Promise((resolve) => statusWaiters.push(resolve))
    : Promise.resolve(null);
  worker.postMessage({ type });
  return reply;
}

async function updateSwState(detail) {
  const worker = await getActiveWorker();
  try { worker?.postMessage({ type: "UPDATE_OFFLINE_STATE", detail }); } catch {}
}

/* ---------- выбранная пользователем папка на диске ---------- */

const DB_NAME = "zqwy-pwa-offline";
const DB_STORE = "state";
const FOLDER_KEY = "folder";
let folderState = null; // { handle, name, version, files: { path: { size, lastModified, version } } }
let folderStatePromise = null;
let abortFolder = null;
let folderCancelRequested = false;
let lastSwStateAt = 0;

function openFolderDb() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) return reject(new Error("IndexedDB недоступен"));
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("IndexedDB error"));
  });
}

async function loadFolderState() {
  if (folderState || folderStatePromise) return folderStatePromise || folderState;
  folderStatePromise = (async () => {
    try {
      const db = await openFolderDb();
      const value = await new Promise((resolve, reject) => {
        const tx = db.transaction(DB_STORE, "readonly");
        const req = tx.objectStore(DB_STORE).get(FOLDER_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
      db.close();
      if (value && value.handle) {
        folderState = value;
        return folderState;
      }
    } catch {}
    return null;
  })();
  return folderStatePromise;
}

async function saveFolderState(state) {
  folderState = state;
  folderStatePromise = Promise.resolve(state);
  try {
    localStorage.setItem(FOLDER_META_KEY, JSON.stringify({
      name: state.name,
      version: state.version || "",
      totalFiles: Object.keys(state.files || {}).length,
    }));
  } catch {}
  try {
    const db = await openFolderDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readwrite");
      if (state) tx.objectStore(DB_STORE).put(state, FOLDER_KEY);
      else tx.objectStore(DB_STORE).delete(FOLDER_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {}
}

function readFolderMeta() {
  try { return JSON.parse(localStorage.getItem(FOLDER_META_KEY) || "null"); } catch { return null; }
}

async function checkFolderPermission() {
  const state = await loadFolderState();
  if (!state?.handle?.queryPermission) return "unsupported";
  try { return await state.handle.queryPermission({ mode: "readwrite" }); }
  catch { return "denied"; }
}

function safePath(path) {
  const clean = String(path || "").replace(/^\.\//, "").replace(/^\/+/, "");
  if (!clean || clean.includes("\\")) return null;
  const parts = clean.split("/");
  if (parts.some((part) => !part || part === "." || part === "..")) return null;
  return parts;
}

async function getDirHandle(root, parts, create = false) {
  let dir = root;
  for (const part of parts) {
    dir = create
      ? await dir.getDirectoryHandle(part, { create: true })
      : await dir.getDirectoryHandle(part);
  }
  return dir;
}

async function getFolderFile(root, path, create = false) {
  const parts = safePath(path);
  if (!parts) throw new Error("Недопустимый путь файла");
  const name = parts.pop();
  try {
    const dir = await getDirHandle(root, parts, create);
    const handle = await dir.getFileHandle(name, { create });
    return { handle, file: create ? null : await handle.getFile() };
  } catch (error) {
    if (error?.name === "NotFoundError") return null;
    throw error;
  }
}

async function putFolderFile(root, path, blob) {
  const parts = safePath(path);
  if (!parts) throw new Error("Недопустимый путь файла");
  const name = parts.pop();
  const dir = await getDirHandle(root, parts, true);
  const handle = await dir.getFileHandle(name, { create: true });
  const writable = await handle.createWritable();
  try {
    await writable.write(blob);
    await writable.close();
  } catch (error) {
    try { await writable.abort(); } catch {}
    throw error;
  }
  return handle;
}

async function removeFolderFile(root, path) {
  const parts = safePath(path);
  if (!parts) return false;
  const name = parts.pop();
  try {
    const dir = await getDirHandle(root, parts, false);
    await dir.removeEntry(name);
    return true;
  } catch { return false; }
}

async function chooseFolder() {
  if (typeof window.showDirectoryPicker !== "function") {
    const detail = { status: "error", error: "FOLDER_UNSUPPORTED" };
    emitOfflineStatus(detail);
    return detail;
  }
  // Вызов должен произойти напрямую в обработчике клика пользователя.
  const handle = await window.showDirectoryPicker({
    id: "zqwy-library",
    mode: "readwrite",
    startIn: "documents",
  });
  let permission = "prompt";
  try { permission = await handle.queryPermission({ mode: "readwrite" }); } catch {}
  const state = { handle, name: handle.name, version: "", files: {} };
  await saveFolderState(state);
  await ensureController();
  await updateSwState({
    mode: "folder",
    status: "idle",
    folderName: handle.name,
    version: "",
    totalFiles: 0,
    doneFiles: 0,
    files: [],
  });
  emitOfflineStatus({
    mode: "folder",
    folderName: handle.name,
    status: "idle",
    error: permission === "granted" ? "" : "PERMISSION_REQUIRED",
    currentFile: "",
    recentFiles: [],
  });
  return { name: handle.name, permission };
}

async function grantFolderAccess() {
  const state = await loadFolderState();
  if (!state?.handle?.requestPermission) return "unsupported";
  try {
    const permission = await state.handle.requestPermission({ mode: "readwrite" });
    if (permission === "granted") emitOfflineStatus({ error: "" });
    else emitOfflineStatus({ status: "error", error: "PERMISSION_REQUIRED" });
    return permission;
  } catch {
    emitOfflineStatus({ status: "error", error: "PERMISSION_REQUIRED" });
    return "denied";
  }
}

async function syncFolder() {
  const state = await loadFolderState();
  if (!state?.handle) {
    const detail = { status: "error", error: "NO_FOLDER" };
    emitOfflineStatus(detail);
    return detail;
  }
  let permission = await checkFolderPermission();
  if (permission !== "granted") {
    const detail = { status: "error", error: "PERMISSION_REQUIRED" };
    emitOfflineStatus(detail);
    return detail;
  }

  let manifest;
  try {
    const response = await fetch(OFFLINE_MANIFEST, { cache: "no-store" });
    if (!response.ok) throw new Error("HTTP " + response.status);
    manifest = await response.json();
  } catch {
    const detail = { status: "error", error: "MANIFEST_ERROR" };
    emitOfflineStatus(detail);
    return detail;
  }

  const entries = (Array.isArray(manifest.files) ? manifest.files : []).map((entry) => ({
    ...entry,
    path: decodeURIComponent(String(entry.url || "").replace(/^\.\//, "")),
  }));
  const version = manifest.version || "";
  const abort = new AbortController();
  abortFolder = abort;
  folderCancelRequested = false;
  const startedAt = Date.now();
  const totalBytes = entries.reduce((sum, entry) => sum + (Number(entry.bytes) || 0), 0);

  const progress = {
    status: "downloading",
    mode: "folder",
    folderName: state.name,
    version,
    totalFiles: entries.length,
    doneFiles: 0,
    totalBytes,
    doneBytes: 0,
    savedFiles: 0,
    skippedFiles: 0,
    keptEditedFiles: 0,
    failedFiles: 0,
    currentFile: "",
    currentGroup: "",
    currentName: "",
    phase: "downloading",
    speed: 0,
    eta: 0,
    recentFiles: [],
    error: "",
  };
  let lastEmit = 0;
  const emitProgress = (force = false) => {
    const now = Date.now();
    if (!force && now - lastEmit < 120) return;
    lastEmit = now;
    const elapsed = Math.max(1, now - startedAt);
    progress.speed = Math.round(progress.doneBytes / (elapsed / 1000));
    progress.eta = progress.speed > 0
      ? Math.max(0, Math.round((totalBytes - progress.doneBytes) / progress.speed))
      : 0;
    emitOfflineStatus({ ...progress, recentFiles: [...progress.recentFiles] });
  };
  const swIndex = entries.map((entry) => ({ p: entry.path, m: entry.mime || "" }));
  await updateSwState({ ...progress, files: swIndex });
  emitProgress(true);

  const addLog = (entry, action) => {
    progress.recentFiles.unshift({
      path: entry.path,
      name: entry.name || entry.path.split("/").pop(),
      group: entry.group || "",
      action,
    });
    if (progress.recentFiles.length > 10) progress.recentFiles.length = 10;
  };

  const CONCURRENCY = 8;
  let next = 0;
  async function worker() {
    while (next < entries.length) {
      if (folderCancelRequested || abort.signal.aborted) return;
      const entry = entries[next++];
      progress.currentFile = entry.path;
      progress.currentGroup = entry.group || "";
      progress.currentName = entry.name || entry.path.split("/").pop() || entry.path;

      let existing = null;
      try { existing = await getFolderFile(state.handle, entry.path); } catch {}

      const recorded = state.files?.[entry.path];
      const edited = existing && recorded && (
        existing.file.size !== recorded.size
        || existing.file.lastModified > recorded.lastModified + 2000
      );

      let action = "";
      if (edited) {
        action = "edited";
        progress.keptEditedFiles += 1;
      } else if (existing && recorded && recorded.version === version && existing.file.size === (Number(entry.bytes) || 0)) {
        action = "skipped";
        progress.skippedFiles += 1;
      } else {
        let saved = false;
        for (let attempt = 0; attempt < 2 && !folderCancelRequested && !abort.signal.aborted; attempt += 1) {
          try {
            const response = await fetch(entry.url, { signal: abort.signal });
            if (!response.ok) throw new Error("HTTP " + response.status);
            const blob = await response.blob();
            await putFolderFile(state.handle, entry.path, blob);
            state.files[entry.path] = {
              size: blob.size,
              lastModified: Date.now(),
              version,
            };
            saved = true;
            break;
          } catch (error) {
            if (folderCancelRequested || abort.signal.aborted) return;
            if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 250));
          }
        }
        action = saved ? "saved" : "failed";
        if (saved) progress.savedFiles += 1;
        else progress.failedFiles += 1;
      }

      addLog(entry, action);
      progress.doneFiles += 1;
      progress.doneBytes += Number(entry.bytes) || 0;
      emitProgress();
    }
  }

  try {
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, entries.length) }, worker));
  } finally {
    abortFolder = null;
    progress.currentFile = "";
    progress.currentGroup = "";
    progress.currentName = "";
    progress.phase = "finalizing";
    if (folderCancelRequested) {
      progress.status = "cancelled";
      progress.error = "";
    } else if (progress.failedFiles) {
      progress.status = "error";
      progress.error = "FAILED_FILES";
    } else {
      progress.status = "done";
      progress.error = "";
      try {
        await putFolderFile(state.handle, LIBRARY_MARKER, new Blob([JSON.stringify({
          version,
          folder: state.name,
          syncedAt: new Date().toISOString(),
          totalFiles: entries.length,
          totalBytes,
          keptEdited: progress.keptEditedFiles,
        }, null, 2)], { type: "application/json" }));
      } catch {}
    }
    await saveFolderState({ ...state, version, files: state.files });
    await updateSwState({ ...progress, files: swIndex });
    emitProgress(true);
  }
  return { ...offlineStatus };
}

async function cancelOffline() {
  if (folderState && abortFolder) {
    folderCancelRequested = true;
    abortFolder.abort();
    return { ...offlineStatus, status: "cancelled" };
  }
  return sendOfflineCommand("CANCEL_OFFLINE_DOWNLOAD", false);
}

async function clearOffline(options = {}) {
  const state = await loadFolderState();
  if (options.deleteFiles && state?.handle) {
    let keptEdited = 0;
    const records = Object.entries(state.files || {});
    for (const [path, rec] of records) {
      let existing = null;
      try { existing = await getFolderFile(state.handle, path); } catch {}
      if (existing && (existing.file.size !== rec.size || existing.file.lastModified > rec.lastModified + 2000)) {
        keptEdited += 1;
        continue;
      }
      await removeFolderFile(state.handle, path);
    }
    await removeFolderFile(state.handle, LIBRARY_MARKER);
    if (keptEdited) emitOfflineStatus({ keptEditedFiles: keptEdited });
  }
  if (!state || options.unlink || options.deleteFiles) {
    await saveFolderState(null);
    try { localStorage.removeItem(FOLDER_META_KEY); } catch {}
  }
  const status = await sendOfflineCommand("CLEAR_OFFLINE");
  if (folderState) {
    await updateSwState({
      mode: "folder",
      status: folderState.version ? "done" : "idle",
      folderName: folderState.name,
      version: folderState.version || "",
      totalFiles: Object.keys(folderState.files || {}).length,
      files: Object.keys(folderState.files || {}).map((p) => ({ p, m: "" })),
    });
  }
  emitOfflineStatus({
    mode: folderState ? "folder" : "cache",
    folderName: folderState?.name || "",
    status: "idle",
    cleared: true,
    currentFile: "",
    recentFiles: [],
    error: "",
  });
  return status;
}

const EDITABLE_RE = /\.(md|txt|html?|css|m?js|json|svg|webmanifest|xml)$/i;

function getEditableFiles() {
  const state = folderState;
  if (!state?.files) return [];
  return Object.keys(state.files)
    .filter((path) => EDITABLE_RE.test(path))
    .sort((a, b) => a.localeCompare(b));
}

async function readFolderFile(path) {
  const state = await loadFolderState();
  if (!state?.handle) throw new Error("NO_FOLDER");
  const found = await getFolderFile(state.handle, path);
  if (!found) throw new Error("NOT_FOUND");
  return found.file.text();
}

async function writeFolderFile(path, content) {
  const state = await loadFolderState();
  if (!state?.handle) throw new Error("NO_FOLDER");
  const blob = new Blob([String(content ?? "")], { type: "text/plain;charset=utf-8" });
  const handle = await putFolderFile(state.handle, path, blob);
  const file = await handle.getFile();
  state.files = state.files || {};
  state.files[path] = { size: file.size, lastModified: file.lastModified, version: state.version || "" };
  await saveFolderState(state);
  emitOfflineStatus({ status: "done", updatedAt: Date.now(), error: "" });
  return { path, size: file.size };
}

/* ---------- мост: service worker читает файлы выбранной папки ---------- */

function parseRange(rangeHeader, total) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(String(rangeHeader || "").trim());
  if (!match) return null;
  let start = match[1] === "" ? NaN : Number(match[1]);
  let end = match[2] === "" ? NaN : Number(match[2]);
  if (Number.isNaN(start)) {
    const suffix = Number.isNaN(end) ? 0 : end;
    start = Math.max(0, total - suffix);
    end = total - 1;
  } else if (Number.isNaN(end)) {
    end = total - 1;
  }
  if (start < 0 || end < start || start >= total) return null;
  return { start, end: Math.min(end, total - 1) };
}

async function handleFolderRead(event) {
  const data = event.data || {};
  const reply = (payload, transfer = []) => {
    try { event.source?.postMessage(payload, transfer); } catch {}
  };
  try {
    const state = await loadFolderState();
    if (!state?.handle) {
      reply({ type: "ZQWY_FOLDER_READ_RESULT", requestId: data.requestId, ok: false, error: "NO_FOLDER" });
      return;
    }
    const found = await getFolderFile(state.handle, data.path);
    if (!found) {
      reply({ type: "ZQWY_FOLDER_READ_RESULT", requestId: data.requestId, ok: false, error: "NOT_FOUND" });
      return;
    }
    const file = found.file;
    const parsed = data.range ? parseRange(data.range, file.size) : null;
    const start = parsed ? parsed.start : 0;
    const end = parsed ? parsed.end : Math.max(0, file.size - 1);
    const buffer = await file.slice(start, end + 1).arrayBuffer();
    reply({
      type: "ZQWY_FOLDER_READ_RESULT",
      requestId: data.requestId,
      ok: true,
      status: parsed ? 206 : 200,
      data: buffer,
      start,
      end,
      total: file.size,
      lastModified: file.lastModified,
      contentType: data.contentType || "application/octet-stream",
    }, [buffer]);
  } catch (error) {
    reply({ type: "ZQWY_FOLDER_READ_RESULT", requestId: data.requestId, ok: false, error: String(error?.message || error) });
  }
}

async function initOfflineStatus() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || typeof data !== "object") return;
    if (data.type === "ZQWY_FOLDER_READ") {
      handleFolderRead(event);
    } else if (data.type === "ZQWY_OFFLINE_PROGRESS") {
      // Во время синхронизации папки локальный прогресс точнее и не должен
      // перезаписываться запоздалыми сообщениями от SW из кэш-режима.
      if (!abortFolder && !folderState) emitOfflineStatus(data.detail || {});
    } else if (data.type === "ZQWY_OFFLINE_STATUS") {
      if (statusWaiters.length) statusWaiters.shift()(data.detail || {});
      if (!folderState) emitOfflineStatus(data.detail || {});
    }
  });

  const state = await loadFolderState();
  const meta = readFolderMeta();
  if (state) {
    emitOfflineStatus({
      mode: "folder",
      folderName: state.name,
      version: state.version || "",
      totalFiles: Object.keys(state.files || {}).length,
      status: state.version ? "done" : "idle",
      error: "",
    });
    if (navigator.serviceWorker.controller) {
      await updateSwState({
        mode: "folder",
        status: state.version ? "done" : "idle",
        folderName: state.name,
        version: state.version || "",
        totalFiles: Object.keys(state.files || {}).length,
        files: Object.keys(state.files || {}).map((p) => ({ p, m: "" })),
      });
    }
  } else if (meta?.name) {
    // Хендл исчез (например, сброс данных сайта): показываем, что папка не подключена.
    try { localStorage.removeItem(FOLDER_META_KEY); } catch {}
  }
  await sendOfflineCommand("GET_OFFLINE_STATUS");
}

/* ---------- регистрация service worker ---------- */

const STRINGS = {
  ru: { message: "Доступна новая версия", update: "Обновить", later: "Позже" },
  en: { message: "A new version is available", update: "Update", later: "Later" },
  et: { message: "Uus versioon on saadaval", update: "Uuenda", later: "Hiljem" },
  de: { message: "Eine neue Version ist verfügbar", update: "Aktualisieren", later: "Später" },
  myv: { message: "Од версия саты", update: "Одкстомтомс", later: "Седе тов" },
};

function notifyUpdate(worker) {
  if (document.querySelector("[data-zqwy-pwa-update]")) return;

  const lang = document.documentElement.lang;
  const t = STRINGS[lang] || STRINGS.ru;

  const style = document.createElement("style");
  style.id = "zqwyPwaUpdateStyle";
  style.textContent =
    "[data-zqwy-pwa-update]{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);" +
    "z-index:1000001;display:flex;gap:12px;align-items:center;max-width:calc(100vw - 32px);" +
    "padding:10px 14px;border:1px solid #333;border-radius:10px;background:#141414;" +
    "color:#fff;font:14px/1.4 system-ui,sans-serif;box-shadow:0 8px 24px #0008}" +
    "[data-zqwy-pwa-update] button{cursor:pointer;border:1px solid #555;border-radius:6px;" +
    "padding:5px 10px;background:#222;color:#fff;font:inherit}" +
    "[data-zqwy-pwa-update] [data-update]{background:#fff;color:#000;border-color:#fff}";
  document.head.appendChild(style);

  const toast = document.createElement("div");
  toast.dataset.zqwyPwaUpdate = "";
  toast.setAttribute("role", "status");
  toast.setAttribute("aria-live", "polite");

  const text = document.createElement("span");
  text.textContent = t.message;

  const later = document.createElement("button");
  later.type = "button";
  later.textContent = t.later;

  const update = document.createElement("button");
  update.type = "button";
  update.dataset.update = "";
  update.textContent = t.update;

  const close = () => {
    toast.remove();
    style.remove();
  };
  later.addEventListener("click", close);
  update.addEventListener("click", () => {
    close();
    worker.postMessage({ type: "SKIP_WAITING" });
  });

  toast.append(text, later, update);
  document.body.appendChild(toast);
}

async function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.register(swUrl, {
      scope: appBase.pathname,
    });
    initOfflineStatus();

    registration.addEventListener("updatefound", () => {
      const worker = registration.installing;
      if (!worker) return;
      worker.addEventListener("statechange", () => {
        // Первая установка не требует уведомления: controlling worker ещё нет.
        if (worker.state === "installed" && navigator.serviceWorker.controller) {
          notifyUpdate(worker);
        }
      });
    });

    if (registration.waiting && navigator.serviceWorker.controller) {
      notifyUpdate(registration.waiting);
    }

    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", async () => {
      const state = await loadFolderState();
      if (state) {
        await updateSwState({
          mode: "folder",
          status: state.version ? "done" : "idle",
          folderName: state.name,
          version: state.version || "",
          totalFiles: Object.keys(state.files || {}).length,
          files: Object.keys(state.files || {}).map((p) => ({ p, m: "" })),
        });
      }
      if (reloaded) return;
      reloaded = true;
      window.location.reload();
    });
  } catch {
    // PWA — необязательный слой: при отказе регистрации сайт работает как обычно.
  }
}

if (document.readyState === "complete") {
  registerServiceWorker();
} else {
  window.addEventListener("load", registerServiceWorker, { once: true });
}

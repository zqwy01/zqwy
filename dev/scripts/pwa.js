/* Регистрация service worker и синхронизация head-ссылок при SPA-навигации.
   Подключается во все страницы dist/ генератором scripts/build_pwa.mjs. */

const appBase = new URL("../", import.meta.url);
const swUrl = new URL("sw.js", appBase).href;
const manifestUrl = new URL("manifest.webmanifest", appBase).href;
const appleIconUrl = new URL("src/icons/apple-touch-icon.png", appBase).href;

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
    download: () => sendOfflineCommand("DOWNLOAD_OFFLINE"),
    cancel: () => sendOfflineCommand("CANCEL_OFFLINE_DOWNLOAD", false),
    clear: () => sendOfflineCommand("CLEAR_OFFLINE"),
    onChange(fn) {
      if (typeof fn !== "function") return () => {};
      offlineListeners.add(fn);
      return () => offlineListeners.delete(fn);
    },
  },
};

/* ---------- полная локальная библиотека (скачивание всего src/ и не только) ---------- */

let offlineStatus = {
  status: "idle",
  version: "",
  totalFiles: 0,
  doneFiles: 0,
  totalBytes: 0,
  doneBytes: 0,
  failedFiles: 0,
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

async function initOfflineStatus() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || typeof data !== "object") return;
    if (data.type === "ZQWY_OFFLINE_PROGRESS") {
      emitOfflineStatus(data.detail || {});
    } else if (data.type === "ZQWY_OFFLINE_STATUS") {
      if (statusWaiters.length) statusWaiters.shift()(data.detail || {});
      emitOfflineStatus(data.detail || {});
    }
  });
  await sendOfflineCommand("GET_OFFLINE_STATUS");
}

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

    // Остальные страницы и ассеты попадают в ограниченные runtime-кэши
    // только после реального обращения, а не фоновым precache при установке.
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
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

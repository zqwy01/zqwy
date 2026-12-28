/* Shared full-screen cover viewer for the music page and the universal player.
 *
 * Both places show the same album artwork, so the lightbox lives here once:
 * one piece of markup, one set of listeners and one copy-link implementation
 * no matter which cover was clicked. The styles live in player.css, which is
 * loaded on every page that can show the player (including the music page).
 */

const SITE_ROOT = new URL("../../../../", import.meta.url).href;

/* Swap artwork without ever leaving the previous release's cover on screen.
 * Browsers keep painting the old decoded frame after img.src changes, so the
 * image is hidden and only revealed by the load of the exact requested URL.
 * This covers cached images too: cache hits still dispatch load asynchronously. */
export function setCoverImage(image, letter, src, fallbackLetter = "♪") {
  if (!image || !letter) return;
  const url = src || "";
  const letterText = String(fallbackLetter || "♪").trim() || "♪";
  image.onload = null;
  image.onerror = null;
  image.hidden = true;
  letter.hidden = false;
  letter.textContent = letterText;
  if (!url) {
    image.removeAttribute("src");
    return;
  }
  const isCurrent = () => image.getAttribute("src") === url;
  const reveal = () => {
    if (!isCurrent()) return;
    image.hidden = false;
    letter.hidden = true;
  };
  const fail = () => {
    if (!isCurrent()) return;
    image.hidden = true;
    letter.hidden = false;
    letter.textContent = letterText;
  };
  image.onload = reveal;
  image.onerror = fail;
  image.src = url;
  // A complete cached image may already be decoded before load is dispatched.
  if (image.complete && image.naturalWidth > 0) reveal();
}

let ui = null;
let openTimer = 0;
let copyTimer = 0;
let bound = false;
let lastTrigger = null;

function t(key, vars) {
  const value = typeof window.zqwyT === "function" ? window.zqwyT(key, vars) : null;
  return value || key;
}

function cache() {
  ui = {
    lightbox: document.getElementById("coverLightbox"),
    img: document.getElementById("coverLightboxImg"),
    letter: document.getElementById("coverLightboxLetter"),
    caption: document.getElementById("coverLightboxCaption"),
    copy: document.getElementById("coverLightboxCopy"),
    copyStatus: document.getElementById("coverLightboxCopyStatus"),
    close: document.getElementById("coverLightboxClose"),
  };
  return ui;
}

function ensureLightbox() {
  if (ui?.lightbox?.isConnected) return ui.lightbox;
  let node = document.getElementById("coverLightbox");
  if (!node) {
    if (!document.body) return null;
    document.body.insertAdjacentHTML("beforeend", `
<div class="cover-lightbox" id="coverLightbox" hidden role="dialog" aria-modal="true" aria-label="${t("musicCoverAlt")}" data-i18n-aria-label="musicCoverAlt">
  <button class="cover-lightbox-backdrop" type="button" data-cover-close aria-label="${t("musicCloseCover")}" data-i18n-aria-label="musicCloseCover"></button>
  <div class="cover-lightbox-frame">
    <img id="coverLightboxImg" alt="" hidden>
    <span class="cover-lightbox-letter" id="coverLightboxLetter" aria-hidden="true">♪</span>
    <div class="cover-lightbox-meta">
      <p class="cover-lightbox-caption" id="coverLightboxCaption"></p>
      <button class="cover-lightbox-copy" id="coverLightboxCopy" type="button" data-cover-copy hidden aria-label="${t("musicCopyReleaseLink")}" data-i18n-aria-label="musicCopyReleaseLink" title="${t("musicCopyReleaseLink")}" data-i18n-title="musicCopyReleaseLink">
        <svg class="cover-lightbox-copy-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M16 1H4a2 2 0 0 0-2 2v14h2V3h12V1zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm0 16H8V7h11v14z"/></svg>
        <svg class="cover-lightbox-copy-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>
      </button>
      <span class="cover-lightbox-copy-status" id="coverLightboxCopyStatus" aria-live="polite"></span>
    </div>
    <button class="cover-lightbox-close" id="coverLightboxClose" type="button" data-cover-close aria-label="${t("musicCloseCover")}" data-i18n-aria-label="musicCloseCover">×</button>
  </div>
</div>`);
    node = document.getElementById("coverLightbox");
  }
  cache();
  bindOnce();
  return node;
}

function bindOnce() {
  if (bound) return;
  bound = true;

  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (target.closest("[data-cover-close]")) {
      event.preventDefault();
      closeCover();
      return;
    }
    const copy = target.closest("[data-cover-copy]");
    if (copy && ui?.lightbox?.contains(copy)) {
      event.preventDefault();
      copyCoverLink(copy);
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !coverIsOpen()) return;
    event.preventDefault();
    closeCover();
  });

  // The viewer is a body-level dialog, so it would otherwise survive an SPA
  // page swap on pages that do not run the music catalog module.
  window.addEventListener("zqwy:pagechange", closeCover);
}

function resetCopy(button) {
  if (!button) return;
  if (copyTimer) {
    window.clearTimeout(copyTimer);
    copyTimer = 0;
  }
  button.classList.remove("is-copied");
  button.setAttribute("aria-label", t("musicCopyReleaseLink"));
  button.setAttribute("title", t("musicCopyReleaseLink"));
  if (ui?.copyStatus) ui.copyStatus.textContent = "";
}

function releaseLink(albumId) {
  // Always build an absolute, shareable URL for the music page. A release
  // link works from any page the player is visible on, not just the catalog.
  const url = new URL("modules/music/", SITE_ROOT);
  url.search = "";
  url.hash = `#${encodeURIComponent(albumId)}`;
  return url.href;
}

function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      return navigator.clipboard.writeText(text).then(() => true, () => copyTextFallback(text));
    }
  } catch {}
  return Promise.resolve(copyTextFallback(text));
}

// Clipboard API is unavailable on plain HTTP and in some embedded browsers.
function copyTextFallback(text) {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.top = "-1000px";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  area.setSelectionRange(0, area.value.length);
  let copied = false;
  try { copied = document.execCommand("copy"); } catch {}
  area.remove();
  return copied;
}

function copyCoverLink(button) {
  const albumId = button?.dataset.album;
  if (!albumId) return;
  copyText(releaseLink(albumId)).then((copied) => {
    if (!copied) return;
    resetCopy(button);
    button.classList.add("is-copied");
    const done = t("musicCopyReleaseLinkDone");
    button.setAttribute("aria-label", done);
    button.setAttribute("title", done);
    if (ui?.copyStatus) ui.copyStatus.textContent = done;
    copyTimer = window.setTimeout(() => resetCopy(button), 1800);
  });
}

function openCover(source, options = {}) {
  if (!source) return;
  const lightbox = ensureLightbox();
  if (!lightbox) return;

  const image = source.tagName === "IMG" ? source : source.querySelector("img");
  const letterNode = source.querySelector(".album-cover-letter, .album-card-cover-letter, .player-cover-letter");
  const albumId = options.albumId
    || source.dataset?.coverAlbum
    || source.closest("button[data-album]")?.dataset.album
    || "";
  const caption = options.caption
    || source.dataset?.coverTitle
    || source.closest("button[data-album]")?.querySelector(".album-card-title")?.textContent
    || "";

  const copy = ui.copy;
  if (copy) {
    resetCopy(copy);
    copy.dataset.album = albumId;
    copy.hidden = !albumId;
  }

  const hasImage = image && image.getAttribute("src") && !image.hidden;
  const letter = (options.letter || letterNode?.textContent || "♪").trim() || "♪";
  setCoverImage(ui.img, ui.letter, hasImage ? (image.currentSrc || image.src) : "", letter);
  if (ui.caption) ui.caption.textContent = caption;

  lastTrigger = source instanceof Element ? source : null;
  if (openTimer) { window.clearTimeout(openTimer); openTimer = 0; }
  ui.lightbox.hidden = false;
  ui.lightbox.classList.remove("is-closing");
  document.body.classList.add("cover-lightbox-open");
  void ui.lightbox.offsetWidth;
  ui.lightbox.classList.add("is-open");
  ui.close?.focus({ preventScroll: true });
}

function closeCover() {
  if (!ui?.lightbox || ui.lightbox.hidden) return;
  if (ui.copy) resetCopy(ui.copy);
  ui.lightbox.classList.remove("is-open");
  ui.lightbox.classList.add("is-closing");
  document.body.classList.remove("cover-lightbox-open");
  if (openTimer) window.clearTimeout(openTimer);
  openTimer = window.setTimeout(() => {
    if (!ui.lightbox.classList.contains("is-open")) {
      ui.lightbox.hidden = true;
      ui.lightbox.classList.remove("is-closing");
      if (lastTrigger?.isConnected) lastTrigger.focus({ preventScroll: true });
      lastTrigger = null;
    }
    openTimer = 0;
  }, 300);
}

function coverIsOpen() {
  return !!(ui?.lightbox && !ui.lightbox.hidden && ui.lightbox.classList.contains("is-open"));
}

export function installCoverLightbox(P) {
  Object.assign(P, { ensureLightbox, openCover, closeCover, coverIsOpen, copyCoverLink });
}

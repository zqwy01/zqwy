/*
 * note-fullscreen.js — полноэкранный режим чтения заметок zqwy.
 *
 * Работает и в dev/, и в dist/: берёт уже отрендеренный HTML заметки из DOM,
 * поэтому не зависит от dev-сервера, API и сети. В dev-режиме кнопка «✎»
 * запрашивает открытие редактора через событие zqwy:note-edit.
 */

const FALLBACK = {
  en: { noteFullscreen: "Full screen", noteFullscreenTitle: "Open note full screen", noteReadEdit: "Edit", noteReadClose: "Close" },
  ru: { noteFullscreen: "На весь экран", noteFullscreenTitle: "Открыть заметку на весь экран", noteReadEdit: "Редактировать", noteReadClose: "Закрыть" },
  et: { noteFullscreen: "Täisekraan", noteFullscreenTitle: "Ava märge täisekraanil", noteReadEdit: "Muuda", noteReadClose: "Sulge" },
  de: { noteFullscreen: "Vollbild", noteFullscreenTitle: "Notiz im Vollbild öffnen", noteReadEdit: "Bearbeiten", noteReadClose: "Schließen" },
  myv: { noteFullscreen: "Весь экран", noteFullscreenTitle: "Панжомс сёрмадовксонть весь экран", noteReadEdit: "Панжомс редактировамс", noteReadClose: "Петкемс" },
};

function tr(key) {
  if (typeof window.zqwyT === "function") {
    const value = window.zqwyT(key);
    if (value && value !== key) return value;
  }
  const lang = String(document.documentElement.lang || "en").toLowerCase().split("-")[0];
  return (FALLBACK[lang] || FALLBACK.en)[key] || FALLBACK.en[key];
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]
  ));
}

function slugFromHref(href) {
  if (!href) return "";
  try {
    const file = new URL(href, window.location.href).pathname.split("/").pop() || "";
    return file.endsWith(".html") ? decodeURIComponent(file.slice(0, -5)) : "";
  } catch {
    return "";
  }
}

function slugFromLocation() {
  return slugFromHref(window.location.href);
}

function makeButton(slug, mini) {
  const label = tr("noteFullscreen");
  const button = document.createElement("button");
  button.type = "button";
  button.className = `note-fullscreen-button${mini ? " mini" : ""}`;
  button.dataset.zqwyAction = "fullscreen";
  button.dataset.zqwySlug = slug;
  button.title = tr("noteFullscreenTitle");
  button.setAttribute("data-i18n-title", "noteFullscreenTitle");
  button.setAttribute("aria-label", `${label}: ${slug}`);
  const icon = document.createElement("span");
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = "⛶";
  button.appendChild(icon);
  if (!mini) {
    const text = document.createElement("span");
    text.dataset.i18n = "noteFullscreen";
    text.textContent = label;
    button.append(" ", text);
  }
  return button;
}

function scanPage() {
  if (state.backdrop) return;
  const content = document.querySelector(".page-content") || document;

  // Chronological blog feed: one labelled button per note card.
  for (const preview of content.querySelectorAll('.note-preview[id^="note-"]')) {
    if (preview.querySelector('[data-zqwy-action="fullscreen"]')) continue;
    let slug;
    try { slug = decodeURIComponent(preview.id.slice("note-".length)); }
    catch { continue; }
    if (!slug) continue;
    const group = document.createElement("span");
    group.className = "note-read-actions";
    group.appendChild(makeButton(slug, false));
    const anchor = preview.querySelector("h2") || preview.firstElementChild;
    if (anchor) preview.insertBefore(group, anchor);
    else preview.appendChild(group);
  }

  // Folder tree links: compact button next to every entry.
  for (const link of content.querySelectorAll(".note-tree-link")) {
    const slug = slugFromHref(link.getAttribute("href"));
    if (!slug) continue;
    const next = link.nextElementSibling;
    if (next?.classList?.contains("note-read-actions") &&
        next.querySelector(`[data-zqwy-slug="${CSS.escape(slug)}"]`)) continue;
    const group = document.createElement("span");
    group.className = "note-read-actions mini";
    group.appendChild(makeButton(slug, true));
    link.insertAdjacentElement("afterend", group);
  }

  // Single note page: labelled button in the note header.
  const header = content.querySelector(".note-header");
  if (header && !header.querySelector('[data-zqwy-action="fullscreen"]')) {
    const slug = slugFromLocation();
    if (slug) {
      const group = document.createElement("span");
      group.className = "note-read-actions";
      group.appendChild(makeButton(slug, false));
      header.appendChild(group);
    }
  }
}

function noteSource(slug) {
  const content = document.querySelector(".page-content") || document;
  let preview = null;
  let body = null;
  try {
    preview = content.querySelector(`.note-preview[id="note-${CSS.escape(slug)}"]`);
    body = content.querySelector(`.note-i18n-body[data-i18n-html="noteBody.${CSS.escape(slug)}"]`);
  } catch { return null; }
  const root = preview || (body?.closest(".notes-article") || null);
  if (!body || !root) return null;
  const title = root.querySelector("h2")?.textContent?.trim() || slug;
  const section = root.querySelector(".note-preview-section, .note-section")?.textContent?.trim() || "";
  const date = root.querySelector(".note-preview-date")?.textContent?.trim() || "";
  return {
    title,
    path: slug,
    meta: [section, date].filter(Boolean).join(" · "),
    body: body.cloneNode(true),
  };
}

const FULL_CLIP = "inset(0px 0px 0px 0px round 0px)";
const FALLBACK_CLIP = "inset(40% 40% 40% 40% round 12px)";
const EXPAND_MS = 340;
const COLLAPSE_MS = 230;

function reducedMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

function animate(el, keyframes, options) {
  if (reducedMotion() || typeof el?.animate !== "function") return null;
  try { return el.animate(keyframes, options); } catch { return null; }
}

function insetFromRect(rect) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const left = Math.max(0, Math.min(vw, Math.floor(rect.left) - 6));
  const top = Math.max(0, Math.min(vh, Math.floor(rect.top) - 6));
  const right = Math.max(0, Math.min(vw - left, Math.ceil(vw - rect.right) - 6));
  const bottom = Math.max(0, Math.min(vh - top, Math.ceil(vh - rect.bottom) - 6));
  return `inset(${top}px ${right}px ${bottom}px ${left}px round 12px)`;
}

function originInset(origin, fallback) {
  if (origin?.isConnected) {
    const rect = origin.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0 && rect.bottom > 0 &&
        rect.top < window.innerHeight && rect.right > 0 && rect.left < window.innerWidth) {
      return insetFromRect(rect);
    }
  }
  return fallback || FALLBACK_CLIP;
}

const state = { backdrop: null, slug: "", origin: null, originInset: "", openAnims: [], openTimer: 0 };

function setScrollLock(locked) {
  document.documentElement.classList.toggle("ze-overlay-open", locked);
  document.body.classList.toggle("ze-overlay-open", locked);
}

function clearOpenAnims(cancel) {
  window.clearTimeout(state.openTimer);
  state.openTimer = 0;
  const anims = state.openAnims;
  state.openAnims = [];
  if (cancel) for (const anim of anims) { try { anim.cancel(); } catch { /* ignore */ } }
}

function closeFullscreenNote() {
  const backdrop = state.backdrop;
  if (!backdrop) return;
  state.backdrop = null;
  state.slug = "";
  const dialog = backdrop.querySelector(".ze-view-dialog");
  // Sample current visual clip/fade before cancelling entrance animations so
  // closing mid-open shrinks back smoothly instead of jumping to full screen.
  const currentClip = dialog ? getComputedStyle(dialog).clipPath : "none";
  const currentOpacity = backdrop ? Number.parseFloat(getComputedStyle(backdrop).opacity) : 1;
  clearOpenAnims(true);

  const targetClip = originInset(state.origin, state.originInset);
  state.origin = null;
  state.originInset = "";
  backdrop.style.pointerEvents = "none";
  backdrop.classList.add("is-closing");
  backdrop.setAttribute("aria-hidden", "true");
  backdrop.inert = true;
  if (backdrop.contains(document.activeElement)) {
    try { document.activeElement.blur(); } catch { /* ignore */ }
  }

  const anims = [];
  let done = false;
  let safetyTimer = 0;
  const finish = () => {
    if (done) return;
    done = true;
    window.clearTimeout(safetyTimer);
    backdrop.remove();
    for (const anim of anims) { try { anim.cancel(); } catch { /* ignore */ } }
    // A dev editor may have opened from the READ overlay; keep the lock if another dialog remains.
    if (!document.querySelector(".ze-backdrop, .ze-dialog")) setScrollLock(false);
  };
  const fromOpacity = Number.isFinite(currentOpacity) ? currentOpacity : 1;
  const fade = animate(backdrop, [{ opacity: fromOpacity }, { opacity: 0 }],
    { duration: COLLAPSE_MS, easing: "ease-in", fill: "forwards" });
  const fromClip = currentClip.startsWith("inset(") ? currentClip : FULL_CLIP;
  const clip = dialog ? animate(dialog, [{ clipPath: fromClip }, { clipPath: targetClip }],
    { duration: COLLAPSE_MS, easing: "cubic-bezier(.4, 0, .8, 1)", fill: "forwards" }) : null;
  if (fade || clip) backdrop.dataset.zqwyReveal = "collapse";
  if (fade) anims.push(fade);
  if (clip) anims.push(clip);
  const pending = anims.map((anim) => anim.finished);

  if (!pending.length) { finish(); return; }
  safetyTimer = window.setTimeout(finish, COLLAPSE_MS + 350);
  Promise.allSettled(pending).then(finish);
}

function openFullscreenNote(slug, origin = null, source = null) {
  if (state.backdrop || !slug) return;
  const note = source || noteSource(slug);
  if (!note) return;
  const devEditor = !!window.__ZQWY_DEV__;

  const backdrop = document.createElement("div");
  backdrop.className = "ze-backdrop ze-view-backdrop";

  const dialog = document.createElement("section");
  dialog.className = "ze-dialog ze-view-dialog";
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("aria-label", note.title);

  const header = document.createElement("header");
  header.className = "ze-header";
  header.innerHTML = `
    <div class="ze-title">
      <span class="ze-badge">READ</span>
      <strong></strong>
      <span class="ze-path"></span>
    </div>
    <span class="ze-spacer"></span>
    ${devEditor ? `<button type="button" class="ze-tool" data-zv-action="edit" title="${esc(tr("noteReadEdit"))}" aria-label="${esc(tr("noteReadEdit"))}">✎</button>` : ""}
    <button type="button" class="ze-tool" data-zv-action="close" title="${esc(tr("noteReadClose"))}" aria-label="${esc(tr("noteReadClose"))}">✕</button>`;
  header.querySelector("strong").textContent = note.title;
  header.querySelector(".ze-path").textContent = note.path;

  const body = document.createElement("div");
  body.className = "ze-view-body note-i18n-body";
  if (note.meta) {
    const meta = document.createElement("p");
    meta.className = "ze-view-meta";
    meta.textContent = note.meta;
    body.appendChild(meta);
  }
  body.appendChild(note.body);

  dialog.appendChild(header);
  dialog.appendChild(body);
  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);

  state.backdrop = backdrop;
  state.slug = slug;
  state.origin = origin;
  state.originInset = originInset(origin);
  setScrollLock(true);

  // Reveal from the clicked button to the full viewport. clip-path keeps the
  // dialog's layout box already full-screen, so scrolling and hit-testing stay exact.
  clearOpenAnims(true);
  const clip = animate(dialog,
    [{ clipPath: state.originInset }, { clipPath: FULL_CLIP }],
    { duration: EXPAND_MS, easing: "cubic-bezier(.22, .85, .2, 1)", fill: "backwards" });
  if (clip) backdrop.dataset.zqwyReveal = "expand";
  const fadeBg = animate(backdrop, [{ opacity: 0 }, { opacity: 1 }],
    { duration: Math.round(EXPAND_MS * 0.7), easing: "ease-out", fill: "backwards" });
  const fadeBody = animate(body, [{ opacity: 0 }, { opacity: 1 }],
    { duration: Math.round(EXPAND_MS * 0.6), delay: 80, easing: "ease-out", fill: "backwards" });
  state.openAnims = [clip, fadeBg, fadeBody].filter(Boolean);
  if (state.openAnims.length) {
    const tracked = state.openAnims;
    const settle = () => { if (state.openAnims === tracked) clearOpenAnims(true); };
    state.openTimer = window.setTimeout(settle, EXPAND_MS + 350);
    Promise.allSettled(tracked.map((anim) => anim.finished)).then(settle);
  }

  backdrop.addEventListener("mousedown", (event) => {
    if (event.target === backdrop) closeFullscreenNote();
  });
  backdrop.querySelector('[data-zv-action="close"]')?.focus({ preventScroll: true });
}

document.addEventListener("click", (event) => {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;
  const button = target.closest('[data-zqwy-action="fullscreen"]');
  if (button && !button.closest(".ze-dialog")) {
    event.preventDefault();
    event.stopPropagation();
    openFullscreenNote(button.dataset.zqwySlug || "", button);
    return;
  }
  if (!state.backdrop) return;
  const action = target.closest("[data-zv-action]");
  if (!action || !state.backdrop.contains(action)) return;
  event.preventDefault();
  event.stopPropagation();
  if (action.dataset.zvAction === "close") closeFullscreenNote();
  else if (action.dataset.zvAction === "edit") {
    const slug = state.slug;
    closeFullscreenNote();
    document.dispatchEvent(new CustomEvent("zqwy:note-edit", { detail: { slug } }));
  }
}, true);

document.addEventListener("keydown", (event) => {
  if (state.backdrop && event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    closeFullscreenNote();
  }
}, true);

window.addEventListener("zqwy:pagechange", () => {
  closeFullscreenNote();
  window.setTimeout(scanPage, 0);
});

// Other wiki pages (e.g. kanban) can open their own note content in the same
// full-screen READ overlay by passing { title, path, meta, body } as `source`.
window.zqwyOpenFullscreenNote = (slug, origin, source) => openFullscreenNote(slug, origin, source);

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scanPage);
else scanPage();

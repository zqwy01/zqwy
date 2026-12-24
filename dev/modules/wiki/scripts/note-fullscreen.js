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

const state = { backdrop: null, slug: "" };

function lockScroll(locked) {
  document.documentElement.classList.toggle("ze-overlay-open", locked);
  document.body.classList.toggle("ze-overlay-open", locked);
}

function closeFullscreenNote() {
  if (!state.backdrop) return;
  state.backdrop.remove();
  state.backdrop = null;
  state.slug = "";
  lockScroll(false);
}

function openFullscreenNote(slug) {
  if (state.backdrop || !slug) return;
  const note = noteSource(slug);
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
  lockScroll(true);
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
    openFullscreenNote(button.dataset.zqwySlug || "");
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

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scanPage);
else scanPage();

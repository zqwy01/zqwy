/* links.js — renders the links catalog from dev/data/links.json.
 * Runs on both dev and dist builds. Editor controls are added separately
 * by the dev-only links editor (injected by dev-server). */
(function () {
  "use strict";

  // Resolve assets relative to this script, captured once while it executes.
  // SPA navigation swaps .page-content and changes document.baseURI, so
  // document.baseURI cannot be used for later reloads (zqwy:pagechange).
  const SCRIPT_URL = (() => {
    try { return (document.currentScript && document.currentScript.src) || ""; }
    catch (_) { return ""; }
  })();
  const DATA_URL = SCRIPT_URL
    ? new URL("../data/links.json", SCRIPT_URL).href
    : new URL("../../data/links.json", document.baseURI).href;
  const ICON_SPRITE = SCRIPT_URL
    ? new URL("../../src/icons/links.svg", SCRIPT_URL).href
    : new URL("../../src/icons/links.svg", document.baseURI).href;
  function resolveDataUrl() { return DATA_URL; }
  function resolveSprite() { return ICON_SPRITE; }

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[ch]);
  }

  function isSafeHref(href) {
    const value = String(href || "").trim();
    if (!value) return false;
    if (/^(?:https?|mailto|matrix|ftp):\/\//i.test(value)) return true;
    if (/^mailto:/i.test(value)) return true;
    if (/^(?:\/|\.\/|\.\.\/|#)/.test(value)) return true;
    return false;
  }

  function normalizeColor(value) {
    const v = String(value || "").trim();
    if (!v) return "";
    if (/^#[0-9a-fA-F]{3,8}$/.test(v)) return v;
    if (/^(?:rgb|hsl)a?\([^\n()]{1,40}\)$/.test(v)) return v;
    if (/^[a-zA-Z]{2,24}$/.test(v)) return v;
    return "";
  }

  function iconMarkup(icon) {
    const sprite = resolveSprite();
    if (!icon) {
      return '<span class="link-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg></span>';
    }
    if (typeof icon === "string" && icon.startsWith("sprite:")) {
      const id = icon.slice("sprite:".length).trim();
      return `<span class="link-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><use href="${esc(sprite + "#" + id)}"></use></svg></span>`;
    }
    if (typeof icon === "string" && (icon.startsWith("http://") || icon.startsWith("https://") || icon.startsWith("/") || icon.startsWith("./") || icon.startsWith("../") || icon.startsWith("data:"))) {
      return `<span class="link-icon" aria-hidden="true"><img class="link-icon-image" src="${esc(icon)}" alt="" loading="lazy" decoding="async"></span>`;
    }
    // Backward compat: plain id means sprite symbol id.
    const id = String(icon).trim();
    return `<span class="link-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><use href="${esc(sprite + "#" + id)}"></use></svg></span>`;
  }

  function normalizeData(data) {
    const src = data && typeof data === "object" ? data : {};
    const sections = Array.isArray(src.sections) ? src.sections : [];
    return {
      version: 1,
      sections: sections.map((s, si) => {
        const section = s && typeof s === "object" ? s : {};
        const items = Array.isArray(section.items) ? section.items : [];
        return {
          id: String(section.id || `section-${si + 1}`).trim() || `section-${si + 1}`,
          title: String(section.title || section.id || "Section").trim(),
          titleI18n: String(section.titleI18n || (section.id ? `linksSection${section.id[0].toUpperCase()}${section.id.slice(1)}` : "")).trim(),
          navI18n: String(section.navI18n || (section.id ? `linksNav${section.id[0].toUpperCase()}${section.id.slice(1)}` : "") || section.titleI18n || "").trim(),
          items: items.map((it, ii) => {
            const item = it && typeof it === "object" ? it : {};
            return {
              id: String(item.id || `item-${si + 1}-${ii + 1}`).trim(),
              name: String(item.name || item.title || item.href || "Link").trim(),
              href: String(item.href || item.url || "#").trim(),
              icon: String(item.icon || "").trim(),
              highlight: normalizeColor(item.highlight || item.color || ""),
              note: String(item.note || item.description || "").trim(),
            };
          }),
        };
      }),
    };
  }

  function render(data) {
    const nav = document.getElementById("linksNav");
    const root = document.getElementById("linksRoot");
    if (!root) return;
    const normalized = normalizeData(data);
    root.innerHTML = "";
    if (nav) nav.innerHTML = "";

    normalized.sections.forEach((section) => {
      if (nav) {
        const a = document.createElement("a");
        a.href = `#${section.id}`;
        if (section.navI18n) a.setAttribute("data-i18n", section.navI18n);
        a.textContent = section.title;
        nav.appendChild(a);
      }

      const sec = document.createElement("section");
      sec.className = "links-section";
      sec.id = section.id;
      sec.dataset.sectionId = section.id;
      sec.setAttribute("aria-labelledby", `${section.id}-title`);

      const h2 = document.createElement("h2");
      h2.className = "links-section-title";
      h2.id = `${section.id}-title`;
      if (section.titleI18n) h2.setAttribute("data-i18n", section.titleI18n);
      h2.textContent = section.title;
      sec.appendChild(h2);

      const ul = document.createElement("ul");
      ul.className = "links-grid";
      ul.dataset.sectionId = section.id;

      section.items.forEach((item) => {
        const li = document.createElement("li");
        li.dataset.linkId = item.id;
        li.dataset.sectionId = section.id;

        const a = document.createElement("a");
        a.className = "link-card";
        const safe = isSafeHref(item.href);
        a.href = safe ? item.href : "#";
        if (!safe) a.setAttribute("aria-disabled", "true");
        a.dataset.linkId = item.id;
        a.dataset.sectionId = section.id;
        if (/^https?:\/\//i.test(item.href || "")) {
          a.target = "_blank";
          a.rel = "noopener noreferrer";
        }
        if (item.highlight) {
          a.style.setProperty("--link-highlight", item.highlight);
          a.classList.add("has-highlight");
        }
        a.innerHTML = `${iconMarkup(item.icon)}<span class="link-name">${esc(item.name)}</span>`;
        if (item.note) a.title = item.note;
        li.appendChild(a);
        ul.appendChild(li);
      });

      sec.appendChild(ul);
      root.appendChild(sec);
    });

    // Re-apply i18n if the menu script already exposed the translator.
    try {
      if (typeof window.zqwyT === "function") {
        root.querySelectorAll("[data-i18n]").forEach((el) => {
          const value = window.zqwyT(el.dataset.i18n);
          if (value && value !== el.dataset.i18n) el.textContent = value;
        });
        if (nav) nav.querySelectorAll("[data-i18n]").forEach((el) => {
          const value = window.zqwyT(el.dataset.i18n);
          if (value && value !== el.dataset.i18n) el.textContent = value;
        });
      }
    } catch (_) {}
    document.dispatchEvent(new CustomEvent("zqwy:links-rendered", { detail: { data: normalized } }));
  }

  async function load() {
    const root = document.getElementById("linksRoot");
    if (!root) return;
    try {
      const res = await fetch(resolveDataUrl(), { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      window.__ZQWY_LINKS_DATA__ = normalizeData(data);
      render(window.__ZQWY_LINKS_DATA__);
    } catch (err) {
      root.innerHTML = `<p class="catalog-hint">Could not load links data.</p>`;
      console.error("links: failed to load data", err);
    }
  }

  window.zqwyLinks = {
    load,
    render,
    normalizeData,
    getData() { return window.__ZQWY_LINKS_DATA__; },
    setData(data) { window.__ZQWY_LINKS_DATA__ = normalizeData(data); render(window.__ZQWY_LINKS_DATA__); },
    resolveSprite,
  };

  window.addEventListener("zqwy:pagechange", () => {
    if (document.getElementById("linksRoot")) void load();
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", load, { once: true });
  else load();
})();

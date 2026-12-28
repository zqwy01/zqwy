/* Dev-only links editor for /dev/modules/links/.
 * Injected by scripts/dev-server.mjs (never copied into dist/).
 * Persists to dev/data/links.json via localhost-gated dev API. */
(function () {
  "use strict";
  if (window.__zqwyLinksEditorInstalled) return;
  window.__zqwyLinksEditorInstalled = true;

  const LINKS_API = "/__dev/api/links";
  const ICON_API = "/__dev/api/links/icon";
  let writeEnabled = false;
  let writeToken = "";

  function syncDevConfig() {
    let cfg = {};
    try {
      const el = document.getElementById("zqwyLinksDevConfig");
      if (el && el.textContent) cfg = JSON.parse(el.textContent) || {};
    } catch (_) {}
    if (!Object.keys(cfg).length) cfg = window.__ZQWY_DEV__ || {};
    window.__ZQWY_DEV__ = Object.assign(window.__ZQWY_DEV__ || {}, cfg);
    writeEnabled = Boolean(cfg.writeEnabled);
    writeToken = String(cfg.writeToken || "");
  }

  const state = {
    data: { version: 1, sections: [] },
    selectedSection: 0,
    selectedItem: -1,
    dirty: false,
    saving: false,
    status: "",
    error: "",
    collapsed: false,
    spriteIcons: [],
    spriteLoaded: false,
    spriteLoading: false,
    iconPickerOpen: false,
    iconFilter: "",
  };

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[ch]);
  }

  function uid(prefix) {
    return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
  }

  function clone(data) { return JSON.parse(JSON.stringify(data)); }

  function normalize(data) {
    const src = data && typeof data === "object" ? data : {};
    const sections = Array.isArray(src.sections) ? src.sections : [];
    return {
      version: 1,
      sections: sections.map((s, si) => {
        const section = s && typeof s === "object" ? s : {};
        const items = Array.isArray(section.items) ? section.items : [];
        return {
          id: String(section.id || `section-${si + 1}`).trim() || `section-${si + 1}`,
          title: String(section.title || "Section").trim() || "Section",
          titleI18n: String(section.titleI18n || "").trim(),
          navI18n: String(section.navI18n || section.titleI18n || "").trim(),
          items: items.map((it, ii) => {
            const item = it && typeof it === "object" ? it : {};
            return {
              id: String(item.id || uid("item")).trim(),
              name: String(item.name || "Link").trim() || "Link",
              href: String(item.href || "").trim(),
              icon: String(item.icon || "").trim(),
              highlight: String(item.highlight || "").trim(),
              note: String(item.note || "").trim(),
            };
          }),
        };
      }),
    };
  }

  function currentSection() { return state.data.sections[state.selectedSection] || null; }
  function currentItem() {
    const section = currentSection();
    if (!section) return null;
    return section.items[state.selectedItem] || null;
  }

  function rgbTripletToHex(value) {
    const parts = String(value || "").split(",").map((n) => Number(n.trim()));
    if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n) || n < 0 || n > 255)) return "#ffffff";
    return "#" + parts.map((n) => Math.round(n).toString(16).padStart(2, "0")).join("");
  }

  // The colour that hover-glow actually shows for this link when no explicit
  // highlight is set. Prefer the rendered card's inline --accent, then the
  // same matcher hover-glow uses (href + name, in that exact order).
  function hoverAccent(item) {
    if (!item) return "#ffffff";
    try {
      const card = item.id ? document.querySelector(`.link-card[data-link-id="${CSS.escape(item.id)}"]`) : null;
      const inline = card && card.style.getPropertyValue("--accent").trim();
      if (inline) return rgbTripletToHex(inline);
    } catch (_) {}
    if (typeof window.zqwyAccentFor === "function") {
      return rgbTripletToHex(window.zqwyAccentFor(`${item.href || ""} ${item.name || ""}`));
    }
    return "#ffffff";
  }

  function effectiveHighlight(item) {
    const h = String(item && item.highlight || "").trim();
    return /^#[0-9a-fA-F]{6}$/.test(h) ? h : hoverAccent(item);
  }

  async function api(path, options) {
    const opts = options || {};
    const headers = Object.assign({ "Accept": "application/json" }, opts.headers || {});
    if (opts.body && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
    if (writeToken) headers["X-Zqwy-Dev-Token"] = writeToken;
    const res = await fetch(path, { ...opts, headers });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
    return json;
  }

  function setStatus(msg, err) {
    state.status = msg || "";
    state.error = err || "";
    render();
  }

  function markDirty() { state.dirty = true; }

  function applyData(data) {
    state.data = normalize(data);
    if (state.selectedSection >= state.data.sections.length) state.selectedSection = Math.max(0, state.data.sections.length - 1);
    const sec = currentSection();
    if (!sec || state.selectedItem < 0 || state.selectedItem >= sec.items.length) {
      state.selectedItem = sec && sec.items.length ? 0 : -1;
    }
    if (window.zqwyLinks && typeof window.zqwyLinks.setData === "function") {
      window.zqwyLinks.setData(clone(state.data));
    } else {
      window.__ZQWY_LINKS_DATA__ = clone(state.data);
      document.dispatchEvent(new CustomEvent("zqwy:links-rendered", { detail: { data: clone(state.data) } }));
    }
    render();
  }

  async function load() {
    setStatus("Loading links data…");
    try {
      const data = await api(LINKS_API, { method: "GET" });
      state.status = writeEnabled ? "Dev editor ready." : "Read-only (set DEV_ALLOW_WRITE=1 to save).";
      state.error = "";
      applyData(data);
    } catch (error) {
      state.error = error.message || String(error);
      state.status = "";
      render();
    }
  }

  async function save() {
    if (!writeEnabled) { setStatus("", "Write API disabled. Start dev server with DEV_ALLOW_WRITE=1."); return; }
    state.saving = true;
    render();
    try {
      const payload = normalize(state.data);
      const res = await api(LINKS_API, { method: "POST", body: JSON.stringify({ data: payload }) });
      state.saving = false;
      state.dirty = false;
      state.status = "Saved.";
      state.error = "";
      applyData(res.data || payload);
    } catch (error) {
      state.saving = false;
      state.error = error.message || String(error);
      state.status = "";
      render();
    }
  }

  function addSection() {
    const n = state.data.sections.length + 1;
    const id = `section-${n}-${Math.random().toString(36).slice(2, 6)}`;
    state.data.sections.push({ id, title: `New section ${n}`, titleI18n: "", navI18n: "", items: [] });
    state.selectedSection = state.data.sections.length - 1;
    state.selectedItem = -1;
    markDirty(); applyData(state.data);
  }

  function deleteSection() {
    const sec = currentSection();
    if (!sec) return;
    if (!confirm(`Delete section "${sec.title}" and all its links?`)) return;
    state.data.sections.splice(state.selectedSection, 1);
    state.selectedSection = Math.max(0, state.selectedSection - 1);
    state.selectedItem = -1;
    markDirty(); applyData(state.data);
  }

  function addItem() {
    const sec = currentSection();
    if (!sec) { setStatus("", "Create a section first."); return; }
    sec.items.push({ id: uid("link"), name: "New link", href: "https://", icon: "", highlight: "", note: "" });
    state.selectedItem = sec.items.length - 1;
    markDirty(); applyData(state.data);
  }

  function deleteItem() {
    const sec = currentSection();
    const item = currentItem();
    if (!sec || !item) return;
    if (!confirm(`Delete link "${item.name}"?`)) return;
    sec.items.splice(state.selectedItem, 1);
    state.selectedItem = Math.min(state.selectedItem, sec.items.length - 1);
    markDirty(); applyData(state.data);
  }

  function moveSection(delta) {
    const i = state.selectedSection;
    const j = i + delta;
    if (j < 0 || j >= state.data.sections.length) return;
    const [sec] = state.data.sections.splice(i, 1);
    state.data.sections.splice(j, 0, sec);
    state.selectedSection = j;
    markDirty(); applyData(state.data);
  }

  function moveItem(delta) {
    const sec = currentSection();
    if (!sec) return;
    const i = state.selectedItem;
    const j = i + delta;
    if (i < 0 || j < 0 || j >= sec.items.length) return;
    const [it] = sec.items.splice(i, 1);
    sec.items.splice(j, 0, it);
    state.selectedItem = j;
    markDirty(); applyData(state.data);
  }

  function updateSection(field, value) {
    const sec = currentSection();
    if (!sec) return;
    sec[field] = value;
    markDirty(); applyData(state.data);
  }

  function updateItem(field, value) {
    const item = currentItem();
    if (!item) return;
    item[field] = value;
    markDirty(); applyData(state.data);
  }

  async function uploadIcon(file) {
    if (!file) return;
    if (!writeEnabled) { setStatus("", "Write API disabled. Start dev server with DEV_ALLOW_WRITE=1."); return; }
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Could not read icon file"));
      reader.readAsDataURL(file);
    });
    setStatus("Uploading icon…");
    try {
      const res = await api(ICON_API, { method: "POST", body: JSON.stringify({ name: file.name, dataUrl }) });
      const item = currentItem();
      if (item) {
        item.icon = res.path || "";
        markDirty();
        state.status = `Icon uploaded: ${res.name || "icon"}`;
        state.error = "";
        applyData(state.data);
      }
    } catch (error) {
      state.error = error.message || String(error);
      state.status = "";
      render();
    }
  }

  function pickIconFromSprite() {
    const item = currentItem();
    if (!item) return;
    const id = prompt("Sprite icon id (e.g. youtube, github, telegram). Leave empty to clear.", (item.icon || "").replace(/^sprite:/, ""));
    if (id == null) return;
    const clean = id.trim();
    item.icon = clean ? (clean.startsWith("sprite:") || clean.startsWith("/") || clean.startsWith("http") ? clean : `sprite:${clean}`) : "";
    markDirty(); applyData(state.data);
  }

  function spriteUrl() {
    return window.zqwyLinks && window.zqwyLinks.resolveSprite
      ? window.zqwyLinks.resolveSprite()
      : "../../src/icons/links.svg";
  }

  async function loadSpriteIcons() {
    if (state.spriteLoaded || state.spriteLoading) return;
    state.spriteLoading = true;
    try {
      const res = await fetch(spriteUrl(), { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      const re = /<symbol\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/symbol>/gi;
      const icons = [];
      let m;
      while ((m = re.exec(text)) !== null) {
        const id = m[1].trim();
        const title = m[2].match(/<title>([\s\S]*?)<\/title>/i);
        icons.push({ id, title: (title ? title[1] : id).trim() });
      }
      state.spriteIcons = icons;
    } catch (_) {
      state.spriteIcons = [];
    }
    state.spriteLoaded = true;
    state.spriteLoading = false;
    if (state.iconPickerOpen) render();
  }

  function iconPreview(icon) {
    if (!icon) return '<span class="le-icon-empty">no icon</span>';
    const sprite = spriteUrl();
    if (icon.startsWith("sprite:")) {
      const id = esc(icon.slice(7));
      return `<svg viewBox="0 0 24 24" class="le-icon-svg"><use href="${esc(sprite + "#" + id)}"></use></svg>`;
    }
    if (/^(https?:|\/|\.|data:)/.test(icon)) {
      return `<img class="le-icon-img" src="${esc(icon)}" alt="">`;
    }
    return `<svg viewBox="0 0 24 24" class="le-icon-svg"><use href="${esc(sprite + "#" + icon)}"></use></svg>`;
  }

  function iconPickerMarkup(currentIcon) {
    const sprite = esc(spriteUrl());
    const active = String(currentIcon || "").replace(/^sprite:/, "");
    const search = `<input class="le-icon-search" data-action="filter-icons" value="${esc(state.iconFilter)}" placeholder="Filter icons…" autocomplete="off">`;
    if (!state.spriteLoaded) {
      return `<div class="le-icon-picker">${search}<div class="le-empty">Loading icons…</div></div>`;
    }
    if (!state.spriteIcons.length) {
      return `<div class="le-icon-picker">${search}<div class="le-empty">No sprite icons found.</div></div>`;
    }
    const q = state.iconFilter.trim().toLowerCase();
    const choices = state.spriteIcons.map(({ id, title }) => {
      const label = `${title} ${id}`.toLowerCase();
      const hidden = q && !label.includes(q) ? " hidden" : "";
      return `<button type="button" class="le-icon-choice ${id === active ? "active" : ""}" data-action="choose-icon" data-icon="${esc(id)}" data-label="${esc(label)}" title="${esc(title)}"${hidden}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><use href="${sprite}#${esc(id)}"></use></svg>
        <span>${esc(title)}</span>
      </button>`;
    }).join("");
    return `<div class="le-icon-picker">${search}<div class="le-icon-grid">${choices}</div></div>`;
  }

  function render() {
    const root = document.getElementById("linksEditorRoot");
    if (!root) return;
    const sec = currentSection();
    const item = currentItem();

    const sectionsOpts = state.data.sections.map((s, i) =>
      `<option value="${i}" ${i === state.selectedSection ? "selected" : ""}>${esc(s.title || s.id)}</option>`
    ).join("");

    const itemsList = sec ? sec.items.map((it, i) => `
      <button type="button" class="le-item ${i === state.selectedItem ? "active" : ""}" data-action="select-item" data-index="${i}">
        <span class="le-item-dot" style="--dot:${esc(effectiveHighlight(it))}"></span>
        <span class="le-item-name">${esc(it.name || "Untitled")}</span>
      </button>`).join("") : '<div class="le-empty">No section selected.</div>';

    root.innerHTML = `
      <div class="le-bar">
        <div class="le-bar-left">
          <strong class="le-title">Links editor</strong>
          <span class="le-badge ${writeEnabled ? "ok" : "warn"}">${writeEnabled ? "dev write enabled" : "read-only"}</span>
          ${state.dirty ? '<span class="le-badge dirty">unsaved</span>' : ""}
        </div>
        <div class="le-bar-right">
          <button type="button" class="le-btn" data-action="toggle" aria-controls="linksEditorBody" aria-expanded="${state.collapsed ? "false" : "true"}">${state.collapsed ? "Expand" : "Collapse"}</button>
          <button type="button" class="le-btn primary" data-action="save" ${(!writeEnabled || state.saving) ? "disabled" : ""}>${state.saving ? "Saving…" : "Save"}</button>
        </div>
      </div>
      ${state.status ? `<div class="le-status">${esc(state.status)}</div>` : ""}
      ${state.error ? `<div class="le-error">${esc(state.error)}</div>` : ""}
      <div class="le-body-wrap ${state.collapsed ? "collapsed" : ""}" id="linksEditorBody" aria-hidden="${state.collapsed ? "true" : "false"}"><div class="le-body">
        <div class="le-col le-col-sections">
          <div class="le-col-head">
            <span>Categories</span>
            <button type="button" class="le-btn small" data-action="add-section">+ Category</button>
          </div>
          <label class="le-field"><span>Current</span>
            <select data-action="select-section">${sectionsOpts || '<option value="-1">No categories</option>'}</select>
          </label>
          ${sec ? `
          <label class="le-field"><span>Title</span><input data-field="section.title" value="${esc(sec.title)}" placeholder="Category title"></label>
          <label class="le-field"><span>ID</span><input data-field="section.id" value="${esc(sec.id)}" placeholder="section-id"></label>
          <label class="le-field"><span>Title i18n key (optional)</span><input data-field="section.titleI18n" value="${esc(sec.titleI18n || "")}" placeholder="linksSectionSocial"></label>
          <div class="le-row">
            <button type="button" class="le-btn small" data-action="move-section-up">Up</button>
            <button type="button" class="le-btn small" data-action="move-section-down">Down</button>
            <button type="button" class="le-btn small danger" data-action="delete-section">Delete</button>
          </div>` : '<div class="le-empty">Add a category to start.</div>'}
        </div>

        <div class="le-col le-col-items">
          <div class="le-col-head">
            <span>Links</span>
            <button type="button" class="le-btn small" data-action="add-item" ${!sec ? "disabled" : ""}>+ Link</button>
          </div>
          <div class="le-items">${itemsList}</div>
        </div>

        <div class="le-col le-col-edit">
          <div class="le-col-head"><span>Link details</span></div>
          ${item ? `
            <label class="le-field"><span>Name</span><input data-field="item.name" value="${esc(item.name)}" placeholder="Link name"></label>
            <label class="le-field"><span>URL</span><input data-field="item.href" value="${esc(item.href)}" placeholder="https://..."></label>
            <label class="le-field"><span>Note (optional)</span><input data-field="item.note" value="${esc(item.note || "")}" placeholder="Short note"></label>

            <div class="le-field">
              <span>Icon</span>
              <div class="le-icon-row">
                <div class="le-icon-preview">${iconPreview(item.icon)}</div>
                <div class="le-icon-controls">
                  <input data-field="item.icon" value="${esc(item.icon || "")}" placeholder="sprite:youtube or /src/icons/links/custom.svg">
                  <div class="le-row">
                    <button type="button" class="le-btn small" data-action="toggle-icons">${state.iconPickerOpen ? "Hide icons" : "Choose icon"}</button>
                    <button type="button" class="le-btn small" data-action="pick-sprite">Sprite id</button>
                    <label class="le-btn small le-upload">Upload<input type="file" accept="image/svg+xml,image/png,image/jpeg,image/webp,image/gif,image/avif" data-action="upload-icon" hidden></label>
                    <button type="button" class="le-btn small" data-action="clear-icon">Clear</button>
                  </div>
                  ${state.iconPickerOpen ? iconPickerMarkup(item.icon) : ""}
                </div>
              </div>
            </div>

            <div class="le-field">
              <span>Highlight</span>
              <div class="le-highlight-row">
                <input type="color" data-action="highlight-color" value="${esc(effectiveHighlight(item))}">
                <input data-field="item.highlight" value="${esc(item.highlight || "")}" placeholder="${esc(hoverAccent(item))} or empty">
                <button type="button" class="le-btn small" data-action="clear-highlight">Clear</button>
              </div>
              <div class="le-hint">${item.highlight
                ? "Custom highlight colour overrides the hover colour."
                : `Empty = hover colour <span class="le-hint-swatch" style="--swatch:${esc(hoverAccent(item))}"></span><code>${esc(hoverAccent(item))}</code>`}</div>
              <div class="le-presets">
                ${["#6ea8fe","#7ee787","#f2cc60","#ff7b72","#d2a8ff","#ffa657","#8b949e"].map((c) => `<button type="button" class="le-preset" data-action="preset" data-color="${c}" style="--p:${c}" title="${c}"></button>`).join("")}
              </div>
            </div>

            <div class="le-row">
              <button type="button" class="le-btn small" data-action="move-item-up">Up</button>
              <button type="button" class="le-btn small" data-action="move-item-down">Down</button>
              <button type="button" class="le-btn small danger" data-action="delete-item">Delete link</button>
            </div>
          ` : '<div class="le-empty">Select a link to edit, or add a new one.</div>'}
        </div>
      </div>
      </div>
    `;

    bind(root);
  }

  function bind(root) {
    root.onclick = (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const action = btn.dataset.action;
      switch (action) {
        case "toggle": {
          // Toggle the wrapper's class in place so the CSS grid-rows
          // transition animates both collapsing and expanding. Re-rendering
          // would replace the DOM and jump straight to the final state.
          state.collapsed = !state.collapsed;
          const wrap = root.querySelector(".le-body-wrap");
          if (wrap) {
            wrap.classList.toggle("collapsed", state.collapsed);
            wrap.setAttribute("aria-hidden", state.collapsed ? "true" : "false");
          } else {
            render();
          }
          btn.setAttribute("aria-expanded", state.collapsed ? "false" : "true");
          btn.textContent = state.collapsed ? "Expand" : "Collapse";
          break;
        }
        case "save": void save(); break;
        case "add-section": addSection(); break;
        case "delete-section": deleteSection(); break;
        case "add-item": addItem(); break;
        case "delete-item": deleteItem(); break;
        case "move-section-up": moveSection(-1); break;
        case "move-section-down": moveSection(1); break;
        case "move-item-up": moveItem(-1); break;
        case "move-item-down": moveItem(1); break;
        case "toggle-icons": state.iconPickerOpen = !state.iconPickerOpen; render(); break;
        case "choose-icon": state.iconPickerOpen = false; updateItem("icon", `sprite:${btn.dataset.icon || ""}`); break;
        case "pick-sprite": pickIconFromSprite(); break;
        case "clear-icon": updateItem("icon", ""); break;
        case "clear-highlight": updateItem("highlight", ""); break;
        case "preset": updateItem("highlight", btn.dataset.color || ""); break;
        case "select-item": {
          state.selectedItem = Number(btn.dataset.index);
          render();
          break;
        }
        default: break;
      }
    };

    const liveFields = new Set(["section.title","section.id","section.titleI18n","item.name","item.href","item.note","item.icon","item.highlight"]);
    root.onchange = (e) => {
      const t = e.target;
      if (!(t instanceof HTMLElement)) return;
      if (t.matches('[data-action="select-section"]')) {
        state.selectedSection = Number(t.value);
        const sec = currentSection();
        state.selectedItem = sec && sec.items.length ? 0 : -1;
        applyData(state.data);
        return;
      }
      if (t.matches('[data-action="upload-icon"]') && t instanceof HTMLInputElement) {
        const file = t.files && t.files[0];
        t.value = "";
        void uploadIcon(file);
        return;
      }
      if (t.matches('[data-action="highlight-color"]') && t instanceof HTMLInputElement) {
        updateItem("highlight", t.value);
        return;
      }
      const field = t.dataset.field;
      if (!field || liveFields.has(field)) return;
      const value = "value" in t ? t.value : "";
      if (field.startsWith("section.")) updateSection(field.slice("section.".length), value);
      if (field.startsWith("item.")) updateItem(field.slice("item.".length), value);
    };

    // Live-update text inputs without re-rendering the whole form on every keystroke.
    root.oninput = (e) => {
      const t = e.target;
      if (!(t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement)) return;
      if (t.matches('[data-action="filter-icons"]')) {
        state.iconFilter = t.value;
        const q = t.value.trim().toLowerCase();
        root.querySelectorAll(".le-icon-choice").forEach((btn) => {
          btn.hidden = Boolean(q) && !(btn.dataset.label || "").includes(q);
        });
        return;
      }
      const field = t.dataset.field;
      if (!field || !liveFields.has(field)) return;
      const value = t.value;
      if (field.startsWith("section.")) {
        const sec = currentSection();
        if (sec) { sec[field.slice("section.".length)] = value; markDirty(); syncLive(); }
        return;
      }
      if (field.startsWith("item.")) {
        const item = currentItem();
        if (item) { item[field.slice("item.".length)] = value; markDirty(); syncLive(); }
      }
    };
  }

  function syncLive() {
    // Update page rendering and editor badges without rebuilding form (keeps focus).
    if (window.zqwyLinks && typeof window.zqwyLinks.setData === "function") {
      window.zqwyLinks.setData(clone(state.data));
    }
    const badge = document.querySelector(".le-badge.dirty");
    if (state.dirty && !badge) {
      const left = document.querySelector(".le-bar-left");
      if (left) { const s = document.createElement("span"); s.className = "le-badge dirty"; s.textContent = "unsaved"; left.appendChild(s); }
    }
    // Update section select labels
    const sel = document.querySelector('[data-action="select-section"]');
    if (sel) {
      Array.from(sel.options).forEach((opt, i) => { if (state.data.sections[i]) opt.textContent = state.data.sections[i].title || state.data.sections[i].id; });
    }
    // Update items list labels/active dot
    document.querySelectorAll("[data-action='select-item']").forEach((btn) => {
      const i = Number(btn.dataset.index);
      const it = currentSection()?.items[i];
      if (!it) return;
      const name = btn.querySelector(".le-item-name");
      if (name) name.textContent = it.name || "Untitled";
      const dot = btn.querySelector(".le-item-dot");
      if (dot) dot.style.setProperty("--dot", effectiveHighlight(it));
    });
    // Keep the editor's colour picker in sync with the live hover/highlight colour.
    const active = currentItem();
    const picker = document.querySelector('[data-action="highlight-color"]');
    if (active && picker) picker.value = effectiveHighlight(active);
    const hint = document.querySelector(".le-hint");
    if (active && hint) {
      const hover = hoverAccent(active);
      if (active.highlight) {
        hint.textContent = "Custom highlight colour overrides the hover colour.";
      } else {
        hint.innerHTML = `Empty = hover colour <span class="le-hint-swatch" style="--swatch:${esc(hover)}"></span><code>${esc(hover)}</code>`;
      }
    }
    const highlightInput = document.querySelector('[data-field="item.highlight"]');
    if (active && highlightInput) highlightInput.placeholder = `${hoverAccent(active)} or empty`;
  }

  function waitForLinksRenderer(cb, tries = 40) {
    if (window.zqwyLinks && typeof window.zqwyLinks.setData === "function") return cb();
    if (tries <= 0) return cb();
    setTimeout(() => waitForLinksRenderer(cb, tries - 1), 50);
  }

  function mount() {
    syncDevConfig();
    const existing = document.getElementById("linksEditorRoot");
    const host = document.querySelector(".links-page");
    const linksRoot = document.getElementById("linksRoot");
    // Only mount on the links page, and only inside its page content.
    if (!host || !linksRoot) {
      if (existing) existing.remove();
      return;
    }
    if (existing) {
      // If a stale editor ended up outside .links-page (old bug), move/remove it.
      if (!host.contains(existing)) {
        existing.remove();
      } else {
        return;
      }
    }
    const panel = document.createElement("section");
    panel.id = "linksEditorRoot";
    panel.className = "links-editor";
    panel.setAttribute("data-zqwy-links-editor", "");
    // Insert after the header/nav area but before the links list.
    const before = host.querySelector("#linksRoot") || host.firstChild;
    host.insertBefore(panel, before);
    render();
    void loadSpriteIcons();
    waitForLinksRenderer(() => { void load(); });
  }

  // SPA navigation replaces .page-content but does not re-run this module.
  window.addEventListener("zqwy:pagechange", () => {
    mount();
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
})();

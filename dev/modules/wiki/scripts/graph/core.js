/* Page controller: data, filters, selection, engine lifecycle. */
import { readPalette, withTimeout } from "./shared.js";
import { prefersReducedMotion } from "../../../../scripts/motion.js";

const DEFAULT_ENGINE = "d3";
const FALLBACK_ENGINE = "canvas";
const SITE_SETTINGS_KEY = "zqwy.site.settings.v1";
const KIND_IDS = ["reference", "series", "similar"];

export function install(P) {
  const prefetched = new Set();
  const runtimeDisabled = new Set();

  Object.assign(P, {
    init, destroy, retry, selectEngine, setSelection, applyFilters, stopWalk, syncUrl,
    availableEngines,
  });

  // Bind the pagechange listener at module install time, not inside init():
  // on SPA entry the module is evaluated while the old URL is still current,
  // so init() returns early and would otherwise miss the event that follows.
  bindGlobalEvents();

  function currentPath() {
    try { return decodeURIComponent(window.location.pathname).replace(/\/index\.html$/, "/"); }
    catch { return window.location.pathname.replace(/\/index\.html$/, "/"); }
  }

  function isGraphPage() {
    return /\/wiki\/graph\/?$/.test(currentPath());
  }

  function kindIds() {
    return [...KIND_IDS, "word"];
  }

  function syncMode() {
    P.state.mode = "all";
    return P.state.mode;
  }

  function availableEngines() {
    let disabled = {};
    try {
      const site = JSON.parse(localStorage.getItem(SITE_SETTINGS_KEY) || "null") || {};
      if (site.graphEngines && typeof site.graphEngines === "object") disabled = site.graphEngines;
    } catch { /* broken site settings: keep every engine available */ }
    // Canvas stays available as the permanent fallback even if all others
    // (including the preferred d3 engine) are removed in site settings.
    return P.ENGINES.filter((engine) => engine.id === FALLBACK_ENGINE
      || disabled[engine.id] === true
      || (disabled[engine.id] !== false && !runtimeDisabled.has(engine.id)));
  }

  function readSiteSettings() {
    try {
      const parsed = JSON.parse(localStorage.getItem(SITE_SETTINGS_KEY) || "null");
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch { return {}; }
  }

  function preferredEngine() {
    return availableEngines().some((engine) => engine.id === DEFAULT_ENGINE)
      ? DEFAULT_ENGINE : FALLBACK_ENGINE;
  }

  // A broken engine must not be retried on every visit. Reuse the existing
  // site-settings flag: the user can re-check the box to give it another try.
  function disableEngine(id, error) {
    if (!id || id === FALLBACK_ENGINE) return;
    runtimeDisabled.add(id);
    // A stalled request or an aborted import says nothing about the engine
    // itself. Hide it for this visit, but do not persist the failure: a slow
    // network must not silently switch everyone to canvas forever.
    const transient = Boolean(error?.transient) || error?.name === "AbortError"
      || /timeout|timed out|abort/i.test(error?.message || "");
    if (!transient) {
      const site = readSiteSettings();
      const previous = site.graphEngines && typeof site.graphEngines === "object" ? site.graphEngines : {};
      if (previous[id] !== false) {
        try {
          localStorage.setItem(SITE_SETTINGS_KEY, JSON.stringify({
            ...site, graphEngines: { ...previous, [id]: false },
          }));
        } catch { /* private mode: disable for this session only */ }
      }
    }
    console.warn(`Graph engine "${id}" disabled after a failure:`, error);
    P.state.notice = P.t("engineDisabled", { engine: P.t(`engine.${id}`) });
    P.renderEngines?.();
    P.updateStatus?.();
  }

  function loadSettings() {
    try {
      let saved = JSON.parse(localStorage.getItem(P.SETTINGS_KEY) || "null");
      if (!saved || typeof saved !== "object") {
        for (const key of P.LEGACY_SETTINGS_KEYS || []) {
          const legacy = JSON.parse(localStorage.getItem(key) || "null");
          if (legacy && typeof legacy === "object") { saved = { ...(saved || {}), ...legacy }; }
        }
      }
      saved = saved || {};
      const available = availableEngines();
      P.settings.engine = available.some((engine) => engine.id === saved.engine)
        ? saved.engine : preferredEngine();
      P.settings.section = typeof saved.section === "string" ? saved.section : "";
      P.settings.paused = Boolean(saved.paused);
      for (const kind of [...KIND_IDS, "word"]) {
        P.settings.kinds[kind] = saved.kinds?.[kind] !== false;
      }
      for (const kind of ["note", "word"]) {
        P.settings.nodeKinds[kind] = saved.nodeKinds?.[kind] !== false;
      }
    } catch { /* private mode / broken settings: keep defaults */ }
  }
  function saveSettings() {
    try { localStorage.setItem(P.SETTINGS_KEY, JSON.stringify(P.settings)); } catch {}
  }

  function applyUrl() {
    const params = new URLSearchParams(window.location.search);
    const engine = params.get("engine");
    if (engine && availableEngines().some((item) => item.id === engine)) P.settings.engine = engine;
    if (params.has("section")) P.settings.section = params.get("section") || "";
    const focus = params.get("note") || params.get("word") || params.get("focus");
    if (focus) {
      P.state.pendingFocus = focus.startsWith("w:") || params.has("word")
        ? `w:${focus.replace(/^w:/, "")}`
        : focus;
    } else {
      P.state.pendingFocus = null;
    }
    const query = params.get("gq") || "";
    P.state.query = query;
    if (P.els.search) P.els.search.value = query;
    P.syncSearch?.();
  }

  // The inline bootstrap paints the picker before ES modules execute. If the
  // visitor picked an engine during that window, honour it now.
  function applyPendingEngine() {
    const pending = window.__zqwyGraphPendingEngine;
    window.__zqwyGraphPendingEngine = null;
    if (!pending) return;
    if (availableEngines().some((engine) => engine.id === pending)) P.settings.engine = pending;
  }

  function setParam(url, key, value) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  function syncUrl() {
    try {
      const url = new URL(window.location.href);
      setParam(url, "engine", P.settings.engine === DEFAULT_ENGINE ? "" : P.settings.engine);
      setParam(url, "section", P.settings.section);
      const selected = P.state.selected || "";
      setParam(url, "note", selected && !selected.startsWith("w:") ? selected : "");
      setParam(url, "word", selected.startsWith("w:") ? selected.replace(/^w:/, "") : "");
      setParam(url, "gq", P.state.query.trim());
      window.history.replaceState(window.history.state, "", url.href);
    } catch {}
  }

  function normalizeNoteGraph(data) {
    const nodes = Array.isArray(data?.nodes) ? data.nodes : [];
    const links = Array.isArray(data?.links) ? data.links : [];
    return {
      nodes: nodes.map((node) => ({
        ...node,
        kind: node.kind || "note",
        category: node.category || node.section?.split("/")[0] || "notes",
        categoryLabel: node.categoryLabel || node.section || node.category || "",
        categoryLabelI18n: node.categoryLabelI18n || node.sectionI18n || null,
      })),
      links: links.map((link) => ({ ...link })),
      categories: Array.isArray(data?.categories) ? data.categories : [],
    };
  }

  function normalizeWordGraph(data) {
    const graph = data?.graph || data;
    const nodes = Array.isArray(graph?.nodes) ? graph.nodes : [];
    const links = Array.isArray(graph?.links) ? graph.links : [];
    return { nodes: nodes.map((n) => ({ ...n })), links: links.map((l) => ({ ...l })), categories: Array.isArray(graph?.categories) ? graph.categories : [] };
  }

  function mergeGraphs(noteGraph, wordGraph) {
    const nodes = [];
    const nodeById = new Map();
    const addNode = (node) => {
      if (!node?.id || nodeById.has(node.id)) return;
      const copy = { ...node };
      nodeById.set(copy.id, copy);
      nodes.push(copy);
    };
    // Notes from note graph first (canonical ids/paths)
    for (const node of noteGraph.nodes) addNode({ ...node, kind: "note" });
    // Word graph contains note stubs (n:id) and word nodes (w:word)
    for (const node of wordGraph.nodes) {
      if (node.kind === "word" || String(node.id).startsWith("w:")) {
        addNode({ ...node, kind: "word", category: "word" });
      } else {
        // note stub - merge into existing note if present
        const id = String(node.id).startsWith("n:") ? node.id.slice(2) : node.id;
        const existing = nodeById.get(id) || nodeById.get(node.id);
        if (existing) {
          existing.degree = Math.max(existing.degree || 0, node.degree || 0);
        } else {
          addNode({ ...node, id, kind: "note" });
        }
      }
    }

    const linkKeys = new Set();
    const links = [];
    const addLink = (link) => {
      let source = String(link.source || "");
      let target = String(link.target || "");
      // normalize word-graph note ids n:slug -> slug
      if (source.startsWith("n:") && nodeById.has(source.slice(2))) source = source.slice(2);
      if (target.startsWith("n:") && nodeById.has(target.slice(2))) target = target.slice(2);
      if (!nodeById.has(source) || !nodeById.has(target) || source === target) return;
      const kind = link.kind || "reference";
      const key = source < target ? `${source}\u0000${target}\u0000${kind}` : `${target}\u0000${source}\u0000${kind}`;
      if (linkKeys.has(key)) return;
      linkKeys.add(key);
      links.push({ ...link, source, target, kind });
    };
    for (const link of noteGraph.links) addLink(link);
    for (const link of wordGraph.links) addLink(link);

    const degree = new Map();
    for (const n of nodes) degree.set(n.id, 0);
    for (const l of links) { degree.set(l.source, (degree.get(l.source)||0)+1); degree.set(l.target, (degree.get(l.target)||0)+1); }
    for (const n of nodes) n.degree = degree.get(n.id) || 0;

    const cats = new Map();
    for (const c of noteGraph.categories || []) cats.set(c.id, c);
    if (!cats.has("word")) {
      cats.set("word", { id: "word", label: P.t("wordCategory"), labelI18n: { ru: "Слова", en: "Words", et: "Sõnad", de: "Wörter", myv: "Валт" } });
    }
    return { nodes, links, categories: [...cats.values()] };
  }

  async function fetchData() {
    if (P.els.status) P.els.status.textContent = P.t("loading");
    P.setLoading?.(P.t("loading"), "", 12);
    const early = window.__zqwyGraphDataPromise;
    window.__zqwyGraphDataPromise = null;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 15000);
    try {
      const fetchJson = async (url) => {
        const r = await fetch(url, { cache: "no-cache", signal: controller.signal });
        if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
        return r.json();
      };
      let noteData, wordData;
      if (early) {
        const first = await early;
        if (first?.__merged) {
          noteData = first.note;
          wordData = first.dict;
        } else if (first?.graph && Array.isArray(first?.words)) {
          wordData = first;
          noteData = await fetchJson(P.DATA_URL);
        } else {
          noteData = first;
          wordData = await fetchJson(P.WORD_DATA_URL);
        }
      } else {
        [noteData, wordData] = await Promise.all([fetchJson(P.DATA_URL), fetchJson(P.WORD_DATA_URL)]);
      }
      const noteGraph = normalizeNoteGraph(noteData);
      const wordGraph = normalizeWordGraph(wordData);
      const payload = mergeGraphs(noteGraph, wordGraph);
      if (!payload.nodes.length) throw new Error("bad graph data");
      P.state.graph = payload;
      P.state.allNodes = payload.nodes;
      P.state.nodeById = new Map(payload.nodes.map((node) => [node.id, node]));
      P.els.empty.hidden = payload.nodes.length > 0;
    } finally {
      window.clearTimeout(timer);
    }
  }

  function syncKindInputs() {
    const boxes = [
      ...(P.els.kinds?.querySelectorAll("input[type=checkbox]") || []),
      ...(document.querySelectorAll("#graphDisplayMenu input[type=checkbox], #graphNodeKinds input[type=checkbox]") || []),
    ];
    for (const input of boxes) {
      const group = input.dataset.group || "kind";
      const src = group === "nodeKind" ? P.settings.nodeKinds : P.settings.kinds;
      input.checked = src[input.value] !== false;
    }
  }

  function matchQuery(node, query) {
    if (!query) return true;
    return [
      P.nodeText(node, "title"),
      P.nodeText(node, "section"),
      P.nodeText(node, "categoryLabel"),
      P.nodeText(node, "excerpt"),
    ].join(" ").toLowerCase().includes(query);
  }

  function highlight() {
    P.state.engine?.setHighlight({
      selected: P.state.selected,
      hovered: P.state.hovered,
      walking: P.state.walking,
      matched: P.state.matched,
    });
  }

  function applyFilters() {
    const state = P.state;
    if (!state.graph || !state.engine) return;
    const nodes = state.allNodes.filter((node) => {
      if (P.settings.section && node.category !== P.settings.section) return false;
      if (node.kind && P.settings.nodeKinds[node.kind] === false) return false;
      return true;
    });
    const ids = new Set(nodes.map((node) => node.id));
    const links = state.graph.links.filter((link) =>
      P.settings.kinds[link.kind] !== false && ids.has(link.source) && ids.has(link.target));
    if (state.selected && !ids.has(state.selected)) state.selected = null;

    const query = state.query.trim().toLowerCase();
    state.matched = new Set(query ? nodes.filter((node) => matchQuery(node, query)).map((node) => node.id) : []);
    state.nodes = nodes;
    state.links = links;

    const signature = `${nodes.map((node) => node.id).join(",")}|${links
      .map((link) => `${link.source}>${link.target}:${link.kind}`).join(",")}`;
    if (signature !== state.signature) {
      state.signature = signature;
      state.engine.setData({
        // Engines read `title` directly for labels; give them the active
        // locale while keeping RU ids/paths untouched for navigation.
        nodes: nodes.map((node) => ({ ...node, title: P.nodeText(node, "title") })),
        links,
        allNodes: state.allNodes,
        categories: state.graph.categories || [],
      });
    }
    highlight();
    P.renderDetails();
    P.updateStatus?.();
    P.updateActions();
  }

  // Import one engine module while the JSON is still arriving. Dynamic imports
  // are cached by URL, so selectEngine() below reuses this in-flight module.
  function warmEngine(id) {
    const meta = availableEngines().find((engine) => engine.id === id);
    if (!meta) return Promise.resolve();
    return withTimeout(Promise.resolve().then(() => meta.load()), 15000, `Engine load timed out: ${meta.id}`)
      .catch((error) => { disableEngine(meta.id, error); });
  }

  // The graph is interactive already: bring in the remaining engine modules
  // one at a time, strictly during idle time. Disabled engines are never touched.
  function prefetchEngines() {
    if (!P.state.owner) return;
    const queue = availableEngines()
      .filter((engine) => engine.id !== P.settings.engine && !prefetched.has(engine.id));
    const loadNext = () => {
      if (!P.state.owner || !queue.length) return;
      const meta = queue.shift();
      prefetched.add(meta.id);
      void warmEngine(meta.id);
      schedule(loadNext);
    };
    const schedule = (callback) => {
      if (window.requestIdleCallback) window.requestIdleCallback(callback, { timeout: 2500 });
      else window.setTimeout(callback, 1400);
    };
    schedule(loadNext);
  }

  async function selectEngine(id) {
    if (!P.state.owner || !availableEngines().some((engine) => engine.id === id)) return false;
    if (P.settings.engine === id && P.state.engine) return true;
    const sequence = ++P.engineSeq;
    stopWalk();
    P.state.engine?.destroy();
    P.state.engine = null;
    P.state.signature = "";
    P.els.host.replaceChildren();
    if (P.els.status) P.els.status.textContent = P.t("loadingEngine");
    P.setLoading?.(P.t("loadingEngine"), P.t(`engine.${id}`), 52);

    try {
      const meta = P.ENGINES.find((engine) => engine.id === id);
      const module = await withTimeout(Promise.resolve().then(() => meta.load()), 15000, `Engine load timed out: ${id}`);
      if (sequence !== P.engineSeq || !P.state.owner) return false;
      const reducedMotion = prefersReducedMotion();
      const engine = await withTimeout(Promise.resolve().then(() => module.createEngine({
        host: P.els.host,
        palette: readPalette(),
        categories: P.state.graph?.categories || [],
        reducedMotion,
        callbacks: {
          onSelect: (nodeId) => P.setSelection(nodeId),
          onHover: (nodeId, point) => {
            P.state.hovered = nodeId || null;
            P.showTooltip(nodeId, point);
            highlight();
          },
          onActivate: (nodeId) => P.openNote(nodeId),
          onLoadProgress: (info = {}) => {
            const label = info.file
              ? P.t("loadingScript", { file: info.file })
              : P.t("loadingEngine");
            const fraction = (info.index || 0) / Math.max(1, info.total || 1);
            P.setLoading?.(label, P.t(`engine.${id}`), 52 + Math.round(38 * fraction));
          },
        },
        vendorBase: P.VENDOR_BASE,
      })), 15000, `Engine initialization timed out: ${id}`);
      if (sequence !== P.engineSeq || !P.state.owner) { engine.destroy?.(); return false; }
      P.state.engine = engine;
      P.settings.engine = id;
      engine.start?.();
      engine.setPaused?.(P.settings.paused);
      applyFilters();
      if (P.state.pendingFocus) {
        engine.focus?.(P.state.pendingFocus);
        P.state.pendingFocus = null;
      }
      window.setTimeout(() => {
        if (sequence === P.engineSeq && !P.state.selected && !P.state.walking) engine.fit?.();
      }, reducedMotion ? 0 : 900);
      P.renderEngines();
      P.updateStatus?.();
      P.hideLoading?.();
      prefetched.add(id);
      prefetchEngines();
      saveSettings();
      syncUrl();
      return true;
    } catch (error) {
      console.error("Graph engine error:", error);
      disableEngine(id, error);
      // Try d3 first, then the canvas fallback; never retry the failed engine.
      const fallback = [DEFAULT_ENGINE, FALLBACK_ENGINE].find((candidate) =>
        candidate !== id && availableEngines().some((engine) => engine.id === candidate));
      if (fallback && P.state.owner) {
        P.settings.engine = fallback;
        return selectEngine(fallback);
      }
      if (P.els.status) P.els.status.textContent = P.t("error");
      P.showLoadingError?.(error.message);
      return false;
    }
  }

  function setSelection(id, options = {}) {
    const nodeId = id && P.state.nodeById.has(id) ? id : null;
    if (!options.keepWalk) stopWalk();
    P.state.selected = nodeId;
    if (nodeId && options.focus) P.state.engine?.focus?.(nodeId);
    highlight();
    P.renderDetails();
    P.updateStatus?.();
    P.showTooltip(null, null);
    syncUrl();
  }

  P.openNote = (id) => {
    const node = P.state.nodeById.get(id);
    if (!node) return;
    const link = document.createElement("a");
    if (node.kind === "word" || node.id.startsWith("w:")) {
      const url = new URL("modules/wiki/dictionary/", P.SITE_ROOT);
      url.searchParams.set("word", node.id.replace(/^w:/, ""));
      link.href = url.href;
    } else if (node.path) {
      link.href = new URL(node.path, P.SITE_ROOT).href;
    } else return;
    document.body.append(link);
    link.click();
    link.remove();
  };

  function stopWalk() {
    if (P.timers.walk) { window.clearInterval(P.timers.walk); P.timers.walk = 0; }
    if (P.state.walking) {
      P.state.walking = null;
      highlight();
    }
    P.updateActions();
    P.updateStatus?.();
  }

  function walkStep() {
    const state = P.state;
    if (!state.nodes.length) { stopWalk(); return; }
    const current = state.walking;
    const neighbours = state.links
      .filter((link) => link.source === current || link.target === current)
      .map((link) => (link.source === current ? link.target : link.source));
    const next = neighbours.length
      ? neighbours[Math.floor(Math.random() * neighbours.length)]
      : state.nodes[Math.floor(Math.random() * state.nodes.length)].id;
    state.walking = next;
    state.selected = next;
    // focus() now glides the camera; the card cross-fades its contents so a
    // stroll reads as one continuous movement rather than a series of jumps.
    state.engine?.focus?.(next);
    highlight();
    P.renderDetails({ switching: true });
    P.updateStatus?.();
    P.updateActions();
    syncUrl();
  }

  function toggleWalk() {
    if (P.timers.walk) { stopWalk(); return; }
    if (!P.state.nodes.length) return;
    const start = P.state.selected && P.state.nodeById.has(P.state.selected)
      ? P.state.selected
      : P.state.nodes[Math.floor(Math.random() * P.state.nodes.length)].id;
    P.state.walking = start;
    P.state.selected = start;
    P.state.engine?.focus?.(start);
    highlight();
    P.renderDetails();
    P.updateStatus?.();
    P.updateActions();
    // Give the camera glide and the card cross-fade time to settle before the
    // next neighbour takes over.
    P.timers.walk = window.setInterval(walkStep, 2200);
  }

  function reset() {
    stopWalk();
    P.settings.section = "";
    P.settings.paused = false;
    for (const kind of kindIds()) P.settings.kinds[kind] = true;
    for (const kind of ["note", "word"]) P.settings.nodeKinds[kind] = true;
    P.state.query = "";
    P.state.selected = null;
    P.state.hovered = null;
    if (P.els.search) P.els.search.value = "";
    P.syncSearch?.();
    P.state.engine?.setPaused?.(false);
    P.state.engine?.reheat?.();
    renderSectionsSafe();
    syncKindInputs();
    applyFilters();
    P.showTooltip(null, null);
    P.state.engine?.fit?.();
    saveSettings();
    syncUrl();
  }
  function renderSectionsSafe() { P.renderSections?.(); }

  function retry() {
    destroy();
    P.state.graph = null;
    P.state.allNodes = [];
    P.state.nodeById = new Map();
    P.state.nodes = [];
    P.state.links = [];
    P.state.matched = new Set();
    P.state.signature = "";
    P.state.query = "";
    P.state.selected = null;
    P.state.hovered = null;
    if (P.els.search) P.els.search.value = "";
    P.syncSearch?.();
    if (P.els.empty) P.els.empty.hidden = true;
    P.init();
  }

  function toggleDetails() {
    const panel = P.els.details;
    if (!panel) return;
    const open = !panel.hidden && !panel.classList.contains("is-closing");
    if (open) { P.setSelection(null); return; }
    const id = P.state.selected || P.state.nodes[0]?.id;
    if (id) P.setSelection(id, { focus: true });
  }

  function toggleFullscreen() {
    const stage = P.els.stage;
    if (!stage?.requestFullscreen || !document.exitFullscreen) {
      if (P.els.status) P.els.status.textContent = P.t("fullscreenUnsupported");
      return;
    }
    if (document.fullscreenElement === stage) {
      const rect = stage.getBoundingClientRect();
      P.state.fsExitRect = P.state.fsEnterRect || null;
      stage.classList.add("is-fullscreen-exiting");
      stage.style.position = "fixed";
      stage.style.left = rect.left + "px";
      stage.style.top = rect.top + "px";
      stage.style.width = rect.width + "px";
      stage.style.height = rect.height + "px";
      stage.style.zIndex = "9999";
      stage.style.margin = "0";
      void document.exitFullscreen().catch(() => {}).finally(() => {
        const target = P.state.fsExitRect;
        if (!target) {
          stage.classList.remove("is-fullscreen-exiting");
          stage.removeAttribute("style");
          return;
        }
        stage.getBoundingClientRect();
        stage.style.transition = "left .32s cubic-bezier(.22,1,.36,1), top .32s cubic-bezier(.22,1,.36,1), width .32s cubic-bezier(.22,1,.36,1), height .32s cubic-bezier(.22,1,.36,1), border-radius .32s ease";
        stage.style.left = target.left + "px";
        stage.style.top = target.top + "px";
        stage.style.width = target.width + "px";
        stage.style.height = target.height + "px";
        stage.style.borderRadius = "var(--radius)";
        const done = () => {
          stage.classList.remove("is-fullscreen-exiting", "is-fullscreen");
          stage.removeAttribute("style");
          P.state.engine?.resize?.();
        };
        stage.addEventListener("transitionend", done, { once: true });
        setTimeout(done, 360);
      });
      return;
    }
    P.state.fsEnterRect = stage.getBoundingClientRect();
    void stage.requestFullscreen().catch(() => {
      if (P.els.status) P.els.status.textContent = P.t("fullscreenUnsupported");
    });
  }

  function bindPageEvents() {
    if (!P.els.actions || P.els.actions.dataset.bound === "1") return;
    P.els.actions.dataset.bound = "1";

    P.els.actions.addEventListener("click", (event) => {
      const button = event.target.closest("[data-action]");
      if (!button) return;
      const action = button.dataset.action;
      if (action === "fit") P.state.engine?.fit?.();
      else if (action === "motion") {
        P.settings.paused = !P.settings.paused;
        P.state.engine?.setPaused?.(P.settings.paused);
        P.updateActions();
        saveSettings();
      } else if (action === "walk") toggleWalk();
      else if (action === "reset") reset();
      else if (action === "details") toggleDetails();
      else if (action === "fullscreen") toggleFullscreen();
    });

    const lock = P.els.bookmarksLock;
    lock?.addEventListener("click", () => {
      const expanded = P.els.actions.classList.toggle("is-expanded");
      const key = expanded ? "unpinControls" : "pinControls";
      lock.setAttribute("aria-pressed", String(expanded));
      lock.classList.toggle("is-active", expanded);
      lock.dataset.i18nTitle = key;
      lock.dataset.i18nAriaLabel = key;
      lock.title = P.t(key);
      lock.setAttribute("aria-label", lock.title);
    });

    const onKindChange = (event) => {
      const input = event.target.closest("input[type=checkbox]");
      if (!input) return;
      const group = input.dataset.group || "kind";
      const target = group === "nodeKind" ? P.settings.nodeKinds : P.settings.kinds;
      target[input.value] = input.checked;
      // Keep at least one node type visible on the mixed graph.
      if (group === "nodeKind" && !P.settings.nodeKinds.note && !P.settings.nodeKinds.word) {
        target[input.value] = true;
        input.checked = true;
      }
      applyFilters();
      P.syncDisplaySelect?.();
      saveSettings();
    };
    P.els.kinds?.addEventListener("change", onKindChange);
    document.getElementById("graphDisplayMenu")?.addEventListener("change", onKindChange);
    document.getElementById("graphNodeKinds")?.addEventListener("change", onKindChange);
    P.els.section?.addEventListener("change", (event) => {
      P.settings.section = event.target.value || "";
      applyFilters();
      P.state.engine?.fit?.();
      saveSettings();
      syncUrl();
    });
    P.els.search?.addEventListener("input", (event) => {
      P.syncSearch?.();
      if (P.timers.search) window.clearTimeout(P.timers.search);
      const value = event.target.value;
      P.timers.search = window.setTimeout(() => {
        P.state.query = value;
        applyFilters();
        syncUrl();
      }, 140);
    });
    P.els.detailsClose?.addEventListener("click", () => P.setSelection(null));
    P.els.stageExit?.addEventListener("click", () => toggleFullscreen());
    P.els.loadingRetry?.addEventListener("click", () => P.retry?.());
  }

  function bindGlobalEvents() {
    if (P.listenersBound) return;
    P.listenersBound = true;

    document.addEventListener("keydown", (event) => {
      if (!P.state.owner) return;
      const target = event.target;
      const typing = target instanceof Element
        && (target.matches("input, textarea, select") || target.isContentEditable);
      if (event.key === "/" && !typing) {
        event.preventDefault();
        P.openSearch?.();
        P.els.search?.focus();
        return;
      }
      if (event.key === "Escape" && !typing) {
        // Let the browser handle fullscreen exit on the first Escape press.
        if (!document.fullscreenElement) P.setSelection(null);
        return;
      }
      if (typing || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === " ") {
        const button = P.els.actions?.querySelector('[data-action="motion"]');
        button?.click();
        event.preventDefault();
      } else if (event.key.toLowerCase() === "f") {
        P.state.engine?.fit?.();
      }
    });

    window.addEventListener("zqwy:pagechange", (event) => {
      const path = String(event.detail?.path || window.location.pathname).replace(/\/index\.html$/, "/");
      if (/\/wiki\/(graph|dictionary\/graph)\/?$/.test(path)) P.init();
      else P.destroy();
    });

    window.addEventListener("zqwy:languagechange", () => {
      if (!P.state.owner) return;
      P.renderEngines();
      P.renderSections();
      P.renderDetails();
      // Engine labels are baked into setData(); force one rebuild so nodes
      // and tooltips pick up translated titles.
      P.state.signature = "";
      applyFilters();
      P.updateActions();
      P.updateStatus?.();
    });

    document.addEventListener("fullscreenchange", () => {
      if (!P.state.owner) return;
      const fs = Boolean(P.els.stage) && document.fullscreenElement === P.els.stage;
      if (fs) {
        P.els.stage?.classList.add("is-fullscreen");
        P.els.stage?.classList.remove("is-fullscreen-anim", "is-fullscreen-exiting");
        void P.els.stage?.offsetWidth;
        P.els.stage?.classList.add("is-fullscreen-anim");
      } else if (!P.els.stage?.classList.contains("is-fullscreen-exiting")) {
        P.els.stage?.classList.remove("is-fullscreen", "is-fullscreen-anim");
      }
      P.updateActions();
      if (fs) setTimeout(() => P.state.engine?.fit?.(), 40);
      else setTimeout(() => P.state.engine?.resize?.(), 40);
    });

    P.themeObserver = new MutationObserver(() => {
      if (P.state.owner && P.state.engine) P.state.engine.refreshTheme?.(readPalette());
    });
    P.themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  }
  P.bindGlobalEvents = bindGlobalEvents;

  async function init() {
    if (!isGraphPage() || !P.bindGraphElements()) return;
    syncMode();
    P.decorateActions?.();
    if (P.state.owner || P.state.starting) return;
    P.state.starting = true;
    P.state.owner = true;
    loadSettings();
    applyUrl();
    applyPendingEngine();
    // The dropdown must exist before any network or module work: with a cold
    // cache the data request used to delay the engine choice until reload.
    P.renderEngines?.();
    if (P.els.empty) P.els.empty.hidden = true;
    // Bind controls before loading: the retry button must work even when the
    // very first data request fails.
    bindPageEvents();
    try {
      // Data and exactly one engine module travel in parallel; neither waits
      // for the other. Other engines are prefetched later, during idle time.
      const jobs = [];
      if (!P.state.graph) jobs.push(fetchData());
      jobs.push(warmEngine(P.settings.engine));
      await Promise.all(jobs);
      // A preload may have disabled the selected engine while data arrived.
      if (!availableEngines().some((engine) => engine.id === P.settings.engine)) {
        P.settings.engine = preferredEngine();
      }
      P.setLoading?.(P.t("preparing"), P.t(`engine.${P.settings.engine}`), 46);
      P.renderEngines();
      P.renderSections();
      syncKindInputs();
      const ready = await selectEngine(P.settings.engine);
      if (!ready) throw new Error("engine not ready");
      P.hideLoading?.();
    } catch (error) {
      console.error("Graph data error:", error);
      if (P.els.status) P.els.status.textContent = P.t("error");
      if (P.els.empty) P.els.empty.hidden = false;
      P.showLoadingError?.(error.message);
    } finally {
      P.state.starting = false;
    }
  }

  function destroy() {
    if (!P.state.owner) return;
    stopWalk();
    if (P.timers.search) { window.clearTimeout(P.timers.search); P.timers.search = 0; }
    P.state.engine?.destroy?.();
    if (document.fullscreenElement === P.els.stage) void document.exitFullscreen();
    P.state.engine = null;
    P.state.signature = "";
    P.state.owner = false;
    P.engineSeq += 1;
    P.showTooltip(null, null);
  }
}

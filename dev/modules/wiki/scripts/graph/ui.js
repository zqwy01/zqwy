/* DOM rendering for the graph page. Engines never touch these controls. */
import { svgEl, categoryColors, readPalette } from "./shared.js";

export function install(P) {
  let engineDocBound = false;
  let sectionDocBound = false;

  let detailsCloseTimer = 0;
  let detailsSwitchTimer = 0;
  let renderedDetailsId = null;
  Object.assign(P, {
    bindGraphElements, bindEngineSelect, renderEngines, renderSections, renderDetails,
    hideDetails, showTooltip, updateActions, decorateActions,
    setLoading, hideLoading, showLoadingError, openSearch, closeSearch, syncSearch, syncDisplaySelect,
  });

  function bindGraphElements() {
    const ids = {
      engines: "graphEngines", kinds: "graphKinds", search: "graphSearch",
      searchWrap: "graphStageSearch", searchToggle: "graphSearchToggle",
      engineWrap: "graphStageEngine", engineToggle: "graphEngineToggle", enginePopover: "graphEnginePopover",
      filterWrap: "graphStageFilter", filterToggle: "graphFilterToggle", filterPopover: "graphFilterPopover",
      section: "graphSection", actions: "graphActions", host: "graphHost",
      stage: "graphStage", stageExit: "graphStageExit", tooltip: "graphTooltip", empty: "graphEmpty",
      bookmarksLock: "graphBookmarksLock",
      details: "graphDetails", detailsBody: "graphDetailsBody",
      detailsClose: "graphDetailsClose", detailsOpen: "graphDetailsOpen",
      sectionSelect: "graphSectionSelect", sectionTrigger: "graphSectionTrigger",
      sectionMenu: "graphSectionMenu", sectionFilter: "graphSectionFilter",
      sectionOptions: "graphSectionOptions", sectionEmpty: "graphSectionEmpty",
      sectionValue: "graphSectionValue",
      loading: "graphLoading", loadingTitle: "graphLoadingTitle",
      loadingDetail: "graphLoadingDetail", loadingFill: "graphLoadingFill",
      loadingRetry: "graphLoadingRetry",
    };
    const els = {};
    for (const [key, id] of Object.entries(ids)) els[key] = document.getElementById(id);
    if (!els.host || !els.engines || !els.actions) return false;
    P.els = els;
    bindEngineSelect();
    bindSectionSelect();
    bindSearch();
    bindStageControls();
    bindDisplaySelect();
    syncDisplaySelect();
    return true;
  }

  function finishPopoverClose(popover) {
    if (!popover || !popover.classList.contains("is-closing")) return;
    popover.classList.remove("is-closing");
    popover.hidden = true;
    popover.style.opacity = "";
    popover.style.transform = "";
    popover.style.transition = "";
  }

  function closeStagePopovers(except = null, { immediate = false } = {}) {
    for (const [wrap, popover, toggle] of [
      [P.els.engineWrap, P.els.enginePopover, P.els.engineToggle],
      [P.els.filterWrap, P.els.filterPopover, P.els.filterToggle],
    ]) {
      if (!wrap || !popover || !toggle || wrap === except) continue;
      wrap.classList.remove("is-open");
      toggle.setAttribute("aria-expanded", "false");
      if (popover.hidden) {
        popover.classList.remove("is-opening", "is-closing");
        continue;
      }
      if (immediate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        popover.classList.remove("is-opening", "is-closing");
        popover.hidden = true;
        continue;
      }
      popover.classList.remove("is-opening");
      popover.style.opacity = "";
      popover.style.transform = "";
      popover.style.transition = "";
      // Force reflow so transition runs from the visible state.
      void popover.offsetWidth;
      popover.classList.add("is-closing");
      const onEnd = (event) => {
        if (event.target !== popover || event.propertyName !== "opacity") return;
        popover.removeEventListener("transitionend", onEnd);
        finishPopoverClose(popover);
      };
      popover.removeEventListener("transitionend", popover._closeHandler);
      popover._closeHandler = onEnd;
      popover.addEventListener("transitionend", onEnd);
      clearTimeout(popover._closeTimer);
      popover._closeTimer = setTimeout(() => finishPopoverClose(popover), 280);
    }
  }

  function bindStageControls() {
    const pairs = [
      [P.els.engineWrap, P.els.engineToggle, P.els.enginePopover],
      [P.els.filterWrap, P.els.filterToggle, P.els.filterPopover],
    ];
    for (const [wrap, toggle, popover] of pairs) {
      if (!wrap || !toggle || !popover || wrap.dataset.bound === "1") continue;
      wrap.dataset.bound = "1";
      toggle.addEventListener("click", (event) => {
        event.stopPropagation();
        const open = !popover.hidden && !popover.classList.contains("is-closing");
        closeStagePopovers(open ? null : wrap);
        if (open) {
          closeStagePopovers();
          return;
        }
        clearTimeout(popover._closeTimer);
        popover.removeEventListener("transitionend", popover._closeHandler);
        popover.classList.remove("is-closing", "is-opening");
        popover.hidden = false;
        // Set initial state, then let CSS transition animate to visible.
        popover.style.opacity = "0";
        popover.style.transform = "translateY(10px) scale(.985)";
        popover.style.transition = "none";
        requestAnimationFrame(() => {
          popover.style.transition = "";
          popover.style.opacity = "";
          popover.style.transform = "";
        });
        wrap.classList.add("is-open");
        toggle.setAttribute("aria-expanded", "true");
        if (wrap === P.els.engineWrap) {
          const menu = P.els.engines?.querySelector(".graph-engine-select-menu");
          const trigger = P.els.engines?.querySelector(".graph-engine-select-trigger");
          if (menu) { menu.hidden = false; menu.style.position = "static"; menu.style.maxHeight = "none"; menu.style.width = "100%"; menu.style.height = "100%"; menu.style.overflow = "auto"; }
          if (trigger) { trigger.setAttribute("aria-expanded", "true"); trigger.style.display = "none"; }
        }
        if (wrap === P.els.filterWrap) {
          closeSectionMenu();
        }
      });
      popover.addEventListener("click", (event) => event.stopPropagation());
    }
    if (!P.stageControlsDocBound) {
      P.stageControlsDocBound = true;
      document.addEventListener("click", (event) => {
        if (P.els.engineWrap?.contains(event.target) || P.els.filterWrap?.contains(event.target)) return;
        closeStagePopovers();
      });
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") closeStagePopovers();
      });
    }
  }

  function syncSearch() {
    const wrap = P.els.searchWrap;
    const input = P.els.search;
    if (!wrap || !input) return;
    const open = wrap.classList.contains("is-open") || !!input.value.trim() || document.activeElement === input;
    wrap.classList.toggle("is-open", open);
    P.els.searchToggle?.setAttribute("aria-expanded", String(open));
  }

  function openSearch() {
    const wrap = P.els.searchWrap;
    if (!wrap) return;
    wrap.classList.add("is-open");
    P.els.searchToggle?.setAttribute("aria-expanded", "true");
  }

  function closeSearch() {
    const wrap = P.els.searchWrap;
    const input = P.els.search;
    if (!wrap || !input) return;
    if (input.value.trim() || document.activeElement === input) return;
    wrap.classList.remove("is-open");
    P.els.searchToggle?.setAttribute("aria-expanded", "false");
  }

  function bindSearch() {
    const wrap = P.els.searchWrap;
    const input = P.els.search;
    const toggle = P.els.searchToggle;
    if (!wrap || !input || !toggle || wrap.dataset.bound === "1") return;
    wrap.dataset.bound = "1";
    toggle.addEventListener("click", () => {
      const open = wrap.classList.contains("is-open");
      if (open && !input.value.trim()) {
        wrap.classList.remove("is-open");
        toggle.setAttribute("aria-expanded", "false");
        return;
      }
      openSearch();
      input.focus();
    });
    input.addEventListener("focus", openSearch);
    input.addEventListener("blur", () => window.setTimeout(syncSearch, 0));
    input.addEventListener("input", syncSearch);
    syncSearch();
  }

  function engineIcon(id) {
    const icon = svgEl("svg", {
      class: "graph-engine-icon",
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": 1.7,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
    });
    for (const [tag, attrs] of (P.ENGINE_ICONS?.[id] || [])) icon.append(svgEl(tag, attrs));
    return icon;
  }

  function closeEngineMenu() {
    const root = P.els.engines;
    const trigger = root?.querySelector(".graph-engine-select-trigger");
    const menu = root?.querySelector(".graph-engine-select-menu");
    if (!trigger || !menu) return;
    if (root.closest(".graph-stage-popover")) return;
    menu.hidden = true;
    resetPopup(menu);
    trigger.setAttribute("aria-expanded", "false");
  }

  // Both pickers now sit below the graph, so their menus are pinned to the
  // viewport and open towards whichever side has room. Only `list` scrolls for
  // the section picker; the engine menu scrolls as a whole.
  function resetPopup(menu) {
    menu.style.removeProperty("left");
    menu.style.removeProperty("width");
    menu.style.removeProperty("top");
    menu.style.removeProperty("bottom");
    menu.style.removeProperty("max-height");
    menu.style.removeProperty("position");
    menu.classList.remove("is-upward");
    delete menu.dataset.nudged;
  }

  function placePopup(menu, trigger, list) {
    if (!menu || !trigger || menu.hidden) return;
    resetPopup(menu);
    if (list) list.style.removeProperty("max-height");

    const inStagePopover = Boolean(menu.closest(".graph-stage-popover"));
    if (inStagePopover) {
      // Inside stage popover: let CSS handle positioning and full-height layout.
      if (list) { list.style.maxHeight = "min(56vh, 420px)"; }
      else {
        menu.style.position = "static";
        menu.style.maxHeight = "none";
        menu.style.width = "100%";
        menu.style.height = "100%";
        menu.style.overflow = "auto";
      }
      return;
    }

    let rect = trigger.getBoundingClientRect();
    const below = Math.max(0, window.innerHeight - rect.bottom - 12);
    const above = Math.max(0, rect.top - 12);
    const offscreen = rect.top < 12 || rect.bottom > window.innerHeight - 12;
    if ((offscreen || Math.max(below, above) < 160) && !menu.dataset.nudged) {
      menu.dataset.nudged = "1";
      trigger.scrollIntoView({ block: "center", behavior: "auto" });
      placePopup(menu, trigger, list);
      return;
    }

    const downward = below >= 160 || below >= above;
    const room = Math.min(list ? 520 : 420, downward ? below : above);
    const chrome = list ? Math.max(0, menu.offsetHeight - list.offsetHeight) : 0;
    if (list) list.style.maxHeight = `${Math.round(Math.max(96, room - chrome))}px`;
    else menu.style.maxHeight = `${Math.round(room)}px`;

    rect = trigger.getBoundingClientRect();
    menu.style.position = "fixed";
    menu.style.left = `${Math.round(rect.left)}px`;
    menu.style.width = `${Math.round(rect.width)}px`;
    if (downward) {
      menu.style.top = `${Math.round(rect.bottom + 6)}px`;
      menu.style.bottom = "auto";
    } else {
      menu.style.top = "auto";
      menu.style.bottom = `${Math.round(window.innerHeight - rect.top + 6)}px`;
      menu.classList.add("is-upward");
    }
  }

  // Native <select> options cannot render SVG, so this is a small listbox with
  // the same icon set and full keyboard support.
  function bindEngineSelect() {
    const root = P.els.engines;
    if (!root || root.dataset.bound === "1") return;
    // Stop the inline cold-start handlers; the full listbox takes over.
    window.__zqwyGraphBootstrap?.abort?.();
    root.dataset.bound = "1";

    root.addEventListener("click", (event) => {
      if (!event.target.closest(".graph-engine-select-trigger")) return;
      const menu = root.querySelector(".graph-engine-select-menu");
      const trigger = root.querySelector(".graph-engine-select-trigger");
      if (!menu || !trigger) return;
      if (root.closest(".graph-stage-popover")) {
        menu.hidden = false;
        menu.style.position = "static";
        menu.style.width = "100%";
        trigger.style.display = "none";
        return;
      }
      const open = menu.hidden;
      menu.hidden = !open;
      trigger.setAttribute("aria-expanded", String(open));
      if (open) {
        placePopup(menu, trigger);
        (menu.querySelector('[aria-selected="true"]') || menu.querySelector(".graph-engine-option"))?.focus();
      }
    });

    root.addEventListener("keydown", (event) => {
      const menu = root.querySelector(".graph-engine-select-menu");
      const trigger = root.querySelector(".graph-engine-select-trigger");
      if (!menu || !trigger) return;
      const options = [...menu.querySelectorAll(".graph-engine-option")];
      const selected = () => options.find((option) => option.getAttribute("aria-selected") === "true") || options[0];

      if (event.key === "Escape") {
        if (!menu.hidden) { closeEngineMenu(); trigger.focus(); }
        return;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        if (menu.hidden) {
          menu.hidden = false;
          trigger.setAttribute("aria-expanded", "true");
          placePopup(menu, trigger);
          selected()?.focus();
          return;
        }
        const current = options.indexOf(document.activeElement);
        const step = event.key === "ArrowDown" ? 1 : -1;
        options[Math.max(0, Math.min(options.length - 1, current + step))]?.focus();
        return;
      }
      if (event.key === "Enter" || event.key === " ") {
        if (!menu.hidden && document.activeElement?.classList.contains("graph-engine-option")) {
          event.preventDefault();
          document.activeElement.click();
        } else if (document.activeElement === trigger) {
          event.preventDefault();
          menu.hidden = false;
          trigger.setAttribute("aria-expanded", "true");
          placePopup(menu, trigger);
          selected()?.focus();
        }
      }
    });

    // One document listener for the lifetime of the page; it always checks the
    // current elements, so SPA navigation does not leave stale listeners.
    if (!engineDocBound) {
      engineDocBound = true;
      document.addEventListener("click", (event) => {
        if (P.els.engines && !P.els.engines.contains(event.target)) closeEngineMenu();
      });
      window.addEventListener("resize", () => {
        const menu = P.els.engines?.querySelector(".graph-engine-select-menu");
        const trigger = P.els.engines?.querySelector(".graph-engine-select-trigger");
        if (menu && !menu.hidden) placePopup(menu, trigger);
      }, { passive: true });
      window.addEventListener("scroll", (event) => {
        const menu = P.els.engines?.querySelector(".graph-engine-select-menu");
        if (!menu || menu.hidden || menu.contains(event.target)) return;
        placePopup(menu, P.els.engines?.querySelector(".graph-engine-select-trigger"));
      }, { passive: true, capture: true });
    }
  }

  // The section filter is a styled listbox too: it can search inside the
  // sections and shows how many notes each one contains. The hidden <select>
  // stays the source of truth, so the page controller needs no changes.
  function closeSectionMenu() {
    const menu = P.els.sectionMenu;
    const trigger = P.els.sectionTrigger;
    if (!menu || !trigger) return;
    menu.hidden = true;
    resetPopup(menu);
    if (P.els.sectionOptions) P.els.sectionOptions.style.removeProperty("max-height");
    trigger.setAttribute("aria-expanded", "false");
    if (P.els.sectionFilter) P.els.sectionFilter.value = "";
    if (P.els.sectionEmpty) P.els.sectionEmpty.hidden = true;
    menu.querySelectorAll(".graph-section-option").forEach((option) => { option.hidden = false; });
  }

  // The section picker sits below the scene now, so its list opens downwards
  // by default. Only the options scroll; the search field stays in place.
  function positionSectionMenu() {
    placePopup(P.els.sectionMenu, P.els.sectionTrigger, P.els.sectionOptions);
  }

  function visibleSectionOptions() {
    return [...(P.els.sectionOptions?.querySelectorAll(".graph-section-option") || [])]
      .filter((option) => !option.hidden);
  }

  function filterSectionOptions() {
    const query = (P.els.sectionFilter?.value || "").trim().toLowerCase();
    const options = [...(P.els.sectionOptions?.querySelectorAll(".graph-section-option") || [])];
    let visible = 0;
    for (const option of options) {
      const label = String(option.dataset.label || option.textContent || "").toLowerCase();
      option.hidden = Boolean(query) && !label.includes(query);
      if (!option.hidden) visible += 1;
    }
    if (P.els.sectionEmpty) P.els.sectionEmpty.hidden = visible > 0;
  }

  function chooseSection(value) {
    const select = P.els.section;
    if (!select) return;
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
    updateSectionValue();
    closeSectionMenu();
    P.els.sectionTrigger?.focus();
  }

  function bindSectionSelect() {
    const trigger = P.els.sectionTrigger;
    const menu = P.els.sectionMenu;
    if (!trigger || !menu || trigger.dataset.bound === "1") return;
    trigger.dataset.bound = "1";

    trigger.addEventListener("click", () => {
      const open = menu.hidden;
      menu.hidden = !open;
      trigger.setAttribute("aria-expanded", String(open));
      if (open) {
        filterSectionOptions();
        if (P.els.sectionOptions) P.els.sectionOptions.scrollTop = 0;
        positionSectionMenu();
        P.els.sectionFilter?.focus();
      }
    });

    trigger.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        menu.hidden = false;
        trigger.setAttribute("aria-expanded", "true");
        filterSectionOptions();
        if (P.els.sectionOptions) P.els.sectionOptions.scrollTop = 0;
        positionSectionMenu();
        P.els.sectionFilter?.focus();
      } else if (event.key === "Escape") {
        closeSectionMenu();
      }
    });

    P.els.sectionFilter?.addEventListener("input", () => {
      filterSectionOptions();
      if (P.els.sectionOptions) P.els.sectionOptions.scrollTop = 0;
      positionSectionMenu();
    });
    P.els.sectionFilter?.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        visibleSectionOptions()[0]?.focus();
      } else if (event.key === "Enter") {
        const first = visibleSectionOptions()[0];
        if (first) { event.preventDefault(); chooseSection(first.dataset.value); }
      } else if (event.key === "Escape") {
        closeSectionMenu();
        trigger.focus();
      }
    });

    P.els.sectionOptions?.addEventListener("keydown", (event) => {
      const options = visibleSectionOptions();
      const current = options.indexOf(document.activeElement);
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        options[Math.max(0, Math.min(options.length - 1, current + step))]?.focus();
      } else if (event.key === "Enter" || event.key === " ") {
        const option = event.target.closest?.(".graph-section-option");
        if (option) { event.preventDefault(); chooseSection(option.dataset.value); }
      } else if (event.key === "Escape") {
        closeSectionMenu();
        trigger.focus();
      }
    });

    if (!sectionDocBound) {
      sectionDocBound = true;
      document.addEventListener("click", (event) => {
        if (P.els.sectionSelect && !P.els.sectionSelect.contains(event.target)) closeSectionMenu();
      });
      window.addEventListener("resize", () => positionSectionMenu(), { passive: true });
      // Scrolling the option list must not reposition (and thus resize) the
      // list mid-gesture; only page/viewport scrolling needs a refresh.
      window.addEventListener("scroll", (event) => {
        if (P.els.sectionMenu && (event.target === P.els.sectionMenu
          || P.els.sectionMenu.contains(event.target))) return;
        positionSectionMenu();
      }, { passive: true, capture: true });
    }
  }

  function updateSectionValue() {
    const select = P.els.section;
    const value = P.els.sectionValue;
    if (!select || !value) return;
    const option = [...select.options].find((item) => item.value === select.value);
    const label = option?.textContent || P.t("allSections");
    value.textContent = label;
    P.els.sectionTrigger?.setAttribute("aria-label", `${P.t("graphFilter")}: ${label}`);
    const dot = P.els.sectionSelect?.querySelector(".graph-section-select-dot");
    if (dot) {
      const selected = [...(P.els.sectionOptions?.querySelectorAll(".graph-section-option") || [])]
        .find((item) => item.dataset.value === select.value);
      dot.style.setProperty("--kind-color", selected?.style.getPropertyValue("--kind-color") || "var(--muted)");
    }
  }

  function renderEngines() {
    const root = P.els.engines;
    if (!root) return;
    const trigger = root.querySelector(".graph-engine-select-trigger");
    const menu = root.querySelector(".graph-engine-select-menu");
    if (!trigger || !menu) return;
    const engines = P.availableEngines?.() || P.ENGINES;
    const active = engines.find((meta) => meta.id === P.settings.engine) || engines[0];
    const label = active ? P.t(`engine.${active.id}`) : P.t("noEngines");
    const iconHost = trigger.querySelector(".graph-engine-select-icon");
    if (iconHost) {
      iconHost.replaceChildren();
      if (active) iconHost.append(engineIcon(active.id));
    }
    const value = trigger.querySelector(".graph-engine-select-value");
    if (value) value.textContent = label;
    trigger.setAttribute("aria-label", `${P.t("graphEngines")}: ${label}`);
    root.dataset.engine = active?.id || "";

    menu.replaceChildren();
    for (const meta of engines) {
      const option = document.createElement("div");
      option.className = "graph-engine-option";
      option.setAttribute("role", "option");
      option.dataset.engine = meta.id;
      option.setAttribute("aria-selected", String(meta.id === P.settings.engine));
      option.tabIndex = -1;
      option.append(engineIcon(meta.id));
      const body = document.createElement("span");
      body.className = "graph-engine-option-body";
      const text = document.createElement("span");
      text.className = "graph-engine-option-label";
      text.textContent = P.t(`engine.${meta.id}`);
      const desc = document.createElement("span");
      desc.className = "graph-engine-option-desc";
      desc.textContent = P.t(`engineDesc.${meta.id}`);
      body.append(text, desc);
      option.append(body);
      if (meta.id === P.settings.engine) {
        const check = document.createElement("span");
        check.className = "graph-engine-option-check";
        check.setAttribute("aria-hidden", "true");
        check.textContent = "✓";
        option.append(check);
      }
      option.addEventListener("click", () => {
        closeEngineMenu();
        // A deliberate choice clears a previous auto-disable notice; a new
        // failure puts it straight back via disableEngine().
        P.state.notice = "";
        P.selectEngine?.(meta.id);
      });
      menu.append(option);
    }
    const inPopover = Boolean(root.closest(".graph-stage-popover"));
    if (inPopover) {
      menu.hidden = false;
      trigger.style.display = "none";
      trigger.setAttribute("aria-expanded", "true");
      menu.style.position = "static";
      menu.style.maxHeight = "none";
      menu.style.width = "100%";
      menu.style.height = "100%";
      menu.style.overflow = "auto";
      menu.style.minHeight = "0";
    } else {
      closeEngineMenu();
    }
  }

  function actionIcon(button, key) {
    let icon = button.querySelector(".graph-action-icon");
    if (!icon) {
      icon = svgEl("svg", {
        class: "graph-action-icon",
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": 1.7,
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        "aria-hidden": "true",
      });
      button.prepend(icon);
    }
    icon.replaceChildren();
    for (const [tag, attrs] of (P.ACTION_ICONS?.[key] || [])) {
      icon.append(svgEl(tag, attrs));
    }
  }



  // Buttons are icon-only; updateActions() supplies icons and translated
  // title/aria-label text after every state or language change.
  function decorateActions() {
    P.updateActions?.();
  }


  function syncDisplaySelect() {
    const group = document.getElementById("graphDisplayGroup");
    if (group) group.hidden = !P.state?.allNodes?.some((n) => n.kind === "word");
    const value = document.getElementById("graphDisplayValue");
    const menu = document.getElementById("graphDisplayMenu");
    if (!menu) return;
    const labels = [];
    menu.querySelectorAll("input[type=checkbox]").forEach((input) => {
      const checked = P.settings?.nodeKinds?.[input.value] !== false;
      input.checked = checked;
      if (checked) labels.push(input.parentElement?.textContent?.trim() || input.value);
    });
    if (value) value.textContent = labels.join(", ") || "—";
    const trigger = document.getElementById("graphDisplayTrigger");
    trigger?.setAttribute("aria-label", `${P.t("graphDisplay")}: ${labels.join(", ") || "—"}`);
  }

  function bindDisplaySelect() {
    const trigger = document.getElementById("graphDisplayTrigger");
    const menu = document.getElementById("graphDisplayMenu");
    const wrap = document.getElementById("graphDisplaySelect");
    if (!trigger || !menu || !wrap || trigger.dataset.bound === "1") return;
    trigger.dataset.bound = "1";
    const close = () => { menu.hidden = true; trigger.setAttribute("aria-expanded", "false"); wrap.classList.remove("is-open"); };
    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      const open = menu.hidden;
      document.querySelectorAll(".graph-display-menu:not([hidden])").forEach((m) => { if (m !== menu) { m.hidden = true; m.closest(".graph-display-select")?.classList.remove("is-open"); m.closest(".graph-display-select")?.querySelector(".graph-display-trigger")?.setAttribute("aria-expanded","false"); } });
      menu.hidden = !open;
      trigger.setAttribute("aria-expanded", String(open));
      wrap.classList.toggle("is-open", open);
    });
    menu.addEventListener("change", () => syncDisplaySelect());
    document.addEventListener("click", (e) => { if (!wrap.contains(e.target)) close(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  }
  function renderSections() {
    const select = P.els.section;
    syncDisplaySelect();
    if (!select) return;
    const current = P.settings.section;
    select.replaceChildren();
    const all = document.createElement("option");
    all.value = "";
    all.textContent = P.t("allSections");
    select.append(all);
    const lang = document.documentElement.lang;
    const categories = [...(P.state.graph?.categories || [])]
      .sort((a, b) => P.categoryText(a).localeCompare(P.categoryText(b), lang));
    const counts = new Map();
    for (const node of P.state.allNodes) {
      counts.set(node.category, (counts.get(node.category) || 0) + 1);
    }
    const colors = categoryColors(categories, readPalette());
    for (const category of categories) {
      const option = document.createElement("option");
      option.value = category.id;
      option.textContent = P.categoryText(category);
      select.append(option);
    }
    select.value = categories.some((category) => category.id === current) ? current : "";
    P.settings.section = select.value;

    renderSectionMenu(categories, counts, colors);
  }

  function renderSectionMenu(categories, counts, colors) {
    const box = P.els.sectionOptions;
    if (!box) return;
    const entries = [
      { id: "", label: P.t("allSections"), color: "", count: P.state.allNodes.length },
      ...categories.map((category) => ({
        id: category.id,
        label: P.categoryText(category),
        color: colors.get(category.id) || "",
        count: counts.get(category.id) || 0,
      })),
    ];
    box.replaceChildren();
    for (const entry of entries) {
      const option = document.createElement("div");
      option.className = "graph-section-option";
      option.setAttribute("role", "option");
      option.dataset.value = entry.id;
      option.dataset.label = entry.label;
      option.tabIndex = -1;
      option.setAttribute("aria-selected", String(entry.id === P.settings.section));
      const dot = document.createElement("span");
      dot.className = "graph-section-option-dot";
      dot.setAttribute("aria-hidden", "true");
      if (entry.color) dot.style.setProperty("--kind-color", entry.color);
      const label = document.createElement("span");
      label.className = "graph-section-option-label";
      label.textContent = entry.label;
      const count = document.createElement("span");
      count.className = "graph-section-option-count";
      count.textContent = String(entry.count);
      option.append(dot, label, count);
      option.addEventListener("click", () => chooseSection(entry.id));
      box.append(option);
    }
    if (P.els.sectionFilter) P.els.sectionFilter.placeholder = P.t("sectionFilterPlaceholder");
    if (P.els.sectionEmpty) P.els.sectionEmpty.textContent = P.t("sectionFilterEmpty");
    closeSectionMenu();
    updateSectionValue();
  }

  // Closing is animated too: keep the content in place while the card slides
  // out, then hide it. A quick re-open cancels the pending hide.
  function hideDetails() {
    const panel = P.els.details;
    if (!panel || panel.hidden || panel.classList.contains("is-closing")) return;
    window.clearTimeout(detailsCloseTimer);
    window.clearTimeout(detailsSwitchTimer);
    panel.classList.remove("is-opening", "is-switching", "is-switch-out", "is-switch-in");
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      panel.hidden = true;
      P.els.detailsBody?.replaceChildren();
      renderedDetailsId = null;
      P.updateActions?.();
      return;
    }
    panel.classList.add("is-closing");
    detailsCloseTimer = window.setTimeout(() => {
      panel.hidden = true;
      panel.classList.remove("is-closing");
      if (P.els.detailsBody && !P.state.selected) P.els.detailsBody.replaceChildren();
      if (!P.state.selected) renderedDetailsId = null;
      P.updateActions?.();
    }, 220);
  }

  function fillDetails(node) {
    const body = P.els.detailsBody;
    const panel = P.els.details;
    if (!panel || !body || !node) return;
    panel.scrollTop = 0;
    panel.setAttribute("aria-label", P.nodeText(node, "title"));
    body.replaceChildren();

    const title = document.createElement("h2");
    title.textContent = P.nodeText(node, "title");
    const meta = document.createElement("p");
    meta.className = "graph-detail-meta";
    const detail = node.kind === "word"
      ? `${node.noteCount || 0} ${P.t("notesCount")} · ${node.count || 0} ${P.t("occurrencesCount")}`
      : (node.date || "—");
    meta.textContent = `${P.nodeText(node, "categoryLabel", P.t("general"))} · ${detail} · ${node.degree} ${P.t("links")}`;
    const excerpt = document.createElement("p");
    excerpt.className = "graph-detail-excerpt";
    excerpt.textContent = P.nodeText(node, "excerpt");

    const openLink = P.els.detailsOpen;
    if (openLink) {
      const isWord = node.kind === "word";
      if (isWord) {
        const url = new URL("modules/wiki/dictionary/", P.SITE_ROOT);
        url.searchParams.set("word", node.id.replace(/^w:/, ""));
        openLink.href = url.href;
      } else {
        openLink.href = new URL(node.path, P.SITE_ROOT).href;
      }
      const label = P.t(isWord ? "openWord" : "open");
      openLink.setAttribute("aria-label", label);
      openLink.title = label;
      let text = openLink.querySelector(".graph-details-open-text");
      if (!text) {
        text = document.createElement("span");
        text.className = "graph-details-open-text";
        openLink.append(text);
      }
      text.textContent = label;
    }

    const heading = document.createElement("h3");
    heading.textContent = P.t(node.kind === "word" ? "relatedWords" : "neighbours");
    const list = document.createElement("ul");
    list.className = "graph-neighbour-list";
    const neighbours = (P.state.graph?.links || [])
      .filter((link) => link.source === node.id || link.target === node.id)
      .map((link) => ({ link, id: link.source === node.id ? link.target : link.source }))
      .filter(({ id }) => P.state.nodeById.has(id));

    if (!neighbours.length) {
      const empty = document.createElement("li");
      empty.className = "graph-muted";
      empty.textContent = P.t("noNeighbours");
      list.append(empty);
    }
    for (const { link, id } of neighbours) {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = P.nodeText(P.state.nodeById.get(id), "title");
      const kind = document.createElement("span");
      kind.className = "graph-neighbour-kind";
      kind.textContent = P.t(link.kind);
      button.append(kind);
      button.addEventListener("click", () => P.setSelection?.(id, { focus: true }));
      item.append(button);
      list.append(item);
    }
    body.append(title, meta, excerpt, heading, list);
    renderedDetailsId = node.id;
  }

  function renderDetails(options = {}) {
    const panel = P.els.details;
    const body = P.els.detailsBody;
    if (!panel || !body) return;
    const node = P.state.nodeById.get(P.state.selected);
    if (!node) { hideDetails(); return; }

    window.clearTimeout(detailsCloseTimer);
    window.clearTimeout(detailsSwitchTimer);
    panel.classList.remove("is-closing");
    const alreadyOpen = !panel.hidden && renderedDetailsId;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    // During a walk the card is already on screen: cross-fade its contents
    // instead of replaying the whole entrance animation on every note.
    if (alreadyOpen && renderedDetailsId !== node.id && options.switching !== false && !reduced) {
      panel.classList.remove("is-opening", "is-switch-in");
      panel.classList.add("is-switching", "is-switch-out");
      detailsSwitchTimer = window.setTimeout(() => {
        panel.classList.remove("is-switch-out");
        fillDetails(node);
        panel.classList.add("is-switch-in");
        P.updateActions?.();
        detailsSwitchTimer = window.setTimeout(() => {
          panel.classList.remove("is-switching", "is-switch-in");
        }, 260);
      }, 130);
      return;
    }

    panel.hidden = false;
    panel.classList.remove("is-switching", "is-switch-out", "is-switch-in", "is-opening");
    fillDetails(node);
    void panel.offsetWidth;
    panel.classList.add("is-opening");
    P.updateActions?.();
  }

  function setLoading(title, detail = "", progress = 8) {
    const box = P.els.loading;
    if (!box) return;
    box.hidden = false;
    box.classList.remove("is-error");
    if (P.els.loadingTitle) P.els.loadingTitle.textContent = title;
    if (P.els.loadingDetail) P.els.loadingDetail.textContent = detail || "";
    if (P.els.loadingFill) {
      const value = Math.max(2, Math.min(100, Number(progress) || 0));
      P.els.loadingFill.style.width = `${value}%`;
    }
    if (P.els.loadingRetry) P.els.loadingRetry.hidden = true;
  }

  function hideLoading() {
    const box = P.els.loading;
    if (!box) return;
    box.hidden = true;
    box.classList.remove("is-error");
  }

  function showLoadingError(message) {
    const box = P.els.loading;
    if (!box) return;
    box.hidden = false;
    box.classList.add("is-error");
    if (P.els.loadingTitle) P.els.loadingTitle.textContent = P.t("errorTitle");
    if (P.els.loadingDetail) {
      const hint = P.t("errorHint");
      P.els.loadingDetail.textContent = message ? `${hint} · ${message}` : hint;
    }
    if (P.els.loadingFill) P.els.loadingFill.style.width = "100%";
    if (P.els.loadingRetry) {
      P.els.loadingRetry.textContent = P.t("retry");
      P.els.loadingRetry.hidden = false;
    }
  }

  function showTooltip(id, point) {
    const tooltip = P.els.tooltip;
    if (!tooltip) return;
    const node = id ? P.state.nodeById.get(id) : null;
    if (!node || !point) { tooltip.hidden = true; return; }
    tooltip.replaceChildren();
    const title = document.createElement("strong");
    title.textContent = P.nodeText(node, "title");
    const meta = document.createElement("small");
    meta.textContent = `${P.nodeText(node, "categoryLabel")} · ${node.degree} ${P.t("links")}`;
    tooltip.append(title, meta);
    tooltip.hidden = false;
    const width = P.els.stage?.clientWidth || 800;
    const height = P.els.stage?.clientHeight || 600;
    tooltip.style.left = `${Math.max(110, Math.min(width - 110, point.x))}px`;
    tooltip.style.top = `${Math.max(46, Math.min(height - 12, point.y))}px`;
  }

  function updateStatus() {}


  function updateActions() {
    if (P.els.loadingRetry) P.els.loadingRetry.textContent = P.t("retry");
    if (!P.els.actions) return;
    const fullscreen = Boolean(P.els.stage) && document.fullscreenElement === P.els.stage;
    if (P.els.stageExit) {
      P.els.stageExit.title = P.t("exitFullscreen");
      P.els.stageExit.setAttribute("aria-label", P.t("exitFullscreen"));
    }
    const paused = Boolean(P.settings.paused);
    const walking = Boolean(P.state.walking);
    const detailsOpen = Boolean(P.els.details)
      && !P.els.details.hidden
      && !P.els.details.classList.contains("is-closing");
    const labels = {
      fit: P.t("fit"),
      motion: P.t(paused ? "motion" : "pause"),
      walk: P.t(walking ? "stopWalk" : "walk"),
      reset: P.t("reset"),
      details: P.t(detailsOpen ? "hideDetails" : "details"),
      fullscreen: P.t(fullscreen ? "exitFullscreen" : "fullscreen"),
    };
    const icons = {
      fit: "fit",
      motion: paused ? "motion" : "pause",
      walk: walking ? "stopWalk" : "walk",
      reset: "reset",
      details: "details",
      fullscreen: fullscreen ? "exitFullscreen" : "fullscreen",
    };
    const active = { motion: paused, walk: walking, details: detailsOpen, fullscreen };
    for (const button of P.els.actions.querySelectorAll("[data-action]")) {
      const action = button.dataset.action;
      if (!(action in labels)) continue;
      actionIcon(button, icons[action]);
      button.title = labels[action];
      button.setAttribute("aria-label", labels[action]);
      button.dataset.active = String(Boolean(active[action]));
      if (action in active) button.setAttribute("aria-pressed", String(Boolean(active[action])));
    }
  }
}

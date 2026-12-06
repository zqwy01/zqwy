/* menu/i18n.js — модуль скрипта menu.js. */
import { prefersReducedMotion } from "../motion.js";

export function install(P) {
  Object.assign(P, { t, translateStatic, applyLanguage });

  const TEXT_SELECTOR = "[data-i18n], [data-i18n-html]";
  const ATTRIBUTES = ["placeholder", "title", "aria-label", "content", "alt"];
  const ATTRIBUTE_SELECTOR = ATTRIBUTES.map((attr) => `[data-i18n-${attr}]`).join(", ");

  // Short labels flip like an airport split-flap board. Longer copy (hints,
  // paragraphs, whole note bodies) settles in with a light blur-rise instead,
  // so it never turns into noisy scrambling. Above this limit the text is
  // replaced instantly: animating a huge translated article costs more than
  // it adds.
  const FLIP_MAX_LENGTH = 40;
  const ANIMATE_MAX_LENGTH = 600;
  const FLIP_OUT_MS = 90;
  const FLIP_IN_MS = 130;
  const SOFT_MS = 240;
  const STAGGER_MS = 7;
  const STAGGER_MAX_MS = 150;

  function t(key, vars) {
    const value = P.I18N[P.language]?.[key] ?? P.I18N.ru[key] ?? key;
    if (!vars) return value;
    return value.replace(/\{(\w+)\}/g, (match, name) =>
      Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match);
  }

  // Attributes (placeholder, aria-label, title…) are never faded: in
  // particular the search input must keep its box visible while only its
  // placeholder wording changes. <input> cannot animate a placeholder anyway.
  function translateAttributes() {
    document.querySelectorAll(ATTRIBUTE_SELECTOR).forEach((el) => {
      for (const attr of ATTRIBUTES) {
        const key = el.getAttribute(`data-i18n-${attr}`);
        if (key) el.setAttribute(attr, P.t(key));
      }
    });
  }

  function translateChrome() {
    P.els.suggestions?.setAttribute("aria-label", P.t("suggestions"));
    if (P.els.logo && P.els.hasMenu) {
      P.els.logo.setAttribute("aria-label", P.t(P.els.menu.classList.contains("is-open") ? "menuClose" : "menuOpen"));
    }
    // Keep music-search mode labels/placeholders in sync with language.
    P.syncSearchModeUI?.();
    // Expose the site translator to modules with their own context (music page).
    window.zqwyT = P.t;
  }

  // Markup translated on every language change (and after an SPA page swap).
  // This is the instant path: animated switches use writeEntry() instead, so
  // an old run cannot leave both a class and stale text behind.
  function translateStatic() {
    finishLanguageAnimation(false);
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const value = P.t(el.dataset.i18n);
      if (value) el.textContent = value;
    });
    document.querySelectorAll("[data-i18n-html]").forEach((el) => {
      const key = el.getAttribute("data-i18n-html");
      if (key) el.innerHTML = P.t(key);
    });
    translateAttributes();
    translateChrome();
  }

  function writeEntry(entry) {
    if (entry.html) entry.el.innerHTML = entry.next;
    else entry.el.textContent = entry.next;
  }

  function isAnimatable(el) {
    if (!el.isConnected || el.closest("[hidden]")) return false;
    // Collapsed catalog sections are clipped, not display:none. Leave their
    // labels alone and write the new wording instantly for when they open.
    if (el.closest(".collapsible-panel:not(.is-open)")) return false;
    if (el.getClientRects().length === 0) return false;
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  // Split the translated text nodes into what is visible enough to animate and
  // what should be replaced at once. Hidden menu sections are updated
  // immediately so they are already correct when the user opens them.
  function collectLanguageNodes() {
    const animated = [];
    const instant = [];

    document.querySelectorAll(TEXT_SELECTOR).forEach((el) => {
      const htmlKey = el.getAttribute("data-i18n-html");
      const textKey = el.getAttribute("data-i18n");
      const key = htmlKey || textKey;
      if (!key) return;

      const entry = { el, html: Boolean(htmlKey), next: P.t(key) };
      if (!entry.next) return;

      if (!isAnimatable(el) || entry.next.length > ANIMATE_MAX_LENGTH) {
        instant.push(entry);
        return;
      }
      // data-i18n-html is markup, not plain text: never flip it.
      if (!entry.html && el.textContent === entry.next) return;

      animated.push({
        ...entry,
        animations: [],
        delay: 0,
        flip: false,
        swapped: false,
      });
    });

    return { animated, instant };
  }

  function orderByPosition(records) {
    const positions = new Map();
    records.forEach((record) => positions.set(record.el, record.el.getBoundingClientRect()));
    records.sort((a, b) => {
      const ra = positions.get(a.el);
      const rb = positions.get(b.el);
      return ra.top - rb.top || ra.left - rb.left;
    });
    records.forEach((record, index) => {
      record.delay = Math.min(index * STAGGER_MS, STAGGER_MAX_MS);
    });
  }

  function prepareFlip(el) {
    const style = window.getComputedStyle(el);
    // Don't hijack elements that already own a transform.
    if (style.transform !== "none" || style.display === "contents") return false;
    el.classList.add("zqwy-lang-flip");
    // Non-replaced inline boxes ignore transforms; make this one transformable
    // only for the duration of the flip, then restore its inline flow.
    if (style.display === "inline") el.classList.add("zqwy-lang-flip-inline");
    return true;
  }

  function canFlip(el, entry) {
    if (entry.html || el.children.length) return false;
    if (entry.next.length > FLIP_MAX_LENGTH) return false;
    if (el.textContent.length > FLIP_MAX_LENGTH) return false;
    // Multi-line labels read badly when rotated around their centre line.
    return el.getBoundingClientRect().height <= 48;
  }

  function cleanRecord(record) {
    record.el.classList.remove("zqwy-lang-flip", "zqwy-lang-flip-inline", "zqwy-lang-soft");
    record.el.removeAttribute("aria-busy");
  }

  function settleRecord(record, run) {
    record.animations.forEach((animation) => {
      try { animation.cancel(); } catch {}
    });
    record.animations.length = 0;
    cleanRecord(record);

    run.pending -= 1;
    if (run.pending <= 0 && P.langRun === run) {
      P.langRun = null;
      document.documentElement.classList.remove("zqwy-lang-changing");
    }
  }

  // If the Web Animations API refuses a frame (or an animation is cancelled
  // unexpectedly), keep the newest wording and clean the element instead of
  // leaving it half-flipped forever.
  function failRecord(record, run) {
    if (run !== P.langRun) return;
    if (!record.swapped) {
      writeEntry(record);
      record.swapped = true;
    }
    settleRecord(record, run);
  }

  // Cancel the current run. `commitTarget` keeps the target language of the
  // interrupted run, so a quick second click continues from a consistent text
  // instead of leaving half-flipped labels in the previous wording.
  function finishLanguageAnimation(commitTarget) {
    const run = P.langRun;
    if (!run) {
      document.documentElement.classList.remove("zqwy-lang-changing");
      return;
    }
    P.langRun = null;
    for (const record of run.records) {
      record.animations.forEach((animation) => {
        try { animation.cancel(); } catch {}
      });
      record.animations.length = 0;
      if (commitTarget) writeEntry(record);
      cleanRecord(record);
    }
    document.documentElement.classList.remove("zqwy-lang-changing");
  }

  function animateRecord(record, run) {
    const el = record.el;
    el.setAttribute("aria-busy", "true");

    if (!record.flip) {
      writeEntry(record);
      record.swapped = true;
      let animation;
      try {
        animation = el.animate([
          { opacity: 0.35, filter: "blur(4px)", transform: "translateY(3px)" },
          { opacity: 1, filter: "blur(0px)", transform: "translateY(0px)" },
        ], {
          duration: SOFT_MS,
          delay: record.delay,
          easing: "cubic-bezier(.2,.8,.2,1)",
          fill: "both",
        });
      } catch {
        failRecord(record, run);
        return;
      }
      record.animations.push(animation);
      animation.finished.then(() => {
        if (run !== P.langRun) return;
        settleRecord(record, run);
      }, () => failRecord(record, run));
      return;
    }

    let out;
    try {
      out = el.animate([
        { transform: "perspective(520px) rotateX(0deg)" },
        { transform: "perspective(520px) rotateX(90deg)" },
      ], {
        duration: FLIP_OUT_MS,
        delay: record.delay,
        easing: "cubic-bezier(.4,0,1,1)",
        fill: "forwards",
      });
    } catch {
      failRecord(record, run);
      return;
    }
    record.animations.push(out);
    out.finished.then(() => {
      if (run !== P.langRun) return;
      // At 90° the label is edge-on, so the wording swap is invisible and the
      // board appears to flip straight into the new language.
      writeEntry(record);
      record.swapped = true;
      let back;
      try {
        back = el.animate([
          { transform: "perspective(520px) rotateX(-90deg)" },
          { transform: "perspective(520px) rotateX(0deg)" },
        ], {
          duration: FLIP_IN_MS,
          easing: "cubic-bezier(0,0,.2,1)",
          fill: "both",
        });
      } catch {
        failRecord(record, run);
        return;
      }
      record.animations.push(back);
      return back.finished.then(() => {
        if (run !== P.langRun) return;
        settleRecord(record, run);
      }, () => failRecord(record, run));
    }, () => failRecord(record, run));
  }

  function applyLanguage(next, animate = false) {
    const resolved = P.LANGUAGES.includes(next) ? next : "ru";
    // Complete an interrupted switch in its own target language before the
    // newest choice starts, and clear any leftover animation classes.
    finishLanguageAnimation(true);

    P.language = resolved; // keep t() and aria labels in sync immediately
    document.documentElement.lang = resolved;

    const reduceMotion = prefersReducedMotion();
    const canAnimate = animate
      && !reduceMotion
      && typeof Element !== "undefined"
      && typeof Element.prototype.animate === "function";
    const { animated, instant } = collectLanguageNodes();

    // Attributes/placeholders update immediately, without hiding the field.
    translateAttributes();
    translateChrome();

    if (!canAnimate || !animated.length) {
      instant.forEach(writeEntry);
      animated.forEach(writeEntry);
      P.updateSearchLayout();
      P.loadBuildInfo();
      window.dispatchEvent(new CustomEvent("zqwy:languagechange", { detail: { language: resolved } }));
      return;
    }

    instant.forEach(writeEntry);
    orderByPosition(animated);

    const run = { records: animated, pending: animated.length };
    P.langRun = run;
    for (const record of animated) {
      record.flip = canFlip(record.el, record) && prepareFlip(record.el);
      if (!record.flip) record.el.classList.add("zqwy-lang-soft");
      animateRecord(record, run);
    }

    P.updateSearchLayout();
    P.loadBuildInfo();
    // Other modules (player, graph, dictionary…) translate their own text; let
    // them update at the same moment the cascade starts.
    window.dispatchEvent(new CustomEvent("zqwy:languagechange", { detail: { language: resolved } }));
  }
}

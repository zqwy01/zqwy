/* transition/navigation.js — модуль скрипта transition.js. */
export function install(P) {
  Object.assign(P, { navigate });


  async function navigate(href, options = {}) {
    const push = options.push === true;
    if (P.navigating) return;
    P.navigating = true;

    let url;
    try { url = new URL(href, window.location.href); } catch { P.navigating = false; return; }

    // A request or an asset preload that never settles used to leave
    // `page-leaving` (opacity: 0) and the loader on screen forever, after which
    // every further search was ignored by `if (P.navigating) return`.
    const controller = new AbortController();
    let watchdog = 0;
    let timedOut = false;
    watchdog = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
      P.root.classList.remove("page-leaving");
      window.location.assign(url.href);
    }, 15000);
    const stopWatchdog = () => {
      if (watchdog) window.clearTimeout(watchdog);
      watchdog = 0;
    };

    let loaderTimer = 0;
    let loaderShown = false;
    let returnMenuOpened = false;
    loaderTimer = window.setTimeout(() => {
      loaderShown = true;
      P.showLoader();
    }, P.loaderDelay);

    // The incoming motion was left on the previous page after a navigation;
    // drop it so the leave animation wins for the outgoing DOM.
    document.querySelector(P.CONTENT)?.classList.remove("page-entering");

    P.root.classList.add("page-leaving");
    void document.body.offsetWidth; // let Firefox start the leaving animation
    if (P.leaveMs) await P.sleep(P.leaveMs);

    try {
      const response = await fetch(url.href, { cache: "no-store", signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const html = await response.text();
      const doc = new DOMParser().parseFromString(html, "text/html");
      const next = doc.querySelector(P.CONTENT);
      const current = document.querySelector(P.CONTENT);
      if (!next || !current) throw new Error("page-content not found");

      // Load the new page's stylesheet and scripts first. Only after every
      // asset has settled do we replace the DOM, so nothing ever renders
      // half-styled or without its event handlers.
      await P.preloadStyles(doc, url);
      await P.preloadScripts(doc, url);
      await P.waitForFonts();

      // Preserve the logo image element across swaps when it's the same asset.
      // Replacing it with a fresh <img> can cause a brief decode/paint flash
      // (visible when entering/leaving notes). Reusing the node keeps it shown.
      // Pin the absolute resolved URL: `pushState` below changes document.baseURI,
      // and the old node's relative `src` (./src/... on home, ../../../src/...
      // on notes) would otherwise resolve against the new page and 404.
      const curLogo = current.querySelector(".menu-open-image");
      const nextLogo = next.querySelector(".menu-open-image");
      if (curLogo && nextLogo) {
        const nextSrc = new URL(nextLogo.getAttribute("src") || "", url.href).href;
        if (curLogo.src && nextSrc && curLogo.src === nextSrc) {
          curLogo.src = nextSrc;
          nextLogo.replaceWith(curLogo);
        }
      }

      if (push) window.history.pushState({ zqwy: true, url: url.href }, "", url.href);

      document.title = doc.title || document.title;
      // The head stays in place during SPA navigation. Copy translation keys
      // from the incoming document so menu.js can re-translate the new title
      // and description after zqwy:pagechange.
      const incomingTitle = doc.querySelector("title");
      const currentTitle = document.querySelector("title");
      if (incomingTitle && currentTitle && incomingTitle.dataset.i18n) {
        currentTitle.setAttribute("data-i18n", incomingTitle.dataset.i18n);
      }
      const incomingMeta = doc.querySelector('meta[name="description"]');
      const currentMeta = document.querySelector('meta[name="description"]');
      if (incomingMeta && currentMeta && incomingMeta.dataset.i18nContent) {
        currentMeta.setAttribute("data-i18n-content", incomingMeta.dataset.i18nContent);
      }
      current.replaceWith(next);
      P.renderedUrl = url.href;
      P.root.classList.remove("page-leaving");
      window.scrollTo(0, 0);

      // Hide the loading cover before the normal entrance animation, otherwise
      // the new page fades in behind an opaque overlay and the motion is
      // invisible. On a `data-back` return the cover is kept for one more
      // moment: the catalog's reveal starts underneath it, and the fader then
      // crossfades into the opening catalog instead of a blank page.
      if (!options.openMenu) P.hideLoader();
      // Returning via logo: home content stays hidden (menu-returning) while the
      // catalog opens from the logo — no page-enter fade, to avoid a "double" animation.
      if (!options.openMenu) P.playPageEnter(next);
      window.dispatchEvent(new CustomEvent("zqwy:pagechange", {
        detail: { href: url.href, path: url.pathname, document: doc },
      }));

      // A `data-back` logo returns to the home page and opens its catalog.
      // menu.js still owns the open sequence; it receives this event after
      // `zqwy:pagechange` has refreshed its elements, in the same task, so the
      // catalog's normal reveal starts before the first paint. menu.js also
      // hides the incoming page content until the catalog covers it, which
      // prevents a frame of the closed home page showing through.
      if (options.openMenu) {
        window.dispatchEvent(new CustomEvent("zqwy:menuopen", {
          detail: { returning: true },
        }));
        returnMenuOpened = true;
        // Let menu-open styles paint before removing the loader, so the reveal
        // is visible underneath the fading cover (no flash of hidden content).
        requestAnimationFrame(() => {
          P.hideLoader();
          P.loaderActive = false;
        });
      }
    } catch (error) {
      if (timedOut) return;
      P.root.classList.remove("page-leaving");
      // Network failure or a malformed page: let the browser do a real load.
      window.location.assign(url.href);
    } finally {
      stopWatchdog();
      if (loaderTimer) window.clearTimeout(loaderTimer);
      if (loaderShown && !returnMenuOpened) P.hideLoader();
      P.root.classList.remove("page-leaving");
      if (!returnMenuOpened) P.loaderActive = false;
      P.navigating = false;
    }
  }}

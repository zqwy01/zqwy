/* transition/loader.js — модуль скрипта transition.js. */
export function install(P) {
  Object.assign(P, { ensureLoader, showLoader, hideLoader });


  function ensureLoader() {
    if (P.loader) return P.loader;
    const style = document.createElement("style");
    style.id = "zqwyPageLoaderStyle";
    style.textContent = P.LOADER_CSS;
    document.head.appendChild(style);

    P.loader = document.createElement("div");
    P.loader.className = "zqwy-page-loader";
    P.loader.id = "zqwyPageLoader";
    P.loader.setAttribute("aria-hidden", "true");
    P.loader.innerHTML =
      '<div class="zqwy-page-loader-card">' +
      '<span class="zqwy-page-loader-spinner" aria-hidden="true"></span>' +
      '<span class="zqwy-page-loader-text" data-i18n="loading">' +
      (window.zqwyT ? window.zqwyT("loading") : "Загрузка…") + "</span>" +
      "</div>";
    document.body.appendChild(P.loader);
    return P.loader;
  }

  function showLoader() {
    P.ensureLoader();
    // A new navigation wins over a pending hide from the previous one.
    if (P.loaderHideTimer) {
      window.clearTimeout(P.loaderHideTimer);
      P.loaderHideTimer = 0;
    }
    P.loaderActive = true;
    if (!P.loader.classList.contains("is-visible")) P.loaderShownAt = performance.now();
    P.loader.classList.add("is-visible");
  }

  function hideLoader() {
    if (P.initialLoaderTimer) {
      window.clearTimeout(P.initialLoaderTimer);
      P.initialLoaderTimer = 0;
    }
    P.loaderActive = false;
    if (!P.loader) return;

    // The page may be ready while the cover is still fading in. Hiding right
    // away cuts that fade to a barely visible frame, which looks like a
    // flicker during the return transition. Let the fade finish (or keep the
    // cover for its minimum) before removing it.
    if (P.loaderHideTimer) {
      window.clearTimeout(P.loaderHideTimer);
      P.loaderHideTimer = 0;
    }
    const elapsed = P.loaderShownAt ? performance.now() - P.loaderShownAt : Infinity;
    const remaining = P.LOADER_MIN_VISIBLE_MS - elapsed;
    if (remaining > 0) {
      P.loaderHideTimer = window.setTimeout(() => {
        P.loaderHideTimer = 0;
        P.loaderShownAt = 0;
        P.loader.classList.remove("is-visible");
      }, remaining);
      return;
    }
    P.loaderShownAt = 0;
    P.loader.classList.remove("is-visible");
  }}

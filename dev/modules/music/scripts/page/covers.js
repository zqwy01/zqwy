/* music/covers.js — модуль скрипта music.js. */
export function install(P) {
  Object.assign(P, { ensureLightbox, coverNode, openCover, closeCover, coverIsOpen, copyCoverLink });


  function ensureLightbox() {
    if (document.getElementById("coverLightbox") || !document.body) return;
    document.body.insertAdjacentHTML("beforeend", `
<div class="cover-lightbox" id="coverLightbox" hidden role="dialog" aria-modal="true" aria-label="${P.t("musicCoverAlt")}" data-i18n-aria-label="musicCoverAlt">
  <button class="cover-lightbox-backdrop" type="button" data-cover-close aria-label="${P.t("musicCloseCover")}" data-i18n-aria-label="musicCloseCover"></button>
  <div class="cover-lightbox-frame">
    <img id="coverLightboxImg" alt="" hidden>
    <span class="cover-lightbox-letter" id="coverLightboxLetter" aria-hidden="true">♪</span>
    <div class="cover-lightbox-meta">
      <p class="cover-lightbox-caption" id="coverLightboxCaption"></p>
      <button class="cover-lightbox-copy" id="coverLightboxCopy" type="button" data-cover-copy hidden aria-label="${P.t("musicCopyReleaseLink")}" data-i18n-aria-label="musicCopyReleaseLink" title="${P.t("musicCopyReleaseLink")}" data-i18n-title="musicCopyReleaseLink">
        <svg class="cover-lightbox-copy-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M16 1H4a2 2 0 0 0-2 2v14h2V3h12V1zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm0 16H8V7h11v14z"/></svg>
        <svg class="cover-lightbox-copy-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>
      </button>
      <span class="cover-lightbox-copy-status" id="coverLightboxCopyStatus" aria-live="polite"></span>
    </div>
    <button class="cover-lightbox-close" id="coverLightboxClose" type="button" data-cover-close aria-label="${P.t("musicCloseCover")}" data-i18n-aria-label="musicCloseCover">×</button>
  </div>
</div>`);
  }

  function resetCoverCopy(button) {
    if (!button) return;
    if (P.lightboxCopyTimer) {
      window.clearTimeout(P.lightboxCopyTimer);
      P.lightboxCopyTimer = 0;
    }
    button.classList.remove("is-copied");
    button.setAttribute("aria-label", P.t("musicCopyReleaseLink"));
    button.setAttribute("title", P.t("musicCopyReleaseLink"));
    if (P.ui.lightboxCopyStatus) P.ui.lightboxCopyStatus.textContent = "";
  }

  function releaseLink(albumId) {
    // Always build an absolute, shareable URL. Drop the current query string:
    // a release link only needs the catalog page and its release hash.
    const url = new URL(window.location.href);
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
      resetCoverCopy(button);
      button.classList.add("is-copied");
      const done = P.t("musicCopyReleaseLinkDone");
      button.setAttribute("aria-label", done);
      button.setAttribute("title", done);
      if (P.ui.lightboxCopyStatus) P.ui.lightboxCopyStatus.textContent = done;
      P.lightboxCopyTimer = window.setTimeout(() => resetCoverCopy(button), 1800);
    });
  }

  function coverNode(album, image, letter) {
    if (!image || !letter) return;
    const fallbackLetter = album && album.title
      ? album.title.replace(/^!/, "").charAt(0) || "♪"
      : "♪";
    if (album && album.cover) {
      // A missing file must never leave an empty hole: fall back to the letter.
      image.onload = () => { image.hidden = false; letter.hidden = true; };
      image.onerror = () => {
        image.hidden = true;
        letter.hidden = false;
        letter.textContent = fallbackLetter;
      };
      image.src = P.assetUrl(album.cover);
      image.hidden = false;
      letter.hidden = true;
    } else {
      image.onload = null;
      image.onerror = null;
      image.removeAttribute("src");
      image.hidden = true;
      letter.hidden = false;
      letter.textContent = fallbackLetter;
    }
  }

  function openCover(source) {
    if (!P.ui.lightbox || !source) return;
    const image = source.tagName === "IMG" ? source : source.querySelector("img");
    const letterNode = source.querySelector(".album-cover-letter, .album-card-cover-letter");
    const albumId = source.closest("button[data-album]")?.dataset.album
      || (P.ui.albumCover && P.ui.albumCover.contains(source) ? P.state.album?.id : "")
      || "";
    const copy = P.ui.lightboxCopy;
    if (copy) {
      resetCoverCopy(copy);
      copy.dataset.album = albumId;
      copy.hidden = !albumId;
    }
    const hasImage = image && image.getAttribute("src") && !image.hidden;
    const img = P.ui.lightboxImg;
    const letter = P.ui.lightboxLetter;
    if (hasImage) {
      img.src = image.currentSrc || image.src;
      img.hidden = false;
      letter.hidden = true;
    } else {
      img.removeAttribute("src");
      img.hidden = true;
      letter.hidden = false;
      letter.textContent = (letterNode?.textContent || "♪").trim() || "♪";
    }
    if (P.ui.lightboxCaption) {
      P.ui.lightboxCaption.textContent = source.dataset.coverTitle
        || P.ui.albumTitle?.textContent
        || "";
    }
    if (P.lightboxTimer) { window.clearTimeout(P.lightboxTimer); P.lightboxTimer = 0; }
    P.ui.lightbox.hidden = false;
    P.ui.lightbox.classList.remove("is-closing");
    document.body.classList.add("cover-lightbox-open");
    void P.ui.lightbox.offsetWidth;
    P.ui.lightbox.classList.add("is-open");
    P.ui.lightbox.querySelector("[data-cover-close]")?.focus({ preventScroll: true });
  }

  function closeCover() {
    if (!P.ui.lightbox || P.ui.lightbox.hidden) return;
    if (P.ui.lightboxCopy) resetCoverCopy(P.ui.lightboxCopy);
    P.ui.lightbox.classList.remove("is-open");
    P.ui.lightbox.classList.add("is-closing");
    document.body.classList.remove("cover-lightbox-open");
    if (P.lightboxTimer) window.clearTimeout(P.lightboxTimer);
    P.lightboxTimer = window.setTimeout(() => {
      if (!P.ui.lightbox.classList.contains("is-open")) {
        P.ui.lightbox.hidden = true;
        P.ui.lightbox.classList.remove("is-closing");
      }
      P.lightboxTimer = 0;
    }, 300);
  }

  function coverIsOpen() {
    return !!(P.ui.lightbox && !P.ui.lightbox.hidden && P.ui.lightbox.classList.contains("is-open"));
  }}

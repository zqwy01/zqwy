/* music/events.js — модуль скрипта music.js. */
export function bindEvents(P) {


  /* ---------- delegated, SPA-safe events ---------- */

  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    if (target.closest("#albumToolsToggle")) {
      P.toggleTools();
      return;
    }

    // The fold-out controls behave like a small disclosure: a click anywhere
    // else folds them back. Clicks on the buttons themselves are excluded so
    // choosing a view mode does not immediately close the panel.
    if (P.ui.musicToolsRow?.classList.contains("is-expanded")
      && P.ui.albumToolsGroup
      && !P.ui.albumToolsGroup.contains(target)) {
      P.setToolsExpanded(false);
    }

    const viewButton = target.closest("[data-album-view]");
    if (viewButton && P.ui.viewButtons?.includes(viewButton)) {
      P.changeView(viewButton.dataset.albumView);
      P.pulseViewButton(viewButton);
      return;
    }

    if (target.closest("#releasesFullscreen")) {
      const next = !P.state.fullscreen;
      if (next && P.state.collapsed) P.applyCollapsed(false);
      P.applyFullscreen(next);
      return;
    }

    if (target.closest("#tracksExpand")) {
      P.applyCollapsed(!P.state.collapsed);
      return;
    }

    const coverTrigger = target.closest("[data-cover-open]");
    if (coverTrigger && (P.ui.albumCover?.contains(coverTrigger) || P.ui.albumList?.contains(coverTrigger))) {
      const onAlbumCover = P.ui.albumCover?.contains(coverTrigger);
      P.openCover(coverTrigger, onAlbumCover
        ? { albumId: P.state.album?.id, caption: P.state.album?.title }
        : undefined);
      return;
    }

    // Bookmark handle toggles the hidden queue/download tabs for a track row.
    const bookmarkHandle = target.closest(".music-track-bookmark-handle");
    if (bookmarkHandle && P.ui.trackList?.contains(bookmarkHandle)) {
      event.preventDefault();
      const item = bookmarkHandle.closest(".music-track");
      const pinned = !!item?.classList.contains("is-bookmarks-open");
      const suppressed = !!item?.classList.contains("is-bookmarks-suppressed");
      const hovered = !!item?.matches(":hover");
      const focused = !!item?.contains(document.activeElement);
      const visuallyOpen = pinned || ((hovered || focused) && !suppressed);
      const open = !visuallyOpen;
      item?.classList.toggle("is-bookmarks-open", open);
      // When collapsing, suppress hover/focus reopening until the pointer leaves
      // the row, otherwise the row's :hover keeps the dock open and the click
      // appears broken.
      item?.classList.toggle("is-bookmarks-suppressed", !open);
      if (open) {
        item?.classList.remove("is-bookmarks-suppressed");
      } else {
        bookmarkHandle.blur();
      }
      bookmarkHandle.setAttribute("aria-expanded", String(open));
      return;
    }

    const albumButton = target.closest("button[data-album]");
    if (albumButton && P.ui.albumList?.contains(albumButton) && P.state.catalog) {
      const album = P.state.catalog.albums.find((item) => item.id === albumButton.dataset.album);
      if (album) {
        // Full-screen mode shows releases first; choosing one reveals its tracks.
        if (P.state.fullscreen) P.applyFullscreen(false);
        P.selectAlbum(album, { scroll: true });
      }
      return;
    }

    const queueAdd = target.closest(".music-track-queue");
    if (queueAdd && P.ui.trackList?.contains(queueAdd) && P.state.album) {
      const index = Number(queueAdd.dataset.index);
      P.player()?.enqueue(P.state.album, index);
      return;
    }

    const downloadButton = target.closest(".music-track-download");
    if (downloadButton && P.ui.trackList?.contains(downloadButton) && P.state.album) {
      const track = P.state.album.tracks[Number(downloadButton.dataset.index)];
      if (track) P.downloadTrack(track);
      return;
    }

    // Both the number button and the title button start/pause the track.
    const trackButton = target.closest(".music-track-button, .music-track-info");
    if (trackButton && P.ui.trackList?.contains(trackButton)) {
      const index = Number(trackButton.dataset.index);
      const api = P.player();
      const current = api ? api.getState().current : null;
      const playButton = trackButton.closest(".music-track")?.querySelector(".music-track-button");
      P.pulseTrackButton(playButton);
      if (current && P.state.album && current.albumId === P.state.album.id && current.index === index) {
        api.toggle();
        P.markActiveTrack();
      } else {
        P.playTrack(index);
      }
    }
  });

  // Keep the dock's cursor-reactive highlight in sync with the pointer over the
  // whole panel, including the empty space around the bookmark buttons. Pixel
  // coordinates avoid the highlight jumping while the dock's height animates.
  document.addEventListener("pointermove", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const dock = target?.closest(".music-track-bookmarks-dock");
    if (!dock || !P.ui.trackList?.contains(dock)) return;
    const rect = dock.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    dock.style.setProperty("--dock-mx", `${(event.clientX - rect.left).toFixed(1)}px`);
    dock.style.setProperty("--dock-my", `${(event.clientY - rect.top).toFixed(1)}px`);
  }, { passive: true });

  document.addEventListener("pointerout", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const dock = target?.closest(".music-track-bookmarks-dock");
    if (!dock || !P.ui.trackList?.contains(dock)) return;
    const next = event.relatedTarget instanceof Node ? event.relatedTarget : null;
    if (next && dock.contains(next)) return;
    dock.style.removeProperty("--dock-mx");
    dock.style.removeProperty("--dock-my");
  }, { passive: true });

  // Clear "collapsed but still hovered" suppression once pointer leaves the row.
  document.addEventListener("pointerout", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const item = target?.closest(".music-track.is-bookmarks-suppressed");
    if (!item) return;
    const next = event.relatedTarget instanceof Node ? event.relatedTarget : null;
    if (next && item.contains(next)) return;
    if (!item.contains(document.activeElement)) item.classList.remove("is-bookmarks-suppressed");
  });

  document.addEventListener("focusout", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const item = target?.closest(".music-track.is-bookmarks-suppressed");
    if (!item) return;
    const next = event.relatedTarget instanceof Node ? event.relatedTarget : null;
    if (next && item.contains(next)) return;
    if (!item.matches(":hover")) item.classList.remove("is-bookmarks-suppressed");
  });

  // Legacy in-page filter (kept for compatibility) and the global search input
  // when it runs in music mode: both drive the same release filter.
  document.addEventListener("input", (event) => {
    if (event.target === P.ui.albumFilter) {
      P.state.filterQuery = P.ui.albumFilter.value || "";
      P.renderAlbums();
      return;
    }
  });

  window.addEventListener("zqwy:musicfilter", (event) => {
    const query = event?.detail?.query ?? "";
    P.state.filterQuery = String(query);
    P.renderAlbums();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      // The shared cover viewer owns Escape for its own dialog; leave the
      // music-page layout shortcuts alone while it is open.
      if (P.coverIsOpen()) return;
      if (P.ui.musicToolsRow?.classList.contains("is-expanded")) { P.setToolsExpanded(false); return; }
      if (P.state.fullscreen) P.applyFullscreen(false);
      else if (P.state.collapsed) P.applyCollapsed(false);
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    if (target && P.ui.albumCover?.contains(target) && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      P.openCover(P.ui.albumCover, { albumId: P.state.album?.id, caption: P.state.album?.title });
    }
  });

  // The global player emits this on every state change (track, play/pause,
  // duration, engine, settings). Keep the catalog's active row and track
  // durations in sync without owning any playback logic here.
  window.addEventListener("zqwy:playerstate", () => {
    P.markActiveTrack();
    P.applyDurations();
  });

  window.addEventListener("hashchange", () => {
    if (!P.state.catalog) return;
    const id = decodeURIComponent(window.location.hash.replace(/^#/, ""));
    const album = P.state.catalog.albums.find((item) => item.id === id);
    if (album && album !== P.state.album) P.selectAlbum(album, { updateHash: false, scroll: true });
  });

  P.init();
  // Catalog rows, counts and track buttons are built in JS, so data-i18n
  // markup alone cannot translate them. Rebuild them on a site language change.
  window.addEventListener("zqwy:languagechange", () => {
    P.refresh();
    if (!P.state.catalog) return;
    P.renderAlbums();
    P.renderAlbum();
    P.applyFullscreen(P.state.fullscreen);
    P.applyCollapsed(P.state.collapsed);
    P.applyDurations();
  });

  window.addEventListener("zqwy:pagechange", () => { P.closeCover(); P.init(); });
  const refit = () => { P.fitSidebarToTitles(); P.fitAlbumListHeight(); };
  window.addEventListener("resize", refit);
  window.visualViewport?.addEventListener("resize", refit);
  document.fonts?.ready.then(refit);}

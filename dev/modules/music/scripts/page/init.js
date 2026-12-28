/* music/init.js — модуль скрипта music.js. */
export function install(P) {
  Object.assign(P, { init, doInit });


  async function init() {
    P.refresh();
    if (!P.ui.albumList || !P.ui.trackList) return; // another catalog page is active
    P.loadSavedView();
    P.applyFullscreen(false);
    if (P.inFlight) return P.inFlight;
    P.inFlight = P.doInit();
    try { await P.inFlight; } finally { P.inFlight = null; }
  }

  async function doInit() {
    const statusReady = Promise.all([P.loadBandcampStatus(), P.loadSoundclickStatus()]);
    if (P.state.catalog) {
      await statusReady;
      P.renderAlbums();
      P.renderAlbum();
      applyDeepLink();
      return;
    }

    if (P.ui.albumEmpty) {
      P.ui.albumEmpty.hidden = false;
      P.ui.albumEmpty.textContent = P.t("musicCatalogLoading");
    }
    try {
      const response = await fetch("../../data/music-catalog.json", { cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      P.state.catalog = await response.json();
      if (!P.state.catalog || !Array.isArray(P.state.catalog.albums)) throw new Error("bad catalog");
      P.seedDurations();
    } catch {
      if (P.ui.albumTitle) P.ui.albumTitle.textContent = P.t("musicCatalogUnavailable");
      if (P.ui.albumSubtitle) P.ui.albumSubtitle.textContent = "";
      if (P.ui.albumBandcampLink) P.ui.albumBandcampLink.hidden = true;
      if (P.ui.albumEmpty) {
        P.ui.albumEmpty.hidden = false;
        P.ui.albumEmpty.textContent = P.t("musicCatalogError");
      }
      return;
    }

    await statusReady;
    if (P.ui.albumEmpty) P.ui.albumEmpty.hidden = true;
    P.renderAlbums();

    // Search results and the mini player link to ./music/?album=<id>&track=<n>#<id>.
    const params = new URLSearchParams(window.location.search);
    const albumParam = params.get("album");
    const musicq = params.get("musicq") ?? params.get("searchq");
    const fromHash = decodeURIComponent(window.location.hash.replace(/^#/, ""));
    let saved = "";
    try { saved = localStorage.getItem(P.STORAGE_ALBUM) || ""; } catch {}
    const album = P.state.catalog.albums.find((item) => item.id === albumParam)
      || P.state.catalog.albums.find((item) => item.id === fromHash)
      || P.state.catalog.albums.find((item) => item.id === saved)
      || P.state.catalog.albums[0];
    if (!album) return;

    P.selectAlbum(album, { updateHash: false });
    applyDeepLink();
    // musicq is handled by menu.js (it sets mode + filters). Ensure filter is applied after catalog render.
    if (musicq) {
      P.state.filterQuery = musicq;
      P.renderAlbums();
    }
  }

  // Deep links are handled on a cold load and when transition.js swaps the
  // music page in place. In the second case music.js is already loaded, so the
  // catalog exists and doInit() takes the early branch above; without this the
  // ?album=&track= query would be ignored and the clicked mini-player link
  // would only re-render the previous release.
  function applyDeepLink() {
    if (!P.state.catalog) return false;
    const params = new URLSearchParams(window.location.search);
    const albumParam = params.get("album");
    const trackParam = params.get("track");
    const fromHash = decodeURIComponent(window.location.hash.replace(/^#/, ""));
    const albumId = albumParam || fromHash;
    if (!albumId) return false;
    const album = P.state.catalog.albums.find((item) => item.id === albumId);
    if (!album) return false;

    if (P.state.album?.id !== album.id) P.selectAlbum(album, { updateHash: false });

    if (albumParam && trackParam !== null) {
      const index = Number(trackParam);
      if (Number.isInteger(index) && album.tracks[index]) {
        // Shared links carry the exact position as ?t=<seconds>.
        const rawTime = Number(params.get("t"));
        const startTime = Number.isFinite(rawTime) && rawTime >= 0 ? rawTime : 0;
        P.playTrack(index, { startTime });
      }
      // Consume the deep-link query so re-entering the page (or a bfcache
      // restore) does not replay the track; keep the album in the hash.
      const clean = `${window.location.pathname}#${encodeURIComponent(album.id)}`;
      window.history.replaceState(window.history.state, "", clean);
    }
    return true;
  }}

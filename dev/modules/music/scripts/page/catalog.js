/* music/catalog.js — модуль скрипта music.js. */
import { prefersReducedMotion } from "../../../../scripts/motion.js";
import {
  bandcampReleaseUrl,
  bandcampTrackUrl,
  bandcampReleaseAvailable,
  bandcampTrackAvailable,
  loadBandcampStatus,
  bandcampStatusMeta,
} from "./bandcamp.mjs";
import {
  soundclickTrackUrl,
  soundclickTrackAvailable,
  soundclickReleaseUrl,
  soundclickReleaseAvailable,
  loadSoundclickStatus,
  soundclickStatusMeta,
  SOUNDCLICK_ICON_SVG,
} from "./soundclick.mjs";

const SOUNDCLICK_ICON = SOUNDCLICK_ICON_SVG;

export function install(P) {
  Object.assign(P, { bandcampReleaseUrl, bandcampTrackUrl, bandcampReleaseAvailable, bandcampTrackAvailable, loadBandcampStatus, bandcampStatusMeta, soundclickTrackUrl, soundclickTrackAvailable, soundclickReleaseUrl, soundclickReleaseAvailable, loadSoundclickStatus, soundclickStatusMeta, captureReleaseRects, animateReleaseRects, releaseButton, listAlbumItem, cardAlbumItem, renderAlbums, renderAlbum, markActiveRelease, markActiveTrack, seedDurations, applyDurations, selectAlbum, playTrack, pulseTrackButton, cancelAlbumSwitch, wrapAlbumScroll, syncAlbumLoop });


  // Circular scrolling state for the compact release list (.album-list.is-list).
  // The list is rendered as several identical sets; on scroll we jump by one
  // exact set height, which is visually seamless and keeps native wheel,
  // trackpad, touch and scrollbar scrolling intact.
  let albumLoop = null;

  // One full set of buffer above and below the visible window (plus the
  // middle set itself) guarantees there is always content to wrap into.
  function loopCopiesNeeded(period, clientHeight) {
    return Math.max(3, Math.ceil(clientHeight / period) + 3);
  }

  function makeLoopCopy(item) {
    const copy = item.cloneNode(true);
    copy.dataset.loopCopy = "1";
    copy.setAttribute("aria-hidden", "true");
    const button = copy.firstElementChild;
    if (button) {
      // Copies are decorative repeats: they stay clickable via delegation,
      // but never duplicate the real [data-album] control or a tab stop.
      button.dataset.albumCopy = button.dataset.album || "";
      button.removeAttribute("data-album");
      button.removeAttribute("aria-pressed");
      button.setAttribute("tabindex", "-1");
      button.style.setProperty("--i", "0");
    }
    return copy;
  }

  function appendLoopCopies(list, base, extraSets) {
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < extraSets; i += 1) {
      for (const item of base) fragment.appendChild(makeLoopCopy(item));
    }
    list.appendChild(fragment);
  }

  function setupAlbumLoop(base, previousScroll) {
    const list = P.ui.albumList;
    albumLoop = null;
    if (!list || !base.length || P.state.view !== "list"
      || P.state.fullscreen || P.state.collapsed) {
      if (list) list.scrollTop = previousScroll;
      return;
    }
    appendLoopCopies(list, base, 2);
    const period = list.children[base.length].getBoundingClientRect().top
      - list.children[0].getBoundingClientRect().top;
    if (!(period > 0)) {
      list.replaceChildren(...base);
      list.scrollTop = previousScroll;
      return;
    }
    const needed = loopCopiesNeeded(period, list.clientHeight);
    if (needed > 3) appendLoopCopies(list, base, needed - 3);
    albumLoop = { period, setSize: base.length, drift: 0 };
    // Preserve the relative position inside the repeating set.
    const offset = ((previousScroll % period) + period) % period;
    const target = period + offset;
    list.scrollTop = target;
    albumLoop.drift = list.scrollTop - target;
  }

  // Re-check copy count and scroll bounds after the list height changes.
  function syncAlbumLoop() {
    const list = P.ui.albumList;
    if (!list || !albumLoop) return;
    const { period, setSize } = albumLoop;
    const needed = loopCopiesNeeded(period, list.clientHeight);
    const sets = Math.round(list.children.length / setSize);
    if (sets < needed) {
      appendLoopCopies(list, [...list.children].slice(0, setSize), needed - sets);
    }
    const total = list.scrollHeight;
    const client = list.clientHeight;
    if (total < client + 2 * period) return;
    const min = period;
    const max = total - client - period;
    if (list.scrollTop < min || list.scrollTop > max) {
      const offset = ((list.scrollTop % period) + period) % period;
      list.scrollTop = Math.min(max, Math.max(min, period + offset));
    }
  }

  function wrapAlbumScroll(event) {
    const list = P.ui.albumList;
    if (!albumLoop || !list || event?.target !== list) return;
    const { period } = albumLoop;
    const total = list.scrollHeight;
    const client = list.clientHeight;
    if (!(period > 0) || !client || total < client + 2 * period) return;
    const direction = list.scrollTop < period ? 1
      : list.scrollTop > total - client - period ? -1 : 0;
    if (!direction) return;
    // Browser scrollTop is quantised to whole pixels; carry the subpixel
    // remainder so repeated wraps never drift away from the exact set period.
    const target = list.scrollTop + direction * period + albumLoop.drift;
    const jump = Math.round(target - list.scrollTop);
    albumLoop.drift = list.scrollTop + jump - target;
    list.scrollTop += jump;
  }

  // A release switch is two short animations (old panel out, new panel in).
  // The token invalidates a pending swap when the visitor clicks another
  // release (or leaves the page) mid-animation.
  const ALBUM_SWITCH_OUT_MS = 180;
  const ALBUM_SWITCH_IN_MS = 280;
  let albumSwitchToken = 0;
  let albumSwitchTimer = 0;
  let albumSwitchCleanup = null;

  function cancelAlbumSwitch() {
    albumSwitchToken += 1;
    if (albumSwitchTimer) {
      window.clearTimeout(albumSwitchTimer);
      albumSwitchTimer = 0;
    }
    albumSwitchCleanup?.();
    albumSwitchCleanup = null;
    P.ui.albumPanel?.classList.remove("is-album-switch-out", "is-album-switch-in");
  }

  function reducedMotion() {
    return prefersReducedMotion();
  }

  /* Releases are re-rendered when the view or full-screen mode changes. Remember
     where each button was so the new, differently sized buttons can animate from
     the old geometry instead of popping into place. */
  function captureReleaseRects() {
    const rects = new Map();
    if (!P.ui.albumList || prefersReducedMotion()) return rects;
    P.ui.albumList.querySelectorAll("button[data-album]").forEach((node) => {
      const rect = node.getBoundingClientRect();
      if (rect.width && rect.height) {
        rects.set(node.dataset.album, { left: rect.left, top: rect.top, width: rect.width, height: rect.height });
      }
    });
    return rects;
  }

  function animateReleaseRects(previous) {
    if (!previous?.size || !P.ui.albumList || !Element.prototype.animate
      || prefersReducedMotion()) return;
    P.ui.albumList.querySelectorAll("button[data-album]").forEach((node) => {
      const before = previous.get(node.dataset.album);
      const after = node.getBoundingClientRect();
      if (!before || !after.width || !after.height) return;
      const dx = before.left - after.left;
      const dy = before.top - after.top;
      const sx = before.width / after.width;
      const sy = before.height / after.height;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(sx - 1) < 0.01 && Math.abs(sy - 1) < 0.01) return;
      node.style.transformOrigin = "top left";
      node.animate(
        [
          { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, opacity: 0.72 },
          { transform: "none", opacity: 1 },
        ],
        { duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      );
    });
  }

  function releaseButton(album, index) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.album = album.id;
    button.style.setProperty("--i", String(index));
    button.setAttribute("aria-pressed", String(P.state.album && P.state.album.id === album.id));
    if (P.state.album && album.id === P.state.album.id) button.classList.add("is-active");
    return button;
  }

  function listAlbumItem(album, index) {
    const button = P.releaseButton(album, index);
    // Add to the class list instead of replacing it: releaseButton() already
    // marks the selected release with .is-active, and assigning className
    // silently dropped that marker from every re-render.
    button.classList.add("album-item");
    const title = document.createElement("span");
    title.className = "album-item-title";
    title.textContent = album.title;
    const count = document.createElement("span");
    count.className = "album-item-count";
    count.textContent = String(album.tracks.length);
    button.append(title, count);
    return button;
  }

  function cardAlbumItem(album, index) {
    const button = P.releaseButton(album, index);
    button.classList.add("album-card-item");

    const cover = document.createElement("span");
    cover.className = "album-card-cover";
    cover.setAttribute("data-cover-open", "1");
    cover.dataset.coverTitle = album.title;
    cover.setAttribute("title", P.t("musicOpenCover"));
    const image = document.createElement("img");
    image.alt = "";
    const letter = document.createElement("span");
    letter.className = "album-card-cover-letter";
    letter.setAttribute("aria-hidden", "true");
    P.coverNode(album, image, letter);
    cover.append(image, letter);

    const body = document.createElement("span");
    body.className = "album-card-body";
    const title = document.createElement("span");
    title.className = "album-card-title";
    title.textContent = album.title;
    const count = document.createElement("span");
    count.className = "album-card-count";
    count.textContent = `${album.tracks.length} ${P.trackWord(album.tracks.length)}`;
    body.append(title, count);

    const open = document.createElement("span");
    open.className = "album-card-open";
    open.setAttribute("aria-hidden", "true");
    open.textContent = "›";

    button.append(cover, body, open);
    return button;
  }

  /* ---------- catalog rendering ---------- */

  function renderAlbums() {
    if (!P.state.catalog || !P.ui.albumList) return;
    const query = (P.state.filterQuery || P.ui.albumFilter?.value || "").trim().toLowerCase();
    const albums = P.state.catalog.albums.filter((album) => {
      if (!query) return true;
      return album.title.toLowerCase().includes(query) || album.id.toLowerCase().includes(query);
    });

    // Only the first render of a freshly loaded page gets the staggered
    // entrance. Filtering, view changes and language rebuilds replace the
    // rows, and replaying music-item-in on every keystroke made the whole
    // list flicker in again.
    if (P.ui.albumList.dataset.revealed === "1") {
      P.ui.albumList.classList.add("is-settled");
    } else {
      P.ui.albumList.dataset.revealed = "1";
    }

    const scrollTop = P.ui.albumList.scrollTop;
    P.ui.albumList.replaceChildren();
    const fragment = document.createDocumentFragment();
    const base = [];
    // Full-screen mode changes the placement, not the selected release view:
    // table/list mode must stay a table there too.
    const useCards = P.state.view !== "list";
    for (const [index, album] of albums.entries()) {
      const item = document.createElement("li");
      const button = useCards
        ? P.cardAlbumItem(album, index)
        : P.listAlbumItem(album, index);
      item.appendChild(button);
      base.push(item);
      fragment.appendChild(item);
    }
    P.ui.albumList.appendChild(fragment);
    P.fitSidebarToTitles();

    if (P.ui.musicCount) {
      P.ui.musicCount.textContent = query
        ? P.t("musicFound", { count: albums.length })
        : P.t("musicReleaseCount", { count: P.state.catalog.albumCount, tracks: P.state.catalog.trackCount });
    }
    // The count is part of the space above the list, so measure only after it
    // has its final height.
    P.fitAlbumListHeight?.();
    setupAlbumLoop(base, scrollTop);
  }

  /* Rebuilding the whole list just to move the active marker restarted the
     staggered row entrance on every release choice. Keep the existing buttons
     and flip only the state they show. */
  function markActiveRelease() {
    if (!P.ui.albumList) return;
    P.ui.albumList.querySelectorAll("button[data-album], button[data-album-copy]").forEach((button) => {
      const id = button.dataset.album ?? button.dataset.albumCopy;
      const active = !!P.state.album && id === P.state.album.id;
      button.classList.toggle("is-active", active);
      if (button.dataset.album) button.setAttribute("aria-pressed", String(active));
    });
  }

  function renderAlbum(options = {}) {
    if (!P.ui.trackList) return;
    if (!P.state.album) {
      if (P.ui.albumTitle) P.ui.albumTitle.textContent = P.t("musicNoRelease");
      if (P.ui.albumSubtitle) P.ui.albumSubtitle.textContent = "";
      if (P.ui.albumBandcampLink) P.ui.albumBandcampLink.hidden = true;
      P.ui.trackList.replaceChildren();
      return;
    }
    const album = P.state.album;
    if (P.ui.albumTitle) P.ui.albumTitle.textContent = album.title;
    if (P.ui.albumSubtitle) {
      P.ui.albumSubtitle.textContent = `${album.tracks.length} ${P.trackWord(album.tracks.length)}`;
    }
    if (P.ui.albumBandcampLink) {
      const releaseUrl = P.bandcampReleaseUrl(album);
      const available = !!releaseUrl && P.bandcampReleaseAvailable(album);
      const label = P.t(available ? "musicBandcampRelease" : "musicBandcampPending", { title: album.title });
      P.ui.albumBandcampLink.hidden = !releaseUrl;
      P.ui.albumBandcampLink.classList.toggle("is-disabled", !available);
      P.ui.albumBandcampLink.setAttribute("aria-disabled", String(!available));
      if (available) P.ui.albumBandcampLink.href = releaseUrl;
      else P.ui.albumBandcampLink.removeAttribute("href");
      P.ui.albumBandcampLink.setAttribute("aria-label", label);
      P.ui.albumBandcampLink.setAttribute("title", label);
    }
    P.coverNode(album, P.ui.albumCoverImg, P.ui.albumCoverLetter);

    // As with the release list, stagger the tracks only on the first render
    // of this page. A release switch already fades the whole panel in; letting
    // every new track run music-item-in again made the track list blink.
    if (P.ui.trackList.dataset.revealed === "1") {
      P.ui.trackList.classList.add("is-settled");
    } else {
      P.ui.trackList.dataset.revealed = "1";
    }
    P.ui.trackList.replaceChildren();
    const fragment = document.createDocumentFragment();
    album.tracks.forEach((track, index) => {
      const item = document.createElement("li");
      item.className = "music-track";
      item.dataset.index = String(index);
      item.style.setProperty("--i", String(index));

      const row = document.createElement("div");
      row.className = "music-track-row";

      // Play/pause stays visible as the primary control. Queue/download are
      // tucked away as bookmark-like tabs at the bottom edge of the row so they
      // don't take space until the row is hovered or focused (like graph bookmarks).
      const controls = document.createElement("div");
      controls.className = "music-track-controls";

      const play = document.createElement("button");
      play.type = "button";
      play.className = "music-track-button";
      play.dataset.index = String(index);
      play.setAttribute("aria-label", P.t("musicPlayTrack", { title: track.title }));

      // The number cell doubles as a play/pause control for the active track.
      // Both icons live inside a real button so the state can be announced and
      // animated instead of swapping a CSS "▶" pseudo-element.
      const number = document.createElement("span");
      number.className = "music-track-number";

      const indexLabel = document.createElement("span");
      indexLabel.className = "music-track-index";
      indexLabel.textContent = String(index + 1).padStart(2, "0");

      const toggle = document.createElement("span");
      toggle.className = "music-track-toggle";
      toggle.setAttribute("aria-hidden", "true");
      toggle.innerHTML =
        '<svg class="icon-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>' +
        '<svg class="icon-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>';

      number.append(indexLabel, toggle);
      play.appendChild(number);
      controls.append(play);

      // Secondary actions live in a bookmark dock below the row border.
      // A small handle lets the user pull the bookmarks out and push them back in.
      const bookmarks = document.createElement("div");
      bookmarks.className = "music-track-bookmarks";

      const handle = document.createElement("button");
      handle.type = "button";
      handle.className = "music-track-bookmark-handle";
      handle.setAttribute("aria-label", P.t("musicTrackActions") || "Actions");
      handle.setAttribute("aria-expanded", "false");
      handle.setAttribute("title", P.t("musicTrackActions") || "Actions");
      handle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9l7 7 7-7z"/></svg>';

      const add = document.createElement("button");
      add.type = "button";
      add.className = "music-track-queue";
      add.dataset.index = String(index);
      add.setAttribute("aria-label", P.t("musicQueueTrack", { title: track.title }));
      add.setAttribute("title", P.t("musicAddToQueue"));
      add.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h11v2H4zM4 11h11v2H4zM4 16h7v2H4zM18 9h2v3h3v2h-3v3h-2v-3h-3v-2h3z"/></svg>';

      // The download control mirrors the queue button but saves the source
      // audio file instead of touching the play queue.
      const download = document.createElement("button");
      download.type = "button";
      download.className = "music-track-download";
      download.dataset.index = String(index);
      download.setAttribute("aria-label", P.t("musicDownloadTrack", { title: track.title }));
      download.setAttribute("title", P.t("musicDownload"));
      download.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 3h2v9.17l3.59-3.58L18 10l-6 6-6-6 1.41-1.41L11 12.17V3zM5 19h14v2H5z"/></svg>';

      const bookmarkItems = [handle, add, download];

      // Bandcamp bookmark: opens the matching release/track page when the
      // build-time check confirmed it exists; otherwise stays visible but
      // disabled so it is clear the release still has to be uploaded.
      const bandcampUrl = P.bandcampTrackUrl(album, track);
      const bandcampReady = !!bandcampUrl && P.bandcampTrackAvailable(album, track);
      if (bandcampUrl) {
        const bandcamp = document.createElement("a");
        bandcamp.className = "music-track-bandcamp";
        if (bandcampReady) {
          bandcamp.href = bandcampUrl;
          bandcamp.target = "_blank";
          bandcamp.rel = "noopener noreferrer";
        } else {
          bandcamp.classList.add("is-disabled");
          bandcamp.setAttribute("aria-disabled", "true");
        }
        const bandcampLabel = P.t(bandcampReady ? "musicBandcampTrack" : "musicBandcampTrackPending", { title: track.title });
        bandcamp.setAttribute("aria-label", bandcampLabel);
        bandcamp.setAttribute("title", bandcampLabel);
        bandcamp.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M0 18.75l7.437-13.5H24l-7.438 13.5H0z"/></svg>';
        bookmarkItems.push(bandcamp);
      }

      // SoundClick bookmark: only tracks with a known SoundClick URL get a tab
      // (no placeholders on other tracks). Like Bandcamp, a known page whose
      // availability has not been confirmed by soundclick-status.json stays
      // visible as a disabled placeholder with a pending label.
      const soundclickUrl = P.soundclickTrackUrl(album, track);
      if (soundclickUrl) {
        const soundclickReady = P.soundclickTrackAvailable(album, track);
        const soundclick = document.createElement("a");
        soundclick.className = "music-track-soundclick";
        if (soundclickReady) {
          soundclick.href = soundclickUrl;
          soundclick.target = "_blank";
          soundclick.rel = "noopener noreferrer";
        } else {
          soundclick.classList.add("is-disabled");
          soundclick.setAttribute("aria-disabled", "true");
        }
        const soundclickLabel = P.t(soundclickReady ? "musicSoundClickTrack" : "musicSoundClickTrackPending", { title: track.title });
        soundclick.setAttribute("aria-label", soundclickLabel);
        soundclick.setAttribute("title", soundclickLabel);
        soundclick.innerHTML = SOUNDCLICK_ICON;
        bookmarkItems.push(soundclick);
      }

      bookmarks.append(...bookmarkItems);

      // A separate info button keeps the whole title clickable without making
      // the queue control a child of another button.
      const info = document.createElement("button");
      info.type = "button";
      info.className = "music-track-info";
      info.dataset.index = String(index);
      info.setAttribute("aria-label", P.t("musicPlayTrack", { title: track.title }));

      const title = document.createElement("span");
      title.className = "music-track-title";
      title.textContent = track.title;

      const duration = document.createElement("span");
      duration.className = "music-track-duration";
      duration.textContent = P.state.durations.has(track.path)
        ? P.formatTime(P.state.durations.get(track.path))
        : "—";

      info.append(title, duration);
      const main = document.createElement("div");
      main.className = "music-track-main";
      main.append(controls, info);

      const dock = document.createElement("div");
      dock.className = "music-track-bookmarks-dock";
      dock.appendChild(bookmarks);

      row.append(main, dock);
      item.appendChild(row);
      fragment.appendChild(item);
    });
    P.ui.trackList.appendChild(fragment);
    P.markActiveTrack();
    // Only scroll when the visitor explicitly picks an album; the initial
    // render must leave the top of the page (logo + search) in place.
    if (options.scroll) P.ui.albumPanel?.scrollIntoView({ block: "nearest" });
  }

  function markActiveTrack() {
    if (!P.ui.trackList) return;
    const api = P.player();
    const playerState = api ? api.getState() : null;
    const current = playerState ? playerState.current : null;
    const playing = !!(playerState && playerState.playing);
    const activeAlbum = !!(current && P.state.album && current.albumId === P.state.album.id);
    const queuedPaths = new Set((playerState?.queue || [])
      .filter((entry) => entry && P.state.album && entry.albumId === P.state.album.id)
      .map((entry) => entry.path));

    P.ui.trackList.querySelectorAll(".music-track").forEach((item) => {
      const index = Number(item.dataset.index);
      const track = P.state.album?.tracks[index];
      const active = activeAlbum && current.index === index;
      const isPlaying = active && playing;
      const isQueued = !!track && queuedPaths.has(track.path);
      item.classList.toggle("is-active", active);
      item.classList.toggle("is-playing", isPlaying);
      item.classList.toggle("is-queued", isQueued);
      const label = `${isPlaying ? P.t("musicPause") : P.t("musicPlay")}: ${P.state.album?.tracks[index]?.title || ""}`;
      [".music-track-button", ".music-track-info"].forEach((selector) => {
        const el = item.querySelector(selector);
        if (!el) return;
        el.setAttribute("aria-pressed", String(active));
        el.setAttribute("aria-label", label);
      });
      const addButton = item.querySelector(".music-track-queue");
      if (addButton) {
        addButton.setAttribute("title", isQueued ? P.t("musicAlreadyQueued") : P.t("musicAddToQueue"));
        addButton.setAttribute("aria-pressed", String(isQueued));
      }
    });
  }

  function seedDurations() {
    if (!P.state.catalog?.albums) return;
    for (const album of P.state.catalog.albums) {
      for (const track of album.tracks || []) {
        if (Number.isFinite(track.duration) && track.duration > 0) {
          P.state.durations.set(track.path, track.duration);
        }
      }
    }
  }

  function applyDurations() {
    const api = P.player();
    if (!api || !P.state.album) return;
    const { current, duration } = api.getState();
    if (!current || !Number.isFinite(duration) || duration <= 0 || current.albumId !== P.state.album.id) return;
    const track = P.state.album.tracks[current.index];
    if (!track) return;
    // The catalog duration is computed at build time from the same file the
    // player loads, so it is authoritative. Only fill a missing value (older
    // catalogs or formats the builder could not read) instead of rewriting the
    // label on every player state change.
    const known = P.state.durations.get(track.path);
    if (Number.isFinite(known) && known > 0) return;
    P.state.durations.set(track.path, duration);
    const label = P.ui.trackList?.querySelector(`.music-track[data-index="${current.index}"] .music-track-duration`);
    if (label) label.textContent = P.formatTime(duration);
  }

  function selectAlbum(album, options = {}) {
    if (!album) return;
    const previous = P.state.album;
    const panel = P.ui.albumPanel;
    // Only a real change of an already rendered album needs the crossfade;
    // the first render (or a reduced-motion visitor) swaps immediately.
    const animate = !!previous && previous.id !== album.id
      && !!panel && !!P.ui.trackList?.childElementCount && !reducedMotion();

    cancelAlbumSwitch();
    const token = albumSwitchToken;

    const commit = () => {
      P.state.album = album;
      // Only the selected row changes. Replacing the whole list would replay
      // music-item-in for every release after each click.
      P.markActiveRelease();
      P.renderAlbum({ scroll: options.scroll === true });
      try { localStorage.setItem(P.STORAGE_ALBUM, album.id); } catch {}
      P.player()?.setContext(album);
      if (options.updateHash !== false) {
        const hash = `#${encodeURIComponent(album.id)}`;
        if (window.location.hash !== hash) {
          window.history.replaceState(window.history.state, "", hash);
        }
      }
    };

    if (!animate) {
      commit();
      return;
    }

    panel.classList.add("is-album-switch-out");
    albumSwitchTimer = window.setTimeout(() => {
      if (token !== albumSwitchToken || !panel.isConnected) return;
      panel.classList.remove("is-album-switch-out");
      commit();
      if (token !== albumSwitchToken || !panel.isConnected) return;
      void panel.offsetWidth; // restart the entrance even on a rapid re-switch
      panel.classList.add("is-album-switch-in");

      // End on the real animationend, not just on a timer: cutting the last
      // frame made the header line jump to full contrast. The timer is only
      // a fallback if the animation never fires (hidden tab, old browser).
      const finishIn = () => {
        if (token !== albumSwitchToken) return;
        panel.classList.remove("is-album-switch-in");
        if (albumSwitchTimer) {
          window.clearTimeout(albumSwitchTimer);
          albumSwitchTimer = 0;
        }
        albumSwitchCleanup = null;
      };
      const onEnd = (event) => {
        if (event.animationName === "album-panel-in") finishIn();
      };
      panel.addEventListener("animationend", onEnd);
      albumSwitchCleanup = () => panel.removeEventListener("animationend", onEnd);
      albumSwitchTimer = window.setTimeout(finishIn, ALBUM_SWITCH_IN_MS + 120);
    }, ALBUM_SWITCH_OUT_MS + 20);
  }

  function playTrack(index, options = {}) {
    if (!P.state.album || !P.state.album.tracks[index]) return;
    P.player()?.playTrack(P.state.album, index, options);
    P.markActiveTrack();
  }

  function pulseTrackButton(button) {
    if (!button || prefersReducedMotion()) return;
    button.classList.remove("is-toggling");
    void button.offsetWidth; // restart the animation on a rapid second click
    button.classList.add("is-toggling");
    const done = () => {
      button.classList.remove("is-toggling");
      button.removeEventListener("animationend", done);
    };
    button.addEventListener("animationend", done);
  }}

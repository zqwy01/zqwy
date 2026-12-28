/* music/platforms/soundclick — статус выгрузки треков на SoundClick.
 * Устроено так же, как страница статуса Bandcamp, но SoundClick хостит отдельные
 * песни (/song/<id>), а не альбомы со слагами: поэтому считаем треки каталога,
 * подтверждённые dev/data/soundclick-status.json, и релизы, на которых уже есть
 * хотя бы один такой трек.
 */

import {
  soundclickTrackUrl,
  soundclickTrackAvailable,
  setSoundclickStatus,
  soundclickStatusMeta,
} from "../../scripts/page/soundclick.mjs";

const t = (key, vars) => (typeof window.zqwyT === "function" ? window.zqwyT(key, vars) : key);
// Считаем URL от адреса модуля, а не от document.baseURI: при SPA-переходе
// transition.js подключает app.js до pushState, когда baseURI ещё старый.
const CATALOG_URL = new URL("../../../../data/music-catalog.json", import.meta.url).href;
const STATUS_URL = new URL("../../../../data/soundclick-status.json", import.meta.url).href;
const SOUNDCLICK_HOME = "https://soundclick.com/";

let catalog = null;
let status = null;
let loadPromise = null;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function card(title, uploaded, remaining, total) {
  const box = el("article", "sc-status-card");
  box.appendChild(el("h2", "sc-status-card-title", title));

  const numbers = el("div", "sc-status-card-numbers");
  const up = el("div", "sc-status-card-stat is-uploaded");
  up.appendChild(el("span", "sc-status-card-value", String(uploaded)));
  up.appendChild(el("span", "sc-status-card-label", t("soundclickStatusUploaded")));
  const rest = el("div", "sc-status-card-stat is-remaining");
  rest.appendChild(el("span", "sc-status-card-value", String(remaining)));
  rest.appendChild(el("span", "sc-status-card-label", t("soundclickStatusRemaining")));
  numbers.append(up, rest);
  box.appendChild(numbers);

  const progress = el("div", "sc-status-progress");
  progress.setAttribute("role", "progressbar");
  progress.setAttribute("aria-valuemin", "0");
  progress.setAttribute("aria-valuemax", String(total));
  progress.setAttribute("aria-valuenow", String(uploaded));
  progress.setAttribute("aria-label", title);
  const fill = el("div", "sc-status-progress-fill");
  fill.style.width = `${total ? Math.round((uploaded / total) * 100) : 0}%`;
  progress.appendChild(fill);
  box.appendChild(progress);

  box.appendChild(el("p", "sc-status-card-total", `${t("soundclickStatusTotal")}: ${total}`));
  return box;
}

function column(title, items, pending) {
  const box = el("section", "sc-status-column");
  const heading = el("h2", "", title);
  heading.appendChild(el("span", "", String(items.length)));
  box.appendChild(heading);

  const list = el("ul", "sc-status-list");
  for (const item of items) {
    const li = el("li", pending ? "sc-status-item is-pending" : "sc-status-item");
    const link = el("a");
    link.href = item.href;
    if (!pending) {
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    }
    link.appendChild(el("span", "sc-status-item-title", `${item.album.title} — ${item.track.title}`));
    link.appendChild(el("span", "sc-status-item-action", t(pending ? "soundclickStatusOpenPlayer" : "soundclickStatusOpen")));
    li.appendChild(link);
    list.appendChild(li);
  }
  if (!items.length) list.appendChild(el("li", "sc-status-item", "—"));
  box.appendChild(list);
  return box;
}

function render() {
  const cards = document.getElementById("scStatusCards");
  const lists = document.getElementById("scStatusLists");
  const meta = document.getElementById("scStatusMeta");
  const error = document.getElementById("scStatusError");
  if (!cards || !lists) return;

  if (!catalog || !Array.isArray(catalog.albums)) {
    cards.replaceChildren();
    lists.replaceChildren();
    if (meta) meta.replaceChildren();
    if (error) error.hidden = false;
    return;
  }
  if (error) error.hidden = !!status && Array.isArray(status.urls);

  const albums = catalog.albums;
  let totalTracks = 0;
  let uploadedTracks = 0;
  let releasesWithTracks = 0;
  const ready = [];
  const pending = [];

  for (const album of albums) {
    const tracks = Array.isArray(album.tracks) ? album.tracks : [];
    let albumUploadedTracks = 0;
    tracks.forEach((track, index) => {
      totalTracks++;
      const url = soundclickTrackUrl(album, track);
      if (url && soundclickTrackAvailable(album, track)) {
        uploadedTracks++;
        albumUploadedTracks++;
        ready.push({ album, track, href: url });
      } else {
        const playerHref = `../../?album=${encodeURIComponent(album.id)}&track=${index}#${encodeURIComponent(album.id)}`;
        pending.push({ album, track, href: playerHref });
      }
    });
    if (albumUploadedTracks > 0) releasesWithTracks++;
  }

  cards.replaceChildren(
    card(t("soundclickStatusTracks"), uploadedTracks, totalTracks - uploadedTracks, totalTracks),
    card(t("soundclickStatusReleases"), releasesWithTracks, albums.length - releasesWithTracks, albums.length),
  );
  lists.replaceChildren(
    column(t("soundclickStatusUploadedList"), ready, false),
    column(t("soundclickStatusRemainingList"), pending, true),
  );

  if (meta) {
    meta.replaceChildren();
    const { checkedAt } = soundclickStatusMeta();
    if (checkedAt) {
      const date = new Date(checkedAt);
      const formatted = Number.isNaN(date.getTime())
        ? checkedAt
        : date.toLocaleString(document.documentElement.lang || "en", { dateStyle: "medium", timeStyle: "short" });
      meta.appendChild(el("span", "", t("soundclickStatusCheckedAt", { date: formatted })));
    }
    const soundclickLink = el("a", "", "soundclick.com");
    soundclickLink.href = SOUNDCLICK_HOME;
    soundclickLink.target = "_blank";
    soundclickLink.rel = "noopener noreferrer";
    meta.appendChild(soundclickLink);
    const bandcampLink = el("a", "", t("catalogMusicBandcamp"));
    bandcampLink.href = "../bandcamp/";
    meta.appendChild(bandcampLink);
    const playerLink = el("a", "", t("catalogMusicPlayer"));
    playerLink.href = "../../";
    meta.appendChild(playerLink);
  }
}

function load() {
  if (!loadPromise) {
    loadPromise = (async () => {
      try {
        const [catalogResponse, statusResponse] = await Promise.all([
          fetch(CATALOG_URL, { cache: "no-store" }),
          fetch(STATUS_URL, { cache: "no-store" }),
        ]);
        if (!catalogResponse.ok) throw new Error(`catalog HTTP ${catalogResponse.status}`);
        catalog = await catalogResponse.json();
        status = statusResponse.ok ? await statusResponse.json() : null;
      } catch {
        catalog = null;
        status = null;
      }
      setSoundclickStatus(status);
    })();
  }
  return loadPromise.then(render);
}

window.addEventListener("zqwy:languagechange", render);
// transition.js подменяет .page-content уже после запуска app.js — перерисовываем
// карточки и списки в новом DOM (и не трогаем DOM других страниц: render проверяет id).
window.addEventListener("zqwy:pagechange", () => { void load(); });
void load();

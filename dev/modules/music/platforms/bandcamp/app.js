/* music/platforms/bandcamp — статус выгрузки релизов на Bandcamp.
 * Считает загруженные и оставшиеся релизы/треки по каталогу музыки и
 * результату проверки ссылок (dev/data/bandcamp-status.json).
 */

import {
  bandcampReleaseUrl,
  bandcampTrackUrl,
  bandcampReleaseAvailable,
  bandcampTrackAvailable,
  setBandcampStatus,
  bandcampStatusMeta,
} from "../../scripts/page/bandcamp.mjs";

const t = (key, vars) => (typeof window.zqwyT === "function" ? window.zqwyT(key, vars) : key);
// Считаем URL от адреса модуля, а не от document.baseURI: при SPA-переходе
// transition.js подключает app.js до pushState, когда baseURI ещё старый.
const CATALOG_URL = new URL("../../../../data/music-catalog.json", import.meta.url).href;
const STATUS_URL = new URL("../../../../data/bandcamp-status.json", import.meta.url).href;
const BANDCAMP_MUSIC = "https://bandcamp.com";

function musicLink() {
  const origin = String(status?.origin || "").replace(/\/$/, "");
  if (!origin) return { label: "Bandcamp", href: BANDCAMP_MUSIC };
  let label = "Bandcamp";
  try {
    label = `${new URL(origin).host}/music`;
  } catch {
    label = "Bandcamp";
  }
  return { label, href: status?.musicUrl || `${origin}/music` };
}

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
  const box = el("article", "bc-status-card");
  box.appendChild(el("h2", "bc-status-card-title", title));

  const numbers = el("div", "bc-status-card-numbers");
  const up = el("div", "bc-status-card-stat is-uploaded");
  up.appendChild(el("span", "bc-status-card-value", String(uploaded)));
  up.appendChild(el("span", "bc-status-card-label", t("bandcampStatusUploaded")));
  const rest = el("div", "bc-status-card-stat is-remaining");
  rest.appendChild(el("span", "bc-status-card-value", String(remaining)));
  rest.appendChild(el("span", "bc-status-card-label", t("bandcampStatusRemaining")));
  numbers.append(up, rest);
  box.appendChild(numbers);

  const progress = el("div", "bc-status-progress");
  progress.setAttribute("role", "progressbar");
  progress.setAttribute("aria-valuemin", "0");
  progress.setAttribute("aria-valuemax", String(total));
  progress.setAttribute("aria-valuenow", String(uploaded));
  progress.setAttribute("aria-label", title);
  const fill = el("div", "bc-status-progress-fill");
  fill.style.width = `${total ? Math.round((uploaded / total) * 100) : 0}%`;
  progress.appendChild(fill);
  box.appendChild(progress);

  box.appendChild(el("p", "bc-status-card-total", `${t("bandcampStatusTotal")}: ${total}`));
  return box;
}

function column(title, items, pending) {
  const box = el("section", "bc-status-column");
  const heading = el("h2", "", title);
  heading.appendChild(el("span", "", String(items.length)));
  box.appendChild(heading);

  const list = el("ul", "bc-status-list");
  for (const { album, url, uploadedTracks, trackCount } of items) {
    const li = el("li", pending ? "bc-status-item is-pending" : "bc-status-item");
    const link = el("a");
    link.href = url;
    if (!pending) {
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    }
    link.appendChild(el("span", "", album.title));
    let action = t(pending ? "bandcampStatusOpenPlayer" : "bandcampStatusOpen");
    if (pending && uploadedTracks > 0) action += ` (${uploadedTracks}/${trackCount})`;
    link.appendChild(el("span", "bc-status-item-action", action));
    li.appendChild(link);
    list.appendChild(li);
  }
  if (!items.length) list.appendChild(el("li", "bc-status-item", "—"));
  box.appendChild(list);
  return box;
}

function render() {
  const cards = document.getElementById("bcStatusCards");
  const lists = document.getElementById("bcStatusLists");
  const meta = document.getElementById("bcStatusMeta");
  const error = document.getElementById("bcStatusError");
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
  let uploadedReleases = 0;
  let uploadedTracks = 0;
  let totalTracks = 0;
  const ready = [];
  const pending = [];

  for (const album of albums) {
    const releaseUrl = bandcampReleaseUrl(album);
    const releaseLive = !!releaseUrl && bandcampReleaseAvailable(album);
    if (releaseLive) uploadedReleases++;
    const tracks = Array.isArray(album.tracks) ? album.tracks : [];
    let albumUploadedTracks = 0;
    for (const track of tracks) {
      totalTracks++;
      const trackUrl = bandcampTrackUrl(album, track);
      if (trackUrl && bandcampTrackAvailable(album, track)) {
        uploadedTracks++;
        albumUploadedTracks++;
      }
    }
    const entry = {
      album,
      uploadedTracks: albumUploadedTracks,
      trackCount: tracks.length,
      url: releaseLive ? releaseUrl : `../../?album=${encodeURIComponent(album.id)}#${encodeURIComponent(album.id)}`,
    };
    (releaseLive ? ready : pending).push(entry);
  }

  cards.replaceChildren(
    card(t("bandcampStatusReleases"), uploadedReleases, albums.length - uploadedReleases, albums.length),
    card(t("bandcampStatusTracks"), uploadedTracks, totalTracks - uploadedTracks, totalTracks),
  );
  lists.replaceChildren(
    column(t("bandcampStatusUploadedList"), ready, false),
    column(t("bandcampStatusRemainingList"), pending, true),
  );

  if (meta) {
    meta.replaceChildren();
    const { checkedAt } = bandcampStatusMeta();
    if (checkedAt) {
      const date = new Date(checkedAt);
      const formatted = Number.isNaN(date.getTime())
        ? checkedAt
        : date.toLocaleString(document.documentElement.lang || "en", { dateStyle: "medium", timeStyle: "short" });
      meta.appendChild(el("span", "", t("bandcampStatusCheckedAt", { date: formatted })));
    }
    const { label, href } = musicLink();
    const bandcampLink = el("a", "", label);
    bandcampLink.href = href;
    bandcampLink.target = "_blank";
    bandcampLink.rel = "noopener noreferrer";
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
      setBandcampStatus(status);
    })();
  }
  return loadPromise.then(render);
}

window.addEventListener("zqwy:languagechange", render);
window.addEventListener("zqwy:pagechange", () => { void load(); });
void load();

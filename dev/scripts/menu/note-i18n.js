/* menu/note-i18n.js — merge per-page note translations into P.I18N.
 *
 * build_wiki_notes.mjs embeds a small EN/ET/DE/MYV/RU dictionary in every generated
 * page. This module must be installed after initContext() (P.I18N exists) and
 * before bindEvents() so the pagechange handler runs before P.initPage().
 */
export function install(P) {
  function readPayload(doc) {
    const node = doc?.getElementById?.("zqwy-note-i18n");
    if (!node) return null;
    try { return JSON.parse(node.textContent); } catch { return null; }
  }

  function mergePayload(payload) {
    if (!payload || typeof payload !== "object") return false;
    const languages = Array.isArray(P.LANGUAGES) ? P.LANGUAGES : ["en", "et", "de", "myv", "ru"];
    for (const lang of languages) {
      const entries = payload[lang];
      if (!entries || typeof entries !== "object") continue;
      P.I18N[lang] = Object.assign(P.I18N[lang] || {}, entries);
    }
    return true;
  }

  P.mergeNoteI18n = (doc) => {
    if (!mergePayload(readPayload(doc))) return false;
    P.translateStatic?.();
    return true;
  };

  window.addEventListener("zqwy:pagechange", (event) => {
    // event.detail.document is the fetched page; inline <head> scripts never
    // execute during SPA navigation, so its JSON block must be read manually.
    mergePayload(readPayload(event?.detail?.document || document));
  });

  return mergePayload(readPayload(document));
}

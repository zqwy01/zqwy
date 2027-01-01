/* hover-glow/events.js — модуль скрипта hover-glow.js. */
export function bindEvents(P) {


  document.addEventListener("pointermove", (event) => {
    const card = P.cardFrom(event.target);
    if (!card) return;
    const rect = card.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = ((event.clientX - rect.left) / rect.width) * 100;
    const y = ((event.clientY - rect.top) / rect.height) * 100;
    card.style.setProperty("--mx", `${x.toFixed(1)}%`);
    card.style.setProperty("--my", `${y.toFixed(1)}%`);
  }, { passive: true });

  // Keep the last cursor position on pointer leave so the glow fades out in
  // place instead of jumping back to the centre. The next pointermove over the
  // card updates --mx/--my immediately.

  P.applyAccents();
  window.addEventListener("zqwy:pagechange", () => P.applyAccents());
  // The links catalog renders asynchronously from dev/data/links.json, so
  // cards appear after this module loads (and again on editor edits).
  document.addEventListener("zqwy:links-rendered", () => P.applyAccents());}

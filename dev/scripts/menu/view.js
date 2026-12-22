/* menu/view.js — layout of the catalog buttons inside the open menu.
 * The picker lives in site settings; the three modes mirror the release view
 * switch next to the music player. */
import { prefersReducedMotion } from "../motion.js";

export function install(P) {
  Object.assign(P, { applyMenuView, setMenuView });

  function applyMenuView() {
    const content = P.els?.menu?.querySelector(".site-menu-content");
    if (!content) return;
    let view = P.menuView;
    if (!P.MENU_VIEWS.includes(view)) {
      const saved = P.readSettings?.();
      view = P.MENU_VIEWS.includes(saved?.menuView) ? saved.menuView : "list";
      P.menuView = view;
    }
    // Use a separate attribute on the container: putting `data-menu-view` here
    // would make every click inside the menu match the container in the global
    // delegated handler and swallow catalog/section buttons.
    content.dataset.menuLayout = view;
    const toggle = content.querySelector(".menu-view-toggle");
    if (toggle) toggle.style.setProperty("--view-index", String(Math.max(P.MENU_VIEWS.indexOf(view), 0)));
    content.querySelectorAll("button[data-menu-view]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.menuView === view));
    });
    // Icon-only mode hides text labels; expose them as native tooltips and as
    // data-labels so CSS can show a small caption for expanded sections.
    const iconMode = view === "icons";
    content.querySelectorAll(".site-menu-button").forEach((btn) => {
      const label = Array.from(btn.querySelectorAll("span:not(.site-menu-button-icon):not(.menu-chevron)"))
        .map((n) => (n.textContent || "").trim())
        .filter(Boolean)
        .join(" ");
      if (label) btn.dataset.label = label;
      if (!iconMode) {
        if (btn.dataset.iconTitle === "1") {
          btn.removeAttribute("title");
          delete btn.dataset.iconTitle;
        }
        return;
      }
      if (!btn.hasAttribute("title") && label) {
        btn.title = label;
        btn.dataset.iconTitle = "1";
      }
    });
  }

  function setMenuView(view) {
    if (!P.MENU_VIEWS.includes(view) || view === P.menuView) return;
    P.menuView = view;
    try {
      const settings = P.readSettings?.() || {};
      localStorage.setItem(P.SETTINGS_KEY, JSON.stringify({ ...settings, menuView: view }));
    } catch {}
    applyMenuView();

    const content = P.els?.menu?.querySelector(".site-menu-content");
    if (!content || prefersReducedMotion()) return;

    // Restart both animations on every switch, including rapid ones: the
    // pressed button pops like the release picker, and the catalog items fade
    // into their new layout.
    const button = content.querySelector(`button[data-menu-view="${view}"]`);
    if (button) {
      button.classList.remove("is-switching");
      void button.offsetWidth;
      button.classList.add("is-switching");
      button.addEventListener("animationend", () => button.classList.remove("is-switching"), { once: true });
    }
    content.classList.remove("is-switching");
    void content.offsetWidth;
    content.classList.add("is-switching");
    window.clearTimeout(P.menuViewTimer);
    P.menuViewTimer = window.setTimeout(() => content.classList.remove("is-switching"), 360);
  }
}

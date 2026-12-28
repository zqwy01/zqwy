/* Shared motion preference for the whole site.
 *
 * The visitor can turn every interface transition and animation off in the
 * catalog settings. The choice is stored with the other site settings and is
 * mirrored on <html data-motion="off">, so CSS can disable motion before the
 * first animated frame and JavaScript helpers can agree with it.
 */

export const SITE_SETTINGS_KEY = "zqwy.site.settings.v1";

function readStoredSettings() {
  try {
    const raw = localStorage.getItem(SITE_SETTINGS_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function storedAnimationsDisabled() {
  return !!readStoredSettings()?.disableAnimations;
}

export function animationsDisabled() {
  return document.documentElement.dataset.motion === "off";
}

/* Kept as a function on purpose: the media query and the site setting can
 * change while a page is already open, and every animation call should see the
 * current value. */
export function prefersReducedMotion() {
  return animationsDisabled()
    || !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

export function applyAnimationsDisabled(disabled) {
  const root = document.documentElement;
  const next = !!disabled;
  const changed = animationsDisabled() !== next;
  if (next) root.dataset.motion = "off";
  else root.removeAttribute("data-motion");
  if (changed) {
    window.dispatchEvent(new CustomEvent("zqwy:motionchange", {
      detail: { disabled: next },
    }));
  }
  return next;
}

/* Called before the page starts animating, so a stored choice also applies to
 * the very first paint after a reload. */
export function syncStoredAnimations() {
  return applyAnimationsDisabled(storedAnimationsDisabled());
}

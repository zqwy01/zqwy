/* Shared motion preference for the whole site.
 *
 * The visitor can adjust the amount of interface animation in the catalog
 * settings: full / minimal / off. The choice is stored with the other site
 * settings and mirrored on <html data-motion="...">, so CSS can react before
 * the first animated frame and JavaScript helpers can agree with it.
 */

export const SITE_SETTINGS_KEY = "zqwy.site.settings.v1";
export const MOTION_LEVELS = ["full", "minimal", "off"];

function readStoredSettings() {
  try {
    const raw = localStorage.getItem(SITE_SETTINGS_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function normalizeMotionLevel(value, legacyDisabled) {
  if (MOTION_LEVELS.includes(value)) return value;
  if (legacyDisabled === true) return "off";
  return "full";
}

export function storedMotionLevel() {
  const settings = readStoredSettings();
  return normalizeMotionLevel(settings?.motionLevel, settings?.disableAnimations);
}

export function storedAnimationsDisabled() {
  return storedMotionLevel() === "off";
}

export function motionLevel() {
  const value = document.documentElement.dataset.motion;
  return MOTION_LEVELS.includes(value) ? value : "full";
}

export function animationsDisabled() {
  return motionLevel() === "off";
}

export function animationsMinimal() {
  return motionLevel() === "minimal";
}

/* Kept as a function on purpose: the media query and the site setting can
 * change while a page is already open, and every animation call should see the
 * current value. Minimal and off both skip non-essential JS motion. */
export function prefersReducedMotion() {
  const level = motionLevel();
  return level === "off" || level === "minimal"
    || !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

export function applyMotionLevel(level, legacyDisabled) {
  const root = document.documentElement;
  const next = normalizeMotionLevel(level, legacyDisabled);
  const previous = motionLevel();
  if (next === "full") root.removeAttribute("data-motion");
  else root.dataset.motion = next;
  if (previous !== next) {
    window.dispatchEvent(new CustomEvent("zqwy:motionchange", {
      detail: { level: next, disabled: next === "off" },
    }));
  }
  return next;
}

export function applyAnimationsDisabled(disabled) {
  return applyMotionLevel(disabled ? "off" : "full");
}

/* Called before the page starts animating, so a stored choice also applies to
 * the very first paint after a reload. */
export function syncStoredAnimations() {
  return applyMotionLevel(storedMotionLevel());
}

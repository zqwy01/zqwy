import { test, expect } from '@playwright/test';

async function expectFullViewport(locator) {
  const box = await locator.boundingBox();
  const backdrop = await locator.locator('xpath=..').boundingBox();
  expect(box).not.toBeNull();
  expect(backdrop).not.toBeNull();
  expect(box.width).toBeGreaterThanOrEqual(backdrop.width - 1);
  expect(box.height).toBeGreaterThanOrEqual(backdrop.height - 1);
}

test('full-screen reading works without the dev editor (dev and dist)', async ({ page }) => {
  await page.goto('./modules/wiki/zqwy/');
  const preview = page.locator('.note-preview[id="note-it-osi-application-software-note-editor-zqwy-structure"]');
  await expect(preview).toBeVisible({ timeout: 15000 });

  const button = preview.locator('button[data-zqwy-action="fullscreen"]');
  await expect(button).toBeVisible();
  await button.click();

  const view = page.locator('.ze-view-dialog');
  await expect(view).toBeVisible();
  await expectFullViewport(view);
  await expect(view.locator('.ze-view-body')).toContainText('Структура проекта');
  await expect(view.locator('[data-zv-action="edit"]')).toHaveCount(
    process.env.E2E_TARGET === 'dist' ? 0 : 1,
  );

  // Sticky logo/search row must never pop above the full-screen note.
  await expect(page.locator('html')).toHaveClass(/ze-overlay-open/);
  await expect(page.locator('body')).toHaveClass(/ze-overlay-open/);
  const menuOnTop = await page.evaluate(() => {
    const menu = document.querySelector('#menuButtonContainer');
    if (!menu) return false;
    const rect = menu.getBoundingClientRect();
    if (rect.bottom <= 0 || rect.top >= window.innerHeight) return false;
    const top = document.elementsFromPoint(Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2));
    return top.includes(menu) || top.some((el) => menu.contains(el));
  });
  expect(menuOnTop).toBe(false);

  // The blog is frozen, the note itself scrolls.
  const blogY = await page.evaluate(() => window.scrollY);
  const box = await view.locator('.ze-view-body').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 600);
  await expect.poll(() => page.evaluate(() => document.querySelector('.ze-view-body').scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(blogY);

  await page.mouse.move(2, 2);
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => window.scrollY)).toBe(blogY);

  await page.keyboard.press('Escape');
  await expect(view).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveClass(/ze-overlay-open/);
  await expect(page.locator('body')).not.toHaveClass(/ze-overlay-open/);

  // Blog scroll works again after closing.
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 300);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(blogY);
});

test('full-screen reading also opens from a note page and closes with the close button', async ({ page }) => {
  await page.goto('./modules/wiki/zqwy/animals-spider.html');
  await expect(page.locator('.note-header')).toBeVisible({ timeout: 15000 });
  const button = page.locator('.note-header button[data-zqwy-action="fullscreen"]');
  await expect(button).toBeVisible();
  await button.click();

  const view = page.locator('.ze-view-dialog');
  await expect(view).toBeVisible();
  await expectFullViewport(view);
  await expect(view.locator('.ze-view-body')).toContainText('ползают ли паучки');

  await view.locator('[data-zv-action="close"]').click();
  await expect(view).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveClass(/ze-overlay-open/);
});

test('full-screen reading expands from the button and honours reduced motion', async ({ page }) => {
  await page.goto('./modules/wiki/zqwy/');
  const preview = page.locator('.note-preview[id="note-it-osi-application-software-note-editor-zqwy-structure"]');
  await expect(preview).toBeVisible({ timeout: 15000 });
  const button = preview.locator('button[data-zqwy-action="fullscreen"]');
  await button.click();

  const backdrop = page.locator('.ze-view-backdrop');
  await expect(backdrop).toHaveAttribute('data-zqwy-reveal', 'expand');
  const clips = await page.evaluate(() => document.querySelector('.ze-view-dialog')
    .getAnimations()
    .flatMap((anim) => anim.effect.getKeyframes().map((frame) => frame.clipPath).filter(Boolean)));
  expect(clips.some((clip) => clip.startsWith('inset('))).toBe(true);

  await page.keyboard.press('Escape');
  await expect(page.locator('.ze-view-dialog')).toHaveCount(0);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await button.click();
  const view = page.locator('.ze-view-dialog');
  await expect(view).toBeVisible();
  await expect(backdrop).not.toHaveAttribute('data-zqwy-reveal');
  await expectFullViewport(view);
  await page.keyboard.press('Escape');
  await expect(view).toHaveCount(0);
});

test('full-screen reading shrinks back symmetrically and never leaves a stuck backdrop', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('./modules/wiki/zqwy/');
  const preview = page.locator('.note-preview[id="note-it-osi-application-software-note-editor-zqwy-structure"]');
  await expect(preview).toBeVisible({ timeout: 15000 });
  const button = preview.locator('button[data-zqwy-action="fullscreen"]');

  // 1. Open, let entrance settle, close with Escape -> symmetric collapse, auto-removed.
  await button.click();
  const backdrop = page.locator('.ze-view-backdrop');
  await expect(backdrop).toHaveAttribute('data-zqwy-reveal', 'expand');
  await expect.poll(() => page.locator('.ze-view-dialog').evaluate((el) => getComputedStyle(el).clipPath))
    .toMatch(/^none$|^inset\(0px/);
  await page.keyboard.press('Escape');
  await expect(backdrop).toHaveAttribute('data-zqwy-reveal', 'collapse');
  await expect(backdrop).toHaveAttribute('aria-hidden', 'true');
  await expect(backdrop).toHaveCSS('pointer-events', 'none');
  const collapseClips = await page.locator('.ze-view-dialog').evaluate((el) =>
    el.getAnimations()
      .flatMap((anim) => anim.effect.getKeyframes().map((frame) => frame.clipPath).filter(Boolean)));
  expect(collapseClips.length).toBeGreaterThanOrEqual(2);
  expect(collapseClips.at(-1)).toMatch(/^inset\(/);
  // Disappears on its own — no extra click on the backdrop needed.
  await expect(page.locator('.ze-view-backdrop')).toHaveCount(0);
  await expect(page.locator('body')).not.toHaveClass(/ze-overlay-open/);

  // 2. Close mid-expand (before entrance finishes): no jump to FULL_CLIP on the first collapse frame.
  const midClips = await page.evaluate(async () => {
    const btn = document.querySelector('.note-preview[id="note-it-osi-application-software-note-editor-zqwy-structure"] button[data-zqwy-action="fullscreen"]');
    btn.click();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    const dlg = document.querySelector('.ze-view-dialog');
    if (!dlg) return [];
    return dlg.getAnimations()
      .map((anim) => anim.effect.getKeyframes().map((frame) => frame.clipPath).filter(Boolean))
      .find((list) => list.length >= 2) || [];
  });
  expect(midClips.length).toBeGreaterThanOrEqual(2);
  const parseInsets = (clip) => (clip.match(/-?[\d.]+px/g) || []).map((v) => Number.parseFloat(v));
  const firstVals = parseInsets(midClips[0]);
  expect(firstVals.length).toBeGreaterThanOrEqual(1);
  // Mid-open clip must already be smaller than the full viewport (non-zero inset on some side).
  expect(Math.max(...firstVals)).toBeGreaterThan(1);
  await expect(page.locator('.ze-view-backdrop')).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveClass(/ze-overlay-open/);

  // 3. Rapid open -> close -> reopen -> close button: only one view remains, then closes cleanly.
  await page.evaluate(async () => {
    const btn = document.querySelector('.note-preview[id="note-it-osi-application-software-note-editor-zqwy-structure"] button[data-zqwy-action="fullscreen"]');
    btn.click();
    await new Promise((resolve) => setTimeout(resolve, 30));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    btn.click();
  });
  await expect(page.locator('.ze-view-dialog')).toHaveCount(1);
  await expect.poll(() => page.locator('.ze-view-backdrop').count()).toBe(1);
  await page.locator('.ze-view-dialog [data-zv-action="close"]').click();
  await expect(page.locator('.ze-view-backdrop')).toHaveCount(0);
  await expect(page.locator('body')).not.toHaveClass(/ze-overlay-open/);

  // 4. Reduced motion: open/close are instant, no leftover dark backdrop.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await button.click();
  await expect(backdrop).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('.ze-view-backdrop')).toHaveCount(0);
  await expect(page.locator('body')).not.toHaveClass(/ze-overlay-open/);
});

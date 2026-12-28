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

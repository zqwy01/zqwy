import { test, expect } from '@playwright/test';

test.skip(process.env.E2E_TARGET === 'dist', 'dev-only notes editor');

async function expectFullViewport(locator) {
  const box = await locator.boundingBox();
  const backdrop = await locator.locator('xpath=..').boundingBox();
  expect(box).not.toBeNull();
  expect(backdrop).not.toBeNull();
  expect(box.width).toBeGreaterThanOrEqual(backdrop.width - 1);
  expect(box.height).toBeGreaterThanOrEqual(backdrop.height - 1);
}

test('note-preview full-screen button opens the note and links to the editor', async ({ page }) => {
  await page.goto('./modules/wiki/zqwy/');
  const preview = page.locator('.note-preview[id="note-animals-spider"]');
  await expect(preview).toBeVisible({ timeout: 15000 });

  const fullscreenButton = preview.locator('button[data-zqwy-action="fullscreen"]');
  await expect(fullscreenButton).toBeVisible();
  await fullscreenButton.click();

  const view = page.locator('.ze-view-dialog');
  await expect(view).toBeVisible();
  await expectFullViewport(view);
  await expect(view.locator('.ze-view-body')).toContainText('ползают ли паучки');

  // Full-screen reading opens the markdown editor for the same note.
  await view.locator('[data-zv-action="edit"]').click();
  const editor = page.locator('.ze-dialog:not(.ze-view-dialog)');
  await expect(editor).toBeVisible();
  await expect(editor.locator('.ze-textarea')).toHaveValue(/ползают ли паучки/);

  // The editor itself can expand to the full viewport and collapse back.
  const toggle = editor.locator('[data-ze-action="fullscreen"]');
  await toggle.click();
  await expect(editor).toHaveClass(/is-fullscreen/);
  await expectFullViewport(editor);
  await toggle.click();
  await expect(editor).not.toHaveClass(/is-fullscreen/);

  await page.keyboard.press('Escape');
  await expect(page.locator('.ze-dialog')).toHaveCount(0);
});

test('Escape closes the full-screen note view', async ({ page }) => {
  await page.goto('./modules/wiki/zqwy/');
  const preview = page.locator('.note-preview[id="note-animals-spider"]');
  await expect(preview).toBeVisible({ timeout: 15000 });
  await preview.locator('button[data-zqwy-action="fullscreen"]').click();
  await expect(page.locator('.ze-view-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.ze-view-dialog')).toHaveCount(0);
});

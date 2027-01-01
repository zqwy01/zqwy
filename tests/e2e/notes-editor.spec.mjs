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
  await page.evaluate(() => window.scrollTo(0, 0));
  const preview = page.locator('.note-preview[id="note-animals-spider"]');
  await expect(preview).toBeVisible({ timeout: 15000 });

  const fullscreenButton = preview.locator('button[data-zqwy-action="fullscreen"]');
  await expect(fullscreenButton).toBeVisible();
  await fullscreenButton.click();

  const view = page.locator('.ze-view-dialog');
  await expect(view).toBeVisible();
  await expectFullViewport(view);
  await expect(view.locator('.ze-view-body')).toContainText('ползают ли паучки');

  // The sticky logo/search row must never pop above the full-screen note.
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

  // Full-screen reading opens the markdown editor for the same note.
  await view.locator('[data-zv-action="edit"]').click();
  const editor = page.locator('.ze-dialog:not(.ze-view-dialog)');
  await expect(editor).toBeVisible();
  await expect(editor.locator('.ze-textarea')).toHaveValue(/ползают ли паучки/);

  // The editor itself can expand to the full viewport and collapse back.
  const toggle = editor.locator('[data-ze-action="fullscreen"]');
  await toggle.click();
  await expect(editor).toHaveClass(/is-fullscreen/);
  await expect(editor).toHaveAttribute('data-ze-reveal', 'expand');
  await expectFullViewport(editor);
  await toggle.click();
  await expect(editor).not.toHaveClass(/is-fullscreen/);
  await expect(editor).not.toHaveAttribute('data-ze-reveal');

  await page.keyboard.press('Escape');
  await expect(page.locator('.ze-dialog')).toHaveCount(0);
  await expect(page.locator('body')).not.toHaveClass(/ze-overlay-open/);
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

test('blog stays frozen while a full-screen note scrolls', async ({ page }) => {
  await page.goto('./modules/wiki/zqwy/');
  const preview = page.locator('.note-preview[id="note-it-osi-application-software-note-editor-zqwy-structure"]');
  await expect(preview).toBeVisible({ timeout: 15000 });
  await preview.locator('button[data-zqwy-action="fullscreen"]').click();
  await expect(page.locator('.ze-view-dialog')).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/ze-overlay-open/);

  const blogY = await page.evaluate(() => window.scrollY);
  const box = await page.locator('.ze-view-body').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 600);
  await expect.poll(() => page.evaluate(() => document.querySelector('.ze-view-body').scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(blogY);

  // Wheel over the outer edge must not chain into the frozen blog either.
  await page.mouse.move(2, 2);
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => window.scrollY)).toBe(blogY);

  await page.keyboard.press('Escape');
  await expect(page.locator('.ze-view-dialog')).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveClass(/ze-overlay-open/);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 300);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(blogY);
});

test('live preview renders markdown headings including the first # line', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('./modules/wiki/zqwy/');
  const preview = page.locator('.note-preview[id="note-animals-spider"]');
  await expect(preview).toBeVisible({ timeout: 15000 });
  await preview.locator('button[data-zqwy-action="edit"]').first().click();

  const editor = page.locator('.ze-dialog:not(.ze-view-dialog)');
  await expect(editor).toBeVisible();
  await expect(editor.locator('.ze-preview')).toContainText('ползают ли паучки');

  await editor.locator('.ze-textarea').fill('---\ncreated: 2020-05-06\nmodified: 2020-05-06\n---\n\n# привет');
  await expect(editor.locator('.ze-preview h2')).toHaveText('привет');
  await expect(editor.locator('.ze-preview')).not.toContainText('created:');

  await page.keyboard.press('Escape');
  await expect(page.locator('.ze-dialog')).toHaveCount(0);
});

test('blog feed is chronological and shows created and modified dates', async ({ page }) => {
  await page.goto('./modules/wiki/zqwy/');
  const cards = page.locator('.blog-feed .note-preview-date');
  await expect(cards.first()).toBeVisible({ timeout: 15000 });
  const texts = (await cards.allTextContents()).map((text) => text.replace(/\s+/g, ' ').trim());
  expect(texts.length).toBeGreaterThan(10);
  const created = [];
  for (const text of texts) {
    const match = /^created: (\d{4}-\d{2}-\d{2}) \/ modified: (\d{4}-\d{2}-\d{2})$/.exec(text);
    expect(match, `unexpected note-preview-date: ${text}`).not.toBeNull();
    created.push(match[1]);
  }
  expect(created).toEqual([...created].sort().reverse());
});

test('edit dialog has the same date fields as create and syncs front matter', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('./modules/wiki/zqwy/');
  const preview = page.locator('.note-preview[id="note-animals-spider"]');
  await expect(preview).toBeVisible({ timeout: 15000 });
  await preview.locator('button[data-zqwy-action="edit"]').first().click();

  const editor = page.locator('.ze-dialog:not(.ze-view-dialog)');
  await expect(editor).toBeVisible();
  const createdInput = editor.locator('.ze-created-input');
  const modifiedInput = editor.locator('.ze-modified-input');
  await expect(createdInput).toBeVisible();
  await expect(modifiedInput).toBeVisible();
  await expect(createdInput).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
  await expect(modifiedInput).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);

  await createdInput.fill('2019-03-04');
  await expect(editor.locator('.ze-textarea')).toHaveValue(/created: 2019-03-04/);
  await modifiedInput.fill('2020-04-05');
  await expect(editor.locator('.ze-textarea')).toHaveValue(/modified: 2020-04-05/);

  await page.keyboard.press('Escape');
  await expect(page.locator('.ze-dialog')).toHaveCount(0);
});

test('Blog Timeline has a New note button with an inline mini composer and full editor expansion', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('./modules/wiki/zqwy/');
  const blogHead = page.locator('.blog-head');
  await expect(blogHead).toBeVisible({ timeout: 15000 });

  const toggle = blogHead.locator('[data-zqwy-inline-toggle]');
  await expect(toggle).toBeVisible();
  await expect(toggle).toContainText('New note');

  const composer = page.locator('.note-inline-composer');
  await expect(composer).toBeHidden();
  await toggle.click();
  await expect(composer).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');

  await composer.locator('[data-zqwy-inline-title]').fill('Черновик из таймлайна');
  await composer.locator('[data-zqwy-inline-text]').fill('Короткая заметка');

  // Expanding from the mini form carries the entered values into the full editor.
  await composer.locator('[data-zqwy-inline-expand]').click();
  const editor = page.locator('.ze-dialog:not(.ze-view-dialog)');
  await expect(editor).toBeVisible();
  await expect(editor.locator('.ze-title-input')).toHaveValue('Черновик из таймлайна');
  await expect(editor.locator('.ze-textarea')).toHaveValue(/Короткая заметка/);
  await expect(composer).toBeHidden();

  await page.keyboard.press('Escape');
  await expect(page.locator('.ze-dialog')).toHaveCount(0);

  // Closing the inline composer animates before hiding it.
  await toggle.click();
  await expect(composer).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(composer).toBeHidden();
});

test('a newly created note card animates into view after reload', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('zqwy.newNoteSlug.v1', 'animals-spider'));
  await page.goto('./modules/wiki/zqwy/');
  const card = page.locator('.note-preview[id="note-animals-spider"]');
  await expect(card).toBeVisible({ timeout: 15000 });
  await expect(card).toHaveClass(/note-preview-new/);
});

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

test('editor switches between split and combined live-preview modes with per-line source reveal', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('./modules/wiki/zqwy/');
  const preview = page.locator('.note-preview[id="note-animals-spider"]');
  await expect(preview).toBeVisible({ timeout: 15000 });
  await preview.locator('button[data-zqwy-action="edit"]').first().click();

  const editor = page.locator('.ze-dialog:not(.ze-view-dialog)');
  await expect(editor).toBeVisible();
  const splitBtn = editor.locator('[data-ze-mode="split"]');
  const liveBtn = editor.locator('[data-ze-mode="live"]');
  const panes = editor.locator('.ze-panes');

  await expect(panes).toHaveAttribute('data-view-mode', 'split');
  await expect(splitBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(liveBtn).toHaveAttribute('aria-pressed', 'false');
  await expect(editor.locator('.ze-pane-source')).toBeVisible();
  await expect(editor.locator('.ze-pane-live')).toBeHidden();

  const sample = [
    '---',
    'created: 2020-05-06',
    'modified: 2020-05-06',
    '---',
    '',
    '# Alpha **bold** heading',
    '',
    'Plain *italic* line',
    '',
    '- first item',
    '- second item',
    '',
    '```js',
    'const x = 1;',
    '```',
    '',
  ].join('\n');

  await editor.locator('.ze-textarea').fill(sample);
  await liveBtn.click();

  await expect(panes).toHaveAttribute('data-view-mode', 'live');
  await expect(liveBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(splitBtn).toHaveAttribute('aria-pressed', 'false');
  await expect(editor.locator('.ze-pane-source')).toBeHidden();
  await expect(editor.locator('.ze-pane-preview')).toBeHidden();
  await expect(editor.locator('.ze-pane-live')).toBeVisible();

  // Single-column layout fills the panes area on desktop and mobile alike.
  const livePaneBox = await editor.locator('.ze-pane-live').boundingBox();
  const panesBox = await panes.boundingBox();
  expect(livePaneBox.width).toBeGreaterThanOrEqual(panesBox.width - 1);
  expect(livePaneBox.height).toBeGreaterThanOrEqual(panesBox.height - 1);

  const lineAt = (n) => editor.locator(`.ze-live-line[data-line="${n}"]`);
  // Front matter always stays raw.
  await expect(lineAt(1)).toHaveClass(/is-raw/);
  await expect(lineAt(1)).toHaveText('created: 2020-05-06');

  // Click line 7: only that line reveals its Markdown source.
  await lineAt(7).click({ position: { x: 24, y: 8 } });
  await expect(lineAt(7)).toHaveClass(/is-raw/);
  await expect(lineAt(7)).toHaveText('Plain *italic* line');

  // Non-active lines render formatted Markdown without syntax markers.
  await expect(lineAt(5)).toHaveClass(/is-rendered/);
  await expect(lineAt(5)).toHaveClass(/is-heading/);
  await expect(lineAt(5).locator('strong')).toHaveText('bold');
  await expect(lineAt(5)).toHaveText('Alpha bold heading');
  await expect(lineAt(9)).toHaveClass(/is-list/);
  await expect(lineAt(9)).toHaveText('first item');
  // Code fence lines are hidden and code body styled while caret is outside.
  await expect(lineAt(12)).toHaveClass(/is-collapsed/);
  await expect(lineAt(13)).toHaveClass(/is-code/);
  await expect(lineAt(13)).toHaveText('const x = 1;');

  // Move caret into the heading -> heading shows raw markup, paragraph re-renders.
  await lineAt(5).locator('strong').click();
  await expect(lineAt(5)).toHaveClass(/is-raw/);
  await expect(lineAt(5)).toHaveText('# Alpha **bold** heading');
  await expect(lineAt(7)).toHaveClass(/is-rendered/);
  await expect(lineAt(7).locator('em')).toHaveText('italic');
  await expect(lineAt(7)).toHaveText('Plain italic line');

  // Keyboard caret movement (ArrowDown) moves the reveal to the next line.
  await page.keyboard.press('ArrowDown');
  await expect(lineAt(5)).toHaveClass(/is-rendered/);
  await expect(lineAt(6)).toHaveClass(/is-raw/);

  // Clicking inside a code block reveals the whole fenced block including fences.
  await lineAt(13).click({ position: { x: 16, y: 8 } });
  await expect(lineAt(12)).toHaveClass(/is-raw/);
  await expect(lineAt(12)).toHaveText('```js');
  await expect(lineAt(13)).toHaveClass(/is-raw/);
  await expect(lineAt(14)).toHaveClass(/is-raw/);

  // Switching back to split preserves exact Markdown and refreshes preview.
  await splitBtn.click();
  await expect(panes).toHaveAttribute('data-view-mode', 'split');
  await expect(editor.locator('.ze-pane-source')).toBeVisible();
  await expect(editor.locator('.ze-textarea')).toHaveValue(sample);
  await expect(editor.locator('.ze-preview h2')).toHaveText('Alpha bold heading');
  await expect(editor.locator('.ze-preview em')).toHaveText('italic');

  // Mode choice persists across closing and reopening the editor.
  await liveBtn.click();
  await expect(panes).toHaveAttribute('data-view-mode', 'live');
  await page.keyboard.press('Escape');
  await expect(page.locator('.ze-dialog')).toHaveCount(0);
  await preview.locator('button[data-zqwy-action="edit"]').first().click();
  const reopened = page.locator('.ze-dialog:not(.ze-view-dialog)');
  await expect(reopened).toBeVisible();
  await expect(reopened.locator('.ze-panes')).toHaveAttribute('data-view-mode', 'live');
  await expect(reopened.locator('.ze-pane-live')).toBeVisible();
  await reopened.locator('[data-ze-mode="split"]').click();
  await expect(reopened.locator('.ze-panes')).toHaveAttribute('data-view-mode', 'split');
  await page.keyboard.press('Escape');
  await expect(page.locator('.ze-dialog')).toHaveCount(0);
});

test('combined live-preview mode edits text and syncs toolbar, undo/redo, and date fields', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('./modules/wiki/zqwy/');
  const preview = page.locator('.note-preview[id="note-animals-spider"]');
  await expect(preview).toBeVisible({ timeout: 15000 });
  await preview.locator('button[data-zqwy-action="edit"]').first().click();

  const editor = page.locator('.ze-dialog:not(.ze-view-dialog)');
  await expect(editor).toBeVisible();
  await editor.locator('.ze-textarea').fill([
    '---',
    'created: 2020-05-06',
    '---',
    '',
    'Alpha beta',
    '',
    'Gamma delta',
    '',
    '- item one',
    '',
  ].join('\n'));
  await editor.locator('[data-ze-mode="live"]').click();
  await expect(editor.locator('.ze-panes')).toHaveAttribute('data-view-mode', 'live');

  const lineAt = (n) => editor.locator(`.ze-live-line[data-line="${n}"]`);
  const textarea = editor.locator('.ze-textarea');
  const taValue = () => textarea.inputValue();

  // Select "Gamma" (5 chars) with the keyboard on line 6.
  await lineAt(6).click({ position: { x: 16, y: 8 } });
  await expect(lineAt(6)).toHaveClass(/is-raw/);
  await page.keyboard.press('Home');
  await page.keyboard.down('Shift');
  for (let i = 0; i < 5; i += 1) await page.keyboard.press('ArrowRight');
  await page.keyboard.up('Shift');
  await expect.poll(() => page.evaluate(() => window.getSelection().toString())).toBe('Gamma');

  // Toolbar Bold wraps exactly the selected range without losing live selection.
  await editor.locator('[data-ze-action="bold"]').click();
  await expect(lineAt(6)).toHaveText('**Gamma** delta');
  expect((await taValue()).split('\n')[6]).toBe('**Gamma** delta');

  // Undo / redo keyboard shortcuts work from the live surface.
  await page.keyboard.press('Control+z');
  await expect(lineAt(6)).toHaveText('Gamma delta');
  await page.keyboard.press('Control+y');
  await expect(lineAt(6)).toHaveText('**Gamma** delta');

  // Moving to another line renders the bold span inline and reveals that line.
  await lineAt(4).click({ position: { x: 16, y: 8 } });
  await expect(lineAt(4)).toHaveClass(/is-raw/);
  await expect(lineAt(6)).toHaveClass(/is-rendered/);
  await expect(lineAt(6).locator('strong')).toHaveText('Gamma');
  await expect(lineAt(6)).toHaveText('Gamma delta');

  // Typing Markdown directly in live mode updates textarea and renders on leave.
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('## New **heading**');
  await expect(lineAt(5)).toHaveClass(/is-raw/);
  await expect(lineAt(5)).toHaveText('## New **heading**');
  await page.keyboard.press('ArrowDown');
  await expect(lineAt(5)).toHaveClass(/is-heading/);
  await expect(lineAt(5).locator('strong')).toHaveText('heading');
  await expect(lineAt(5)).toHaveText('New heading');
  expect((await taValue()).split('\n')[5]).toBe('## New **heading**');

  // Line-prefix toolbar buttons replace the line span instead of duplicating text.
  await lineAt(4).click({ position: { x: 16, y: 8 } });
  await editor.locator('[data-ze-action="h1"]').click();
  await expect(lineAt(4)).toHaveText('# Alpha beta');

  // Typing a newline then Enter continues list markers; Tab indents the line.
  const itemLine = editor.locator('.ze-live-line.is-list', { hasText: 'item one' });
  await itemLine.click({ position: { x: 20, y: 8 } });
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('item two');
  expect((await taValue())).toMatch(/- item one\n- item two/);
  // Select characters across both list lines to test multi-line Tab indent.
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.down('Shift');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.up('Shift');
  await page.keyboard.press('Tab');
  expect((await taValue())).toMatch(/ {2}- item one\n {2}- item two/);

  // Date input changes reflect in the raw front matter of the live surface.
  await editor.locator('.ze-created-input').fill('2019-03-04');
  await expect(lineAt(1)).toHaveText('created: 2019-03-04');
  await expect(textarea).toHaveValue(/created: 2019-03-04/);

  // Split view shows the same edited document rendered by the server preview.
  await editor.locator('[data-ze-mode="split"]').click();
  await expect(editor.locator('.ze-preview')).toContainText('New heading');
  await expect(editor.locator('.ze-preview')).toContainText('item two');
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

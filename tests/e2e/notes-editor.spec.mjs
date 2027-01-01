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

test('editor fullscreen exit shrinks back cleanly and keeps controls clickable', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('./modules/wiki/zqwy/');

  const preview = page.locator('.note-preview[id="note-animals-spider"]');
  await expect(preview).toBeVisible({ timeout: 15000 });
  await preview.locator('button[data-zqwy-action="edit"]').first().click();
  const editor = page.locator('.ze-dialog:not(.ze-view-dialog)');
  const toggle = editor.locator('[data-ze-action="fullscreen"]');
  await expect(editor).toBeVisible();
  await expect.poll(() => editor.evaluate((el) => getComputedStyle(el).clipPath)).toBe('none');
  const windowedBox = await editor.boundingBox();

  const expectCleanWindowedAndClickable = async () => {
    await expect(editor).toBeVisible();
    await expect(editor).not.toHaveClass(/is-fullscreen/);
    await expect(editor).not.toHaveAttribute('data-ze-reveal', /./);
    await expect.poll(() => editor.evaluate((el) => getComputedStyle(el).clipPath)).toBe('none');
    await expect.poll(() => editor.evaluate((el) => el.getAnimations().length)).toBe(0);
    const probe = await editor.evaluate((dlg) => {
      const bd = dlg.parentElement;
      const out = { backdropFullscreen: bd.classList.contains('is-fullscreen'), hits: {} };
      for (const sel of ['[data-ze-action="fullscreen"]', '[data-ze-action="close"]', '[data-ze-action="save"]']) {
        const btn = dlg.querySelector(sel);
        const r = btn.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        out.hits[sel] = Boolean(hit && (hit === btn || btn.contains(hit)));
      }
      const r = dlg.getBoundingClientRect();
      out.rect = { x: r.x, y: r.y, width: r.width, height: r.height };
      return out;
    });
    expect(probe.backdropFullscreen).toBe(false);
    expect(Object.values(probe.hits).every(Boolean)).toBe(true);
    for (const key of ['x', 'y', 'width', 'height']) {
      expect(Math.abs(probe.rect[key] - windowedBox[key])).toBeLessThanOrEqual(2);
    }
  };

  // 1. Enter fullscreen: reveals via clip-path to the full viewport.
  await toggle.click();
  await expect(editor).toHaveClass(/is-fullscreen/);
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expectFullViewport(editor);
  await expect.poll(() => editor.evaluate((el) => getComputedStyle(el).clipPath)).toBe('none');
  await expect.poll(() => editor.evaluate((el) => el.getAnimations().length)).toBe(0);

  // 2. Exit fullscreen via ⤡: shrinks symmetrically back and leaves no forwards clip.
  await toggle.click();
  const collapseProbe = await editor.evaluate((dlg) => {
    const anim = dlg.getAnimations().find((a) => a.effect.getKeyframes().some((f) => 'clipPath' in f));
    return {
      reveal: dlg.dataset.zeReveal || null,
      hasAnim: Boolean(anim),
      lastClip: anim ? anim.effect.getKeyframes().filter((f) => f.clipPath).pop().clipPath : null,
    };
  });
  expect(collapseProbe.reveal).toBe('collapse');
  expect(collapseProbe.hasAnim).toBe(true);
  expect(collapseProbe.lastClip).toMatch(/^inset\(/);
  await expectCleanWindowedAndClickable();

  // Clicking ⛶ again right after collapse works (button is not covered by backdrop).
  await toggle.click();
  await expect(editor).toHaveClass(/is-fullscreen/);
  await expect.poll(() => editor.evaluate((el) => el.getAnimations().length)).toBe(0);

  // 3. Escape in fullscreen exits fullscreen (preserves edited text) rather than closing.
  await editor.locator('.ze-textarea').fill('---\ncreated: 2020-05-06\n---\n\nEscaped text stays');
  await page.keyboard.press('Escape');
  await expectCleanWindowedAndClickable();
  await expect(editor.locator('.ze-textarea')).toHaveValue(/Escaped text stays/);

  // 4. Rapid toggling mid-expand and mid-collapse never strands clip-path or overlays.
  await editor.evaluate(async (dlg) => {
    const btn = dlg.querySelector('[data-ze-action="fullscreen"]');
    for (let i = 0; i < 4; i += 1) {
      btn.click();
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
  });
  await expectCleanWindowedAndClickable();

  // 5. Escape when windowed closes the editor (accept dirty confirm), releases scroll lock.
  await page.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);
  await expect(page.locator('.ze-backdrop')).toHaveCount(0);
  await expect(page.locator('body')).not.toHaveClass(/ze-overlay-open/);

  // 6. Reduced motion: expand/collapse and Escape exit fullscreen are instant and unclipped.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await preview.locator('button[data-zqwy-action="edit"]').first().click();
  await expect(editor).toBeVisible();
  await toggle.click();
  await expect(editor).toHaveClass(/is-fullscreen/);
  expect(await editor.evaluate((el) => getComputedStyle(el).clipPath)).toBe('none');
  await page.keyboard.press('Escape');
  await expect(editor).not.toHaveClass(/is-fullscreen/);
  await expect(editor).toHaveCount(1);
  expect(await editor.evaluate((el) => getComputedStyle(el).clipPath)).toBe('none');
  await editor.locator('[data-ze-action="close"]').click();
  await expect(editor).toHaveCount(0);
});

test('note editor dialog animates opening from its trigger and closing back to it', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('./modules/wiki/zqwy/');

  const preview = page.locator('.note-preview[id="note-animals-spider"]');
  await expect(preview).toBeVisible({ timeout: 15000 });
  const editButton = preview.locator('button[data-zqwy-action="edit"]').first();
  const editor = page.locator('.ze-dialog:not(.ze-view-dialog)');
  const backdrop = page.locator('.ze-backdrop:not(.ze-view-backdrop)');

  await editButton.click();

  // 1. Open transition runs via clip-path on the dialog and opacity on the backdrop.
  await expect(backdrop).toHaveAttribute('data-ze-motion', 'open');
  const openProbe = await editor.evaluate((dialogEl) => {
    const bd = dialogEl.parentElement;
    const clipAnim = dialogEl.getAnimations().find((a) => a.effect?.getKeyframes().some((f) => 'clipPath' in f));
    return {
      hasClipAnim: Boolean(clipAnim),
      backdropAnims: bd.getAnimations().length,
      clipNow: getComputedStyle(dialogEl).clipPath,
      width: dialogEl.getBoundingClientRect().width,
    };
  });
  expect(openProbe.hasClipAnim).toBe(true);
  expect(openProbe.backdropAnims).toBeGreaterThan(0);
  expect(openProbe.clipNow).not.toBe('none');
  await expect(editor.locator('.ze-textarea')).toHaveValue(/ползают ли паучки/);

  // Once open finishes, no clip-path or transition styles linger on the dialog.
  await expect(backdrop).not.toHaveAttribute('data-ze-motion', 'open');
  const settled = await editor.evaluate((el) => ({
    anims: el.getAnimations().length,
    clip: getComputedStyle(el).clipPath,
  }));
  expect(settled).toEqual({ anims: 0, clip: 'none' });

  // 2. Close via ✕ animates collapse before removing DOM and keeps scroll lock until then.
  await editor.locator('[data-ze-action="close"]').click();
  const closingProbe = await page.evaluate(() => {
    const bd = document.querySelector('.ze-backdrop:not(.ze-view-backdrop)');
    if (!bd) return { present: false };
    const dlg = bd.querySelector('.ze-dialog');
    const clipAnim = dlg.getAnimations().find((a) => a.effect?.getKeyframes().some((f) => 'clipPath' in f));
    const frames = clipAnim ? clipAnim.effect.getKeyframes().map((f) => f.clipPath) : [];
    const fade = bd.getAnimations().map((a) => a.effect.getKeyframes().map((f) => f.opacity)).flat();
    return {
      present: true,
      closingClass: bd.classList.contains('is-closing'),
      motion: bd.getAttribute('data-ze-motion'),
      pointerEvents: getComputedStyle(bd).pointerEvents,
      inert: bd.inert,
      dialogCount: document.querySelectorAll('.ze-dialog').length,
      rect: dlg.getBoundingClientRect().toJSON(),
      clipFrames: frames,
      fades: fade,
      locked: document.documentElement.classList.contains('ze-overlay-open'),
    };
  });
  expect(closingProbe.present).toBe(true);
  expect(closingProbe.closingClass).toBe(true);
  expect(closingProbe.motion).toBe('close');
  expect(closingProbe.pointerEvents).toBe('none');
  expect(closingProbe.inert).toBe(true);
  expect(closingProbe.locked).toBe(true);
  expect(closingProbe.clipFrames.length).toBeGreaterThanOrEqual(2);
  expect(closingProbe.fades.some((v) => Number(v) === 0)).toBe(true);

  const parseInsets = (s) => {
    const m = String(s).match(/inset\(([^)]*)\)/);
    if (!m) return null;
    const boxPart = m[1].split(/\s+round\s+/)[0].trim();
    const vals = boxPart.match(/-?[\d.]+px/g)?.map((v) => parseFloat(v)) || [];
    if (!vals.length || vals.length > 4) return null;
    const [t, r = t, b = t, l = r] = vals;
    return [t, r, b, l];
  };
  const firstIn = parseInsets(closingProbe.clipFrames[0]);
  const lastIn = parseInsets(closingProbe.clipFrames[closingProbe.clipFrames.length - 1]);
  expect(firstIn).not.toBeNull();
  expect(lastIn).not.toBeNull();
  const r = closingProbe.rect;
  const visibleWidth = (insets) => r.width - insets[1] - insets[3];
  expect(visibleWidth(lastIn)).toBeLessThan(visibleWidth(firstIn));

  await expect(editor).toHaveCount(0);
  await expect(page.locator('body')).not.toHaveClass(/ze-overlay-open/);
  await expect(page.locator('html')).not.toHaveClass(/ze-overlay-open/);

  // 3. Escape mid-open reverses the transition cleanly and restores focus to the trigger.
  await editButton.click();
  await expect(backdrop).toHaveAttribute('data-ze-motion', 'open');
  await page.waitForTimeout(40);
  await page.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);
  await expect(page.locator('.ze-backdrop')).toHaveCount(0);
  await expect(page.locator('body')).not.toHaveClass(/ze-overlay-open/);
  await expect(page.locator('html')).not.toHaveClass(/ze-overlay-open/);
  expect(await editButton.evaluate((el) => document.activeElement === el)).toBe(true);

  // 4. Reopening during close passes straight through the non-interactive closing layer.
  await editButton.click();
  await expect(editor).toBeVisible();
  await editor.locator('[data-ze-action="close"]').click();
  await editButton.click();
  await expect(editor).toHaveCount(1);
  await expect(editor.locator('.ze-textarea')).toHaveValue(/ползают ли паучки/);
  await expect.poll(() => page.locator('.ze-backdrop').count()).toBe(1);
  await expect(page.locator('body')).toHaveClass(/ze-overlay-open/);

  // Fullscreen toggle mid-open cancels the entrance clip without competing animations.
  await page.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);
  await editButton.click();
  await expect(backdrop).toHaveAttribute('data-ze-motion', 'open');
  await editor.locator('[data-ze-action="fullscreen"]').click();
  await expect(editor).toHaveClass(/is-fullscreen/);
  await expect(editor).toHaveAttribute('data-ze-reveal', 'expand');
  await expectFullViewport(editor);

  await page.keyboard.press('Escape');
  await expect(editor).not.toHaveClass(/is-fullscreen/);
  await expect(editor).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);
  await expect(page.locator('.ze-backdrop')).toHaveCount(0);

  // 5. Reduced motion opens and closes immediately with no transition layers.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await editButton.click();
  await expect(editor).toBeVisible();
  const reducedOpen = await backdrop.evaluate((bd) => ({
    motion: bd.getAttribute('data-ze-motion'),
    anims: bd.getAnimations({ subtree: true }).length,
  }));
  expect(reducedOpen).toEqual({ motion: null, anims: 0 });

  await page.keyboard.press('Escape');
  const reducedClosedImmediately = await page.evaluate(() => ({
    dialogs: document.querySelectorAll('.ze-dialog').length,
    backdrops: document.querySelectorAll('.ze-backdrop').length,
    locked: document.body.classList.contains('ze-overlay-open') || document.documentElement.classList.contains('ze-overlay-open'),
  }));
  expect(reducedClosedImmediately).toEqual({ dialogs: 0, backdrops: 0, locked: false });
});

test('split and live preview mode switching animates and cleans up transition layers', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('./modules/wiki/zqwy/');
  await page.evaluate(() => {
    localStorage.removeItem('zqwy.notesEditor.viewMode.v1');
  });
  await page.reload();

  const preview = page.locator('.note-preview[id="note-animals-spider"]');
  await expect(preview).toBeVisible({ timeout: 15000 });
  await preview.locator('button[data-zqwy-action="edit"]').first().click();

  const editor = page.locator('.ze-dialog:not(.ze-view-dialog)');
  await expect(editor).toBeVisible();
  const panes = editor.locator('.ze-panes');
  const splitBtn = editor.locator('[data-ze-mode="split"]');
  const liveBtn = editor.locator('[data-ze-mode="live"]');
  const sample = ['# Animated heading', '', 'Some **bold** text', '- item one', '- item two'].join('\n');
  await editor.locator('.ze-textarea').fill(sample);
  await splitBtn.click();

  // 1. Split -> Live starts an animated transition and applies target DOM state immediately.
  await liveBtn.click();
  const toLive = await panes.evaluate((el) => ({
    transition: el.getAttribute('data-view-transition'),
    paneGhosts: el.querySelectorAll('.ze-pane-ghost').length,
    splitterGhosts: el.querySelectorAll('.ze-splitter-ghost').length,
    liveAnims: el.querySelector('.ze-pane-live')?.getAnimations().length || 0,
    liveHidden: el.querySelector('.ze-pane-live')?.hidden,
    sourceHidden: el.querySelector('.ze-pane-source')?.hidden,
  }));
  expect(toLive.transition).toBe('split-to-live');
  expect(toLive.paneGhosts).toBe(2);
  expect(toLive.splitterGhosts).toBe(1);
  expect(toLive.liveAnims).toBeGreaterThan(0);
  expect(toLive.liveHidden).toBe(false);
  expect(toLive.sourceHidden).toBe(true);
  // Ghost clones must not collide with real pane selectors.
  await expect(editor.locator('.ze-pane-source')).toHaveCount(1);
  await expect(editor.locator('.ze-pane-preview')).toHaveCount(1);
  await expect(editor.locator('.ze-pane-live')).toHaveCount(1);
  await expect(editor.locator('.ze-splitter')).toHaveCount(1);

  await expect.poll(() => panes.evaluate((el) => el.getAttribute('data-view-transition'))).toBeNull();
  await expect(editor.locator('.ze-pane-ghost, .ze-splitter-ghost')).toHaveCount(0);
  const liveSettled = await editor.locator('.ze-pane-live').evaluate((el) => ({
    clipPath: getComputedStyle(el).clipPath,
    anims: el.getAnimations().length,
  }));
  expect(liveSettled.clipPath).toBe('none');
  expect(liveSettled.anims).toBe(0);

  // 2. Live -> Split runs the curtain reveal and restores clean styles afterwards.
  await splitBtn.click();
  const toSplit = await panes.evaluate((el) => ({
    transition: el.getAttribute('data-view-transition'),
    paneGhosts: el.querySelectorAll('.ze-pane-ghost').length,
    sourceHidden: el.querySelector('.ze-pane-source')?.hidden,
    previewHidden: el.querySelector('.ze-pane-preview')?.hidden,
    splitterOpacityAnimating: (el.querySelector('.ze-splitter')?.getAnimations().length || 0) > 0,
  }));
  expect(toSplit.transition).toBe('live-to-split');
  expect(toSplit.paneGhosts).toBe(2);
  expect(toSplit.sourceHidden).toBe(false);
  expect(toSplit.previewHidden).toBe(false);
  expect(toSplit.splitterOpacityAnimating).toBe(true);

  await expect.poll(() => panes.evaluate((el) => el.getAttribute('data-view-transition'))).toBeNull();
  await expect(editor.locator('.ze-pane-ghost, .ze-splitter-ghost')).toHaveCount(0);
  await expect(editor.locator('.ze-splitter')).toHaveCSS('opacity', '1');
  await expect(editor.locator('.ze-textarea')).toHaveValue(sample);

  // 3. Rapid mode toggling interrupts the previous transition without leaving ghosts.
  await liveBtn.click();
  await page.waitForTimeout(50);
  await splitBtn.click();
  await liveBtn.click();
  await page.waitForTimeout(30);
  await splitBtn.click();
  await expect.poll(() => panes.evaluate((el) => el.getAttribute('data-view-transition'))).toBeNull();
  await expect(editor.locator('.ze-pane-ghost, .ze-splitter-ghost')).toHaveCount(0);
  await expect(panes).toHaveAttribute('data-view-mode', 'split');
  await expect(editor.locator('.ze-textarea')).toHaveValue(sample);

  // 4. Reduced motion disables transition layers and clip animations entirely.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await liveBtn.click();
  const reducedInfo = await panes.evaluate((el) => ({
    transition: el.getAttribute('data-view-transition'),
    ghosts: el.querySelectorAll('.ze-pane-ghost, .ze-splitter-ghost').length,
    liveAnims: el.querySelector('.ze-pane-live')?.getAnimations().length || 0,
  }));
  expect(reducedInfo).toEqual({ transition: null, ghosts: 0, liveAnims: 0 });
  await expect(editor.locator('.ze-pane-live')).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // 5. Closing mid-animation removes all transition ghosts with the dialog.
  await splitBtn.click();
  await page.waitForTimeout(40);
  await page.keyboard.press('Escape');
  await expect(page.locator('.ze-dialog')).toHaveCount(0);
  await expect(page.locator('.ze-pane-ghost, .ze-splitter-ghost')).toHaveCount(0);
});

test('split mode has a draggable divider that resizes Markdown and preview panes', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('./modules/wiki/zqwy/');
  await page.evaluate(() => {
    localStorage.removeItem('zqwy.notesEditor.viewMode.v1');
    localStorage.removeItem('zqwy.notesEditor.splitRatio.v1');
  });
  await page.reload();

  const openEditor = async () => {
    const preview = page.locator('.note-preview[id="note-animals-spider"]');
    await expect(preview).toBeVisible({ timeout: 15000 });
    await preview.locator('button[data-zqwy-action="edit"]').first().click();
    const editor = page.locator('.ze-dialog:not(.ze-view-dialog)');
    await expect(editor).toBeVisible();
    return editor;
  };

  let editor = await openEditor();
  const stacked = (page.viewportSize()?.width || 1366) <= 820;
  const splitter = editor.locator('.ze-splitter');
  const panes = editor.locator('.ze-panes');
  const paneSource = editor.locator('.ze-pane-source');
  const panePreview = editor.locator('.ze-pane-preview');

  await expect(panes).toHaveAttribute('data-view-mode', 'split');
  await expect(splitter).toBeVisible();
  await expect(splitter).toHaveAttribute('role', 'separator');
  await expect(splitter).toHaveAttribute('aria-orientation', stacked ? 'horizontal' : 'vertical');
  await expect(splitter).toHaveAttribute('aria-valuenow', '50');

  const sizeOf = async (locator) => {
    const box = await locator.boundingBox();
    expect(box).not.toBeNull();
    return box;
  };
  const measure = async () => {
    const s = await sizeOf(paneSource);
    const p = await sizeOf(panePreview);
    return stacked ? { a: s.height, b: p.height, box: s } : { a: s.width, b: p.width, box: s };
  };

  const initial = await measure();
  expect(Math.abs(initial.a - initial.b)).toBeLessThanOrEqual(4);

  const dragBy = async (dx, dy) => {
    const sp = await sizeOf(splitter);
    const sx = sp.x + sp.width / 2;
    const sy = sp.y + sp.height / 2;
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(sx + dx, sy + dy, { steps: 8 });
    await page.mouse.up();
  };

  // Drag divider to enlarge the first pane (Markdown) and shrink preview.
  const delta = stacked ? 60 : 120;
  await dragBy(stacked ? 0 : delta, stacked ? delta : 0);

  const enlarged = await measure();
  expect(enlarged.a).toBeGreaterThan(initial.a + delta - 4);
  expect(enlarged.a).toBeLessThan(initial.a + delta + 4);
  expect(enlarged.b).toBeLessThan(initial.b - delta + 4);
  expect(enlarged.b).toBeGreaterThan(initial.b - delta - 4);

  const savedRaw = await page.evaluate(() => localStorage.getItem('zqwy.notesEditor.splitRatio.v1'));
  const saved = JSON.parse(savedRaw);
  const panesBox = await sizeOf(panes);
  const expectedPct = stacked
    ? ((enlarged.a + 5) / (panesBox.height - 10)) * 100
    : ((enlarged.a + 5) / (panesBox.width - 10)) * 100;
  expect(saved[stacked ? 'y' : 'x']).toBeGreaterThan(expectedPct - 2);
  expect(saved[stacked ? 'y' : 'x']).toBeLessThan(expectedPct + 2);

  // Clamping prevents either pane from collapsing below 20%.
  await dragBy(stacked ? 0 : panesBox.width, stacked ? panesBox.height : 0);
  await expect(splitter).toHaveAttribute('aria-valuenow', '80');
  const clamped = await measure();
  expect(clamped.b / (clamped.a + clamped.b)).toBeGreaterThan(0.18);

  // Keyboard arrows adjust the focused separator and persist the ratio.
  await splitter.focus();
  const beforeKey = await measure();
  await page.keyboard.press(stacked ? 'ArrowUp' : 'ArrowLeft');
  const afterKey = await measure();
  expect(afterKey.a).toBeLessThan(beforeKey.a - 2);

  // Live mode hides the divider and gives the live surface the full panes area.
  await editor.locator('[data-ze-mode="live"]').click();
  await expect(splitter).toBeHidden();
  const liveBox = await sizeOf(editor.locator('.ze-pane-live'));
  const fullPanesBox = await sizeOf(panes);
  expect(liveBox.width).toBeGreaterThanOrEqual(fullPanesBox.width - 1);
  expect(liveBox.height).toBeGreaterThanOrEqual(fullPanesBox.height - 1);

  // Switching back to split restores the saved ratio (not 50/50).
  await editor.locator('[data-ze-mode="split"]').click();
  await expect(splitter).toBeVisible();
  const restoredAfterLive = await measure();
  expect(Math.abs(restoredAfterLive.a - afterKey.a)).toBeLessThanOrEqual(3);

  // Double-click resets the active axis to 50/50.
  await splitter.dblclick();
  await expect(splitter).toHaveAttribute('aria-valuenow', '50');
  const reset = await measure();
  expect(Math.abs(reset.a - reset.b)).toBeLessThanOrEqual(4);

  // Split ratio persists across closing and reopening the editor.
  await dragBy(stacked ? 0 : -80, stacked ? -45 : 0);
  const beforeClose = await measure();
  await page.keyboard.press('Escape');
  await expect(page.locator('.ze-dialog')).toHaveCount(0);

  editor = await openEditor();
  await expect(editor.locator('.ze-panes')).toHaveAttribute('data-view-mode', 'split');
  const afterReopen = await (async () => {
    const s = await editor.locator('.ze-pane-source').boundingBox();
    return stacked ? s.height : s.width;
  })();
  expect(Math.abs(afterReopen - beforeClose.a)).toBeLessThanOrEqual(3);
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

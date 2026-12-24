import { test, expect } from '@playwright/test';

const SETTINGS_KEY = 'zqwy.site.settings.v1';

async function gotoHome(page) {
  await page.goto('./');
  await waitForPageReady(page);
  await expect(page.locator('#menuOpenButton')).toBeVisible();
  await expect(page.locator('#siteSearchInput')).toBeVisible();
}

async function openMenu(page) {
  const menu = page.locator('#siteMenu');
  if (await menu.getAttribute('aria-hidden') === 'false') return;
  await page.locator('#menuOpenButton').click();
  await expect(menu).toHaveAttribute('aria-hidden', 'false');
}

async function openSection(page, toggleSelector) {
  await openMenu(page);
  const toggle = page.locator(toggleSelector).first();
  await toggle.scrollIntoViewIfNeeded();
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') {
    await toggle.click();
  }
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
}

async function waitForPageReady(page) {
  await page.locator('.page-entering').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  await page.waitForFunction(
    () => document.documentElement.dataset.zqwyReady === 'true',
    null,
    { timeout: 10000 }
  );
}

async function runGlobalSearch(page, query) {
  const input = page.locator('#siteSearchInput');
  await input.fill(query);
  await input.press('Enter');
  const results = page.locator('#search-results .search-result-item');
  await expect(results.first()).toBeVisible({ timeout: 15000 });
  return results;
}

test.describe('critical user flows', () => {
  test('home search -> SPA note navigation -> back -> settings persist + deep link', async ({ page }) => {
    await gotoHome(page);

    const results = await runGlobalSearch(page, 'whoami');
    const preferred = results.filter({ hasText: /whoami|bio/i }).first();
    const target = (await preferred.count()) ? preferred : results.first();
    await target.locator('a').first().click();

    await expect(page).toHaveURL(/\/modules\/wiki\/zqwy\/.+\.html/);
    await expect(page.locator('.notes-article, article').first()).toBeVisible();

    // Back to home/catalog via logo back-link.
    await page.locator('a[data-back]#menuOpenButton').click();
    await expect(page).toHaveURL(/\/(dev\/)?(\?.*)?$/);
    await expect(page.locator('#siteMenu')).toHaveAttribute('aria-hidden', 'false');

    // Change language/theme and save.
    await openSection(page, '[data-toggle="cat-settings"]');
    await openSection(page, '[data-toggle="cat-appearance"]');
    const lightTheme = page.locator('label:has(input[name="theme"][value="light"])');
    await lightTheme.scrollIntoViewIfNeeded();
    await lightTheme.click();
    await expect(page.locator('input[name="theme"][value="light"]')).toBeChecked();
    const languageSelect = page.locator('select[name="language"]');
    await languageSelect.scrollIntoViewIfNeeded();
    await languageSelect.selectOption('ru');
    await expect(languageSelect).toHaveValue('ru');
    const remember = page.locator('input[name="rememberQuery"]');
    if (!(await remember.isChecked())) {
      await page.locator('label:has(input[name="rememberQuery"])').click();
    }
    await expect(remember).toBeChecked();
    await page.locator('#site-settings-form button[type="submit"]').click();
    await expect(page.locator('#settings-saved')).not.toBeEmpty();

    const settings = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), SETTINGS_KEY);
    expect(settings).toMatchObject({ language: 'ru', theme: 'light', rememberQuery: true });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    // Remembered query should survive reload.
    await page.goto('./');
    await waitForPageReady(page);
    await runGlobalSearch(page, 'whoami');
    await page.reload();
    await waitForPageReady(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
    await expect(page.locator('#siteSearchInput')).toHaveValue('whoami');

    // Deep link directly to a note page.
    await page.goto('./modules/wiki/zqwy/bio-whoami.html');
    await expect(page).toHaveURL(/bio-whoami\.html/);
    await expect(page.locator('.notes-article, article').first()).toBeVisible();
  });

  test('music catalog: select album, play track, repeat navigation', async ({ page }) => {
    await gotoHome(page);
    await openSection(page, '[data-toggle="cat-music"]');
    await page.locator('a.site-menu-link[href*="modules/music/"]').first().click();
    await expect(page).toHaveURL(/\/modules\/music\//);
    await expect(page.locator('button[data-album]').first()).toBeVisible({ timeout: 15000 });

    const albums = page.locator('button[data-album]');
    const count = await albums.count();
    const targetAlbum = count > 1 ? albums.nth(1) : albums.first();
    await targetAlbum.click();
    await expect(page.locator('.music-track-button').first()).toBeVisible({ timeout: 15000 });

    // Play first track; player bar should appear.
    await page.locator('.music-track-button').first().click();
    await expect(page.locator('.player-bar')).toBeVisible();
    await expect(page.locator('.music-track.is-active').first()).toBeVisible();

    // Repeat navigation: back to home, then open music again and interact.
    await page.locator('a[data-back]#menuOpenButton').click();
    await expect(page).toHaveURL(/\/(dev\/)?(\?.*)?$/);
    await openSection(page, '[data-toggle="cat-music"]');
    await page.locator('a.site-menu-link[href*="modules/music/"]').first().click();
    await expect(page).toHaveURL(/\/modules\/music\//);
    await expect(page.locator('button[data-album]').first()).toBeVisible({ timeout: 15000 });
    await page.locator('button[data-album]').first().click();
    await page.locator('.music-track-button').first().click();
    await expect(page.locator('.music-track.is-active').first()).toBeVisible();
  });

  test('graph: loads, search/filter interaction, deep link + browser back', async ({ page }) => {
    await page.goto('./modules/wiki/graph/');
    await waitForPageReady(page);
    await expect(page.locator('#graphHost')).toBeVisible();
    await expect(page.locator('#graphHost canvas, #graphHost svg').first()).toBeVisible({ timeout: 15000 });

    // Search/filter interaction.
    await page.locator('#graphSearchToggle').click({ force: true });
    const input = page.locator('#graphSearch');
    await expect(input).toBeVisible();
    await input.fill('bio');
    await input.press('Enter');
    await expect(page.locator('#graphHost')).toBeVisible();

    // Navigate to a note deep link and back.
    await page.goto('./modules/wiki/zqwy/bio-whoami.html');
    await expect(page).toHaveURL(/bio-whoami\.html/);
    await expect(page.locator('.notes-article, article').first()).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/modules\/wiki\/graph\//);
    await expect(page.locator('#graphHost')).toBeVisible();
  });
});

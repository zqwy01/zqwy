import { test, expect } from '@playwright/test';

test('search inside open page highlights matches and supports repeat navigation', async ({ page }) => {
  await page.goto('./modules/wiki/zqwy/bio-whoami.html');
  await page.waitForFunction(() => document.documentElement.dataset.zqwyReady === 'true');
  await page.locator('.search-mode-toggle[data-search-mode="wiki"]').waitFor({ state: 'attached', timeout: 10000 });
  await page.locator('.page-entering').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  await expect(page.locator('.notes-article, article').first()).toBeVisible();

  const input = page.locator('#siteSearchInput');
  await expect(input).toBeVisible();

  // This page is in wiki scope; turn wiki mode off so the search runs as an in-page mark.
  const wikiToggle = page.locator('.search-mode-toggle[data-search-mode="wiki"]');
  if (await wikiToggle.count()) {
    const pressed = await wikiToggle.getAttribute('aria-pressed');
    if (pressed === 'true') await wikiToggle.click();
  }

  // Pick a word that is present in visible text.
  await input.fill('musician');
  await input.press('Enter');

  // In-page search marks matches with mark.zqwy-search-word.
  await expect(page.locator('mark.zqwy-search-word').first()).toBeVisible({ timeout: 10000 });

  // Repeat navigation: go home and back to same note via direct deep link.
  await page.goto('./');
  await expect(page.locator('#menuOpenButton')).toBeVisible();
  await page.goto('./modules/wiki/zqwy/bio-whoami.html');
  await expect(page.locator('.notes-article, article').first()).toBeVisible();
  await expect(page.locator('#siteSearchInput')).toBeVisible();
});

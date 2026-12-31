import { expect, test } from '@playwright/test';
import fs from 'node:fs';

const target = process.env.E2E_TARGET === 'dist' ? 'dist' : 'dev';

function pageExists(urlPath) {
  const relative = urlPath.replace(/^\.\//, '');
  const file = target === 'dist'
    ? `dist/${relative}index.html`
    : `dev/${relative}index.html`;
  return fs.existsSync(file);
}

test.describe('first paint', () => {
  // The translated copy is applied by menu.js after the DOM is parsed. Blocking
  // that module leaves exactly what the browser paints before i18n runs, so a
  // regression back to Russian fallback text in HTML is caught here.
  test('home page starts in English before i18n loads', async ({ page }) => {
    await page.route('**/scripts/menu.js', (route) => route.abort());
    await page.goto('./', { waitUntil: 'domcontentloaded' });

    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('.home-heading')).toHaveText(/Search across my data/);
    await expect(page.locator('#siteSearchInput')).toHaveAttribute('placeholder', 'Search');
  });

  // Secondary pages used to ship Russian text in their static HTML and only
  // switched to English once their own i18n modules had loaded.
  test('nested pages start in English before i18n loads', async ({ page }) => {
    await page.route('**/*.js', (route) => route.abort());
    const pages = [
      ['./modules/wiki/zqwy/', /zqwy — notes/],
      ['./modules/wiki/zqwy/bio-whoami.html', /zqwy — notes/],
      ['./modules/wiki/obsidian/', /zqwy — obsidian/],
      ['./modules/wiki/dictionary/', /zqwy — dictionary/],
      ['./modules/wiki/graph/', /zqwy — notes graph/],
      ['./modules/links/', /zqwy — links/],
      ['./modules/music/', /zqwy — music/],
      ['./modules/radio/', /zqwy — radio/],
      ['./modules/game/', /zqwy — games/],
      ['./modules/other/', /zqwy — other/],
      ['./modules/other/clock/', /zqwy — clock/],
      ['./photo/draw/', /zqwy — draw/],
    ].filter(([path]) => pageExists(path));

    expect(pages.length, 'no matching pages found for first-paint check').toBeGreaterThan(0);

    for (const [path, title] of pages) {
      await page.goto(path, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('html'), path).toHaveAttribute('lang', 'en');
      await expect(page.locator('.home-title').first(), path).toHaveText(title);
      await expect(page.locator('#siteSearchInput'), path).toHaveAttribute('placeholder', 'Search');
    }
  });
});

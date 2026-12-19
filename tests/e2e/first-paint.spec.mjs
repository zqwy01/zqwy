import { expect, test } from '@playwright/test';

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
});

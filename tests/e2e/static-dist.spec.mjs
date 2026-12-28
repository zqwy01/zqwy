import { test, expect } from '@playwright/test';

test('dist build serves home and deep links without dev editor', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('#menuOpenButton')).toBeVisible();
  await expect(page.locator('script[src*="notes-editor"]')).toHaveCount(0);

  await page.goto('./modules/music/');
  await expect(page.locator('#albumList')).toBeVisible();

  await page.goto('./modules/wiki/graph/');
  await expect(page.locator('#graphHost')).toBeVisible();

  await page.goto('./modules/wiki/zqwy/bio-whoami.html');
  await expect(page.locator('.notes-article, article')).toBeVisible();
});

import { test, expect } from '@playwright/test';

const firstAlbum = '008008008';
const secondAlbum = 'algiz';

async function waitForLoadedImage(page, selector, srcPart) {
  const image = page.locator(selector);
  await expect(image).toBeVisible();
  await expect(image).toHaveAttribute('src', new RegExp(srcPart));
  await page.waitForFunction((sel) => {
    const img = document.querySelector(sel);
    return !!img && img.complete && img.naturalWidth > 0 && img.currentSrc === img.src;
  }, selector);
}

test.describe('album cover switching', () => {
  // The PWA service worker in dist/ serves cached covers before page.route can
  // delay them; block it so both dev and dist exercise the same network path.
  test.use({ serviceWorkers: 'block' });

  test('catalog cover, full-screen viewer and player cover all switch to the new release', async ({ page }) => {
    await page.goto('./modules/music/');
    await expect(page.locator(`button[data-album="${firstAlbum}"]`)).toBeVisible({ timeout: 15000 });

    await page.locator(`button[data-album="${firstAlbum}"]`).click();
    await waitForLoadedImage(page, '#albumCoverImg', firstAlbum);

    // First release in the full-screen viewer.
    await page.locator('#albumCover').click();
    await waitForLoadedImage(page, '#coverLightboxImg', firstAlbum);
    await page.keyboard.press('Escape');
    await expect(page.locator('#coverLightbox')).toBeHidden();

    // Switching releases must replace the cached cover everywhere.
    await page.locator(`button[data-album="${secondAlbum}"]`).click();
    await waitForLoadedImage(page, '#albumCoverImg', secondAlbum);

    await page.locator('#albumCover').click();
    await waitForLoadedImage(page, '#coverLightboxImg', secondAlbum);
    await page.keyboard.press('Escape');
    await expect(page.locator('#coverLightbox')).toBeHidden();

    // Playing a track from the selected release updates the universal player.
    await page.locator('.music-track-button').first().click();
    await expect(page.locator('.player-bar')).toBeVisible();
    await waitForLoadedImage(page, '#playerCover', secondAlbum);
  });

  test('the previous cover is not left on screen while the next one loads', async ({ page }) => {
    await page.goto('./modules/music/');
    await expect(page.locator(`button[data-album="${firstAlbum}"]`)).toBeVisible({ timeout: 15000 });
    await page.locator(`button[data-album="${firstAlbum}"]`).click();
    await waitForLoadedImage(page, '#albumCoverImg', firstAlbum);

    await page.route(`**/src/covers/${secondAlbum}/**`, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 700));
      await route.continue();
    });

    await page.locator(`button[data-album="${secondAlbum}"]`).click();
    // As soon as the target src changes, the old artwork must be cleared.
    await expect(page.locator('#albumCoverImg')).toHaveAttribute('src', new RegExp(secondAlbum), { timeout: 5000 });
    await expect(page.locator('#albumCoverImg')).toBeHidden();
    await expect(page.locator('#albumCoverLetter')).toBeVisible();

    // When the delayed response arrives, only the new cover is revealed.
    await expect(page.locator('#albumCoverImg')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#albumCoverLetter')).toBeHidden();
    await page.waitForFunction(() => {
      const img = document.getElementById('albumCoverImg');
      return !!img && img.complete && img.naturalWidth > 0 && /algiz/.test(img.src);
    });
  });
});

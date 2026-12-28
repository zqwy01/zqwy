import { test, expect } from '@playwright/test';

// Prevent PWA service worker registration from triggering a first-visit reload
// mid-assertion when running against the built dist/ tree.
test.use({ serviceWorkers: 'block' });

async function openPlayerSettings(page) {
  await page.waitForFunction(() => !!window.zqwyPlayer, null, { timeout: 15000 });
  await page.evaluate(() => window.zqwyPlayer.openSettings());
  const panel = page.locator('#playerSettings');
  await expect(panel).toBeVisible();
  return panel;
}

async function openCompressorCard(page) {
  const panel = await openPlayerSettings(page);
  const card = panel.locator('[data-fx-setting="compressor"]');
  await expect(card).toBeVisible();
  const collapse = card.locator('[data-fx-collapse]');
  if ((await collapse.getAttribute('aria-expanded')) !== 'true') await collapse.click();
  await expect(card.locator('.fx-body')).toBeVisible();
  return card;
}

test.describe('player compressor effect', () => {
  test('appears in FX settings, draws curve, handles drag/sliders, persists and shares', async ({ page }) => {
    await page.goto('./modules/music/');
    const card = await openCompressorCard(page);
    await expect(card.locator('[data-player-i18n="compressorEnable"]')).toHaveText(/компрессор|compressor|kompresor|kompressor/i);

    // First card in the FX chain section, before distortion.
    const fxSection = card.locator('xpath=..');
    await expect(fxSection.locator(':scope > .fx-setting[data-fx-setting]').first()).toHaveAttribute('data-fx-setting', 'compressor');

    // Disabled by default: sliders locked, summary shows fallback defaults.
    const thresholdSlider = card.locator('[data-player-setting="compressorThreshold"]');
    await expect(thresholdSlider).toBeDisabled();
    await expect(card.locator('.fx-value')).toHaveText('-24 dB / 4.0:1');

    // Enabling unlocks controls.
    await card.locator('[data-player-setting="compressorEnabled"]').check();
    await expect(thresholdSlider).toBeEnabled();
    await expect(card).not.toHaveClass(/is-disabled/);

    // Slider input updates state, summary and localStorage synchronously.
    await thresholdSlider.evaluate((el) => {
      el.value = '-30';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect(card.locator('.fx-value')).toHaveText('-30 dB / 4.0:1');

    // Canvas drag updates threshold (x) and ratio (y) and keeps card enabled.
    const canvas = card.locator('canvas.fx-visual');
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.2, { steps: 5 });
    await page.mouse.up();
    const afterDrag = await page.evaluate(async () => {
      const { P } = await import('./scripts/player/context.js');
      return {
        enabled: P.state.compressorEnabled,
        threshold: P.state.compressorThreshold,
        ratio: P.state.compressorRatio,
      };
    });
    expect(afterDrag.enabled).toBe(true);
    expect(afterDrag.threshold).toBeGreaterThan(-20);
    expect(afterDrag.ratio).toBeGreaterThan(15);

    // All compressor keys persist to saved state.
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('zqwy.player.state.v1') || '{}'));
    expect(saved.compressorEnabled).toBe(true);
    expect(saved.compressorThreshold).toBe(afterDrag.threshold);
    expect(saved.compressorRatio).toBe(afterDrag.ratio);
    for (const key of ['compressorAttack', 'compressorRelease', 'compressorKnee', 'compressorMakeup', 'compressorMix']) {
      expect(Number.isFinite(saved[key])).toBe(true);
    }

    // Reload restores compressor settings into the rebuilt form.
    await page.reload();
    const panel = await openPlayerSettings(page);
    const restoredCard = panel.locator('[data-fx-setting="compressor"]');
    await expect(restoredCard.locator('[data-player-setting="compressorEnabled"]')).toBeChecked();
    await expect(restoredCard.locator('[data-player-setting="compressorThreshold"]')).toHaveValue(String(afterDrag.threshold));
    await expect(restoredCard.locator('.fx-value')).toHaveText(`${afterDrag.threshold} dB / ${afterDrag.ratio.toFixed(1)}:1`);

    // Share link carries compressor settings to a fresh page.
    const shareUrl = await page.evaluate(async () => {
      const { P } = await import('./scripts/player/context.js');
      return P.buildShareUrl();
    });
    const fresh = await page.context().newPage();
    await fresh.goto(shareUrl);
    await fresh.waitForFunction(() => !!window.zqwyPlayer, null, { timeout: 15000 });
    const sharedState = await fresh.evaluate(async () => {
      const { P } = await import('./scripts/player/context.js');
      return { enabled: P.state.compressorEnabled, threshold: P.state.compressorThreshold, ratio: P.state.compressorRatio };
    });
    expect(sharedState).toEqual({ enabled: true, threshold: afterDrag.threshold, ratio: afterDrag.ratio });
    await fresh.close();
  });

  test('compressor DSP chain reduces dynamics above threshold, respects mix/makeup, draws matching curve math', async ({ page }) => {
    await page.goto('./modules/music/');
    await page.waitForFunction(() => !!window.zqwyPlayer, null, { timeout: 15000 });

    const result = await page.evaluate(async () => {
      const { P } = await import('./scripts/player/context.js');
      const sampleRate = 44100;
      const seconds = 2;
      const render = async (fxOverrides) => {
        const context = new OfflineAudioContext(1, sampleRate * seconds, sampleRate);
        const buffer = context.createBuffer(1, sampleRate * seconds, sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) {
          // Quiet (-34 dBFS peak) first second, loud (-1.5 dBFS peak) second second.
          const amp = i < sampleRate ? 0.02 : 0.84;
          data[i] = amp * Math.sin((2 * Math.PI * 1000 * i) / sampleRate);
        }
        const source = context.createBufferSource();
        source.buffer = buffer;
        const settings = {
          fx: {
            ...Object.fromEntries(Object.entries(P.FX_RANGES).map(([k, r]) => [k, r.fallback])),
            eqEnabled: false,
            limiterEnabled: false,
            compressorEnabled: false,
            ...fxOverrides,
          },
        };
        P.connectOfflineFxChain(context, source, context.destination, settings);
        source.start(0);
        const rendered = await context.startRendering();
        const out = rendered.getChannelData(0);
        const rms = (startSec, endSec) => {
          let sum = 0;
          const from = Math.floor(startSec * sampleRate);
          const to = Math.floor(endSec * sampleRate);
          for (let i = from; i < to; i++) sum += out[i] * out[i];
          return Math.sqrt(sum / (to - from));
        };
        return { quietRms: rms(0.2, 0.9), loudRms: rms(1.3, 1.95) };
      };

      const baseFx = {
        compressorThreshold: -20,
        compressorRatio: 12,
        compressorKnee: 0,
        compressorAttack: 0.003,
        compressorRelease: 0.1,
        compressorMakeup: 0,
        compressorMix: 1,
      };
      const dry = await render({});
      const compressed = await render({ ...baseFx, compressorEnabled: true });
      const bypassed = await render({ ...baseFx, compressorEnabled: true, compressorMix: 0 });
      const makeup = await render({ ...baseFx, compressorEnabled: true, compressorMakeup: 12 });
      const softKnee = await render({ ...baseFx, compressorEnabled: true, compressorKnee: 24 });

      return {
        dry,
        compressed,
        bypassed,
        makeup,
        softKnee,
        curve: {
          below: P.compressorCurveAt(-40, -24, 4, 12),
          atThreshold: P.compressorCurveAt(-24, -24, 4, 12),
          hardKnee: P.compressorCurveAt(-12, -24, 4, 0),
          softMid: P.compressorCurveAt(-18, -24, 4, 12),
          softEnd: P.compressorCurveAt(-12, -24, 4, 12),
          softAboveEnd: P.compressorCurveAt(0, -24, 4, 12),
        },
      };
    });

    // Loud signal above threshold is strongly attenuated; quiet signal below threshold is untouched.
    expect(result.compressed.loudRms).toBeLessThan(result.dry.loudRms * 0.3);
    expect(result.compressed.loudRms).toBeGreaterThan(0);
    expect(result.compressed.quietRms).toBeGreaterThan(result.dry.quietRms * 0.97);
    expect(result.compressed.quietRms).toBeLessThan(result.dry.quietRms * 1.03);

    // Dynamic range between loud and quiet shrinks substantially.
    const dryCrestRatio = result.dry.loudRms / result.dry.quietRms;
    const wetCrestRatio = result.compressed.loudRms / result.compressed.quietRms;
    expect(wetCrestRatio).toBeLessThan(dryCrestRatio * 0.25);

    // mix = 0 passes dry signal; +12 dB makeup multiplies wet amplitude by ~4x; knee softens onset.
    expect(result.bypassed.loudRms).toBeGreaterThan(result.dry.loudRms * 0.95);
    expect(result.bypassed.loudRms).toBeLessThan(result.dry.loudRms * 1.05);
    expect(result.makeup.loudRms / result.compressed.loudRms).toBeGreaterThan(3.8);
    expect(result.makeup.loudRms / result.compressed.loudRms).toBeLessThan(4.2);
    expect(result.softKnee.loudRms).toBeGreaterThan(result.compressed.loudRms);
    expect(result.softKnee.loudRms).toBeLessThan(result.dry.loudRms);

    // Canvas curve math: exact unity below threshold and continuous soft knee.
    expect(result.curve.below).toBeCloseTo(-40, 5);
    expect(result.curve.atThreshold).toBeCloseTo(-24, 5);
    expect(result.curve.hardKnee).toBeCloseTo(-21, 5);
    expect(result.curve.softMid).toBeCloseTo(-19.125, 5);
    expect(result.curve.softEnd).toBeCloseTo(-16.5, 5);
    expect(result.curve.softAboveEnd).toBeCloseTo(-13.5, 5);
  });
});

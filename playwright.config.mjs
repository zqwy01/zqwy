import { defineConfig, devices } from '@playwright/test';
import fs from 'node:fs';

const target = process.env.E2E_TARGET === 'dist' ? 'dist' : 'dev';
const port = Number(process.env.E2E_PORT || 4173);
const baseURL = target === 'dist'
  ? `http://127.0.0.1:${port}`
  : `http://127.0.0.1:${port}/dev/`;

const webServer = target === 'dist'
  ? {
      command: `python3 -m http.server ${port} --bind 127.0.0.1 --directory dist`,
      url: `http://127.0.0.1:${port}/`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    }
  : {
      command: `DEV_ALLOW_WRITE=1 PORT=${port} HOST=127.0.0.1 node scripts/dev-server.mjs`,
      url: `http://127.0.0.1:${port}/dev/`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    };

const systemChrome = ['/usr/bin/google-chrome-stable', '/usr/bin/google-chrome', '/usr/bin/chromium-browser', '/usr/bin/chromium']
  .find((p) => fs.existsSync(p));
const useSystemChrome = !process.env.CI && !!systemChrome;

// The clean app has no personal notes, albums, or covers from zqwy-data.
// Scenarios that require this data run only when src/ is attached (in the
// working data repository or via with-data.sh).
const hasUserData = fs.existsSync('src/notes');
const dataDependentSpecs = [
  '**/covers.spec.mjs',
  '**/happy-path.spec.mjs',
  '**/note-fullscreen.spec.mjs',
  '**/notes-editor.spec.mjs',
  '**/page-search.spec.mjs',
  '**/static-dist.spec.mjs',
];

export default defineConfig({
  testDir: './tests/e2e',
  testIgnore: hasUserData ? [] : dataDependentSpecs,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL,
    trace: 'on-first-retry',
    ...(useSystemChrome ? { launchOptions: { executablePath: systemChrome } } : {}),
  },
  webServer,
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 900 } },
    },
    {
      name: 'mobile',
      use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } },
    },
  ],
});

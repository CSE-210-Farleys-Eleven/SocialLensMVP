import { defineConfig } from '@playwright/test';

// Whole-app browser tests (tests/app/): the built app with a fake sign-in server and fake network.
// Separate from playwright.config.ts (the adapters' browser tests), so that suite and its CI job
// do not need the web build. Run with: npm run test:app
const PORT = 4174;

export default defineConfig({
  testDir: 'tests/app',
  testMatch: '**/*.e2e.ts',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-app' }]] : 'list',
  outputDir: 'test-results/app',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    channel: process.env.PW_CHANNEL || undefined,
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: {
    command: 'npm --prefix web run preview:e2e',
    url: `http://127.0.0.1:${PORT}/test.html`,
    reuseExistingServer: !process.env.CI,
  },
});

import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser',
  testMatch: 'travel-reviews.spec.ts',
  workers: 1,
  timeout: 240000,
  expect: { timeout: 15000 },
  outputDir: 'test-results/travel-reviews',
  use: { baseURL: 'http://127.0.0.1:3319', browserName: 'chromium', channel: 'msedge', headless: true, screenshot: 'on' },
  webServer: {
    command: 'npm run dev -- --webpack --hostname 127.0.0.1 --port 3319',
    url: 'http://127.0.0.1:3319', timeout: 360000, reuseExistingServer: false,
    env: { NEXTAUTH_SECRET: 'synthetic-travel-reviews-secret', NEXTAUTH_URL: 'http://127.0.0.1:3319', NEXT_TELEMETRY_DISABLED: '1' },
  },
});

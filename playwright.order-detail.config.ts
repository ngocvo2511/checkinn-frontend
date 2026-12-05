import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser',
  testMatch: 'order-detail.spec.ts',
  workers: 1,
  timeout: 240000,
  expect: { timeout: 15000 },
  outputDir: 'test-results/order-detail',
  use: { baseURL: 'http://127.0.0.1:3318', browserName: 'chromium', channel: 'msedge', headless: true, screenshot: 'on' },
  webServer: {
    command: 'npm run dev -- --webpack --hostname 127.0.0.1 --port 3318',
    url: 'http://127.0.0.1:3318', timeout: 360000, reuseExistingServer: false,
    env: { NEXTAUTH_SECRET: 'synthetic-order-detail-secret', NEXTAUTH_URL: 'http://127.0.0.1:3318', NEXT_TELEMETRY_DISABLED: '1' },
  },
});

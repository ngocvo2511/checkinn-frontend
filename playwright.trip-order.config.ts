import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser',
  testMatch: 'trip-order.spec.ts',
  workers: 1,
  retries: 1,
  timeout: 120000,
  expect: { timeout: 15000 },
  outputDir: 'test-results/trip-order',
  use: { baseURL: 'http://127.0.0.1:3317', browserName: 'chromium', channel: 'msedge', headless: true, screenshot: 'on' },
  webServer: {
    command: 'npm run dev -- --webpack --hostname 127.0.0.1 --port 3317',
    url: 'http://127.0.0.1:3317', timeout: 120000, reuseExistingServer: false,
    env: { NEXTAUTH_SECRET: 'synthetic-trip-order-secret', NEXTAUTH_URL: 'http://127.0.0.1:3317', NEXT_TELEMETRY_DISABLED: '1' },
  },
});

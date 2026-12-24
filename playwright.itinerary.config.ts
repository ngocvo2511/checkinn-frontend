import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser',
  testMatch: ['itinerary.spec.ts', 'trip-edit.spec.ts'],
  workers: 1,
  timeout: 120000,
  expect: { timeout: 15000 },
  outputDir: 'test-results/itinerary',
  use: { baseURL: 'http://127.0.0.1:3341', browserName: 'chromium', channel: process.env.PLAYWRIGHT_CHANNEL ?? 'msedge', headless: true, screenshot: 'on' },
  webServer: {
    command: 'npm run dev -- --webpack --hostname 127.0.0.1 --port 3341',
    url: 'http://127.0.0.1:3341', timeout: 120000, reuseExistingServer: false,
    env: { NEXTAUTH_SECRET: 'synthetic-itinerary-secret', NEXTAUTH_URL: 'http://127.0.0.1:3341', NEXT_TELEMETRY_DISABLED: '1' },
  },
});

import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'./tests/browser',testMatch:'review-reward.spec.ts',workers:1,
 outputDir:'test-results/review-reward',
 use:{baseURL:'http://127.0.0.1:3314',browserName:'chromium',channel:'msedge',headless:true,screenshot:'on'},
 webServer:{command:'npm run dev -- --webpack --hostname 127.0.0.1 --port 3314',url:'http://127.0.0.1:3314',timeout:120000,reuseExistingServer:false,
  env:{NEXTAUTH_SECRET:'synthetic-review-reward-secret',NEXTAUTH_URL:'http://127.0.0.1:3314',NEXT_TELEMETRY_DISABLED:'1'}},
});

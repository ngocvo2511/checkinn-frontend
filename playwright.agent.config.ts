import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'./tests/browser',testMatch:'agent-chat.spec.ts',workers:1,timeout:60000,
 outputDir:'test-results/agent',
 use:{baseURL:'http://127.0.0.1:3327',browserName:'chromium',channel:'msedge',headless:true,screenshot:'only-on-failure'},
 webServer:{command:'npm run dev -- --webpack --hostname 127.0.0.1 --port 3327',url:'http://127.0.0.1:3327/booking',timeout:180000,reuseExistingServer:false,
  env:{NEXTAUTH_SECRET:'synthetic-agent-browser-secret',NEXTAUTH_URL:'http://127.0.0.1:3327',NEXT_TELEMETRY_DISABLED:'1'}},
});

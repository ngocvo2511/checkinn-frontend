import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'./tests/browser',testMatch:'agent-actual.spec.ts',workers:1,timeout:120000,
 outputDir:'test-results/agent-actual',
 use:{baseURL:'http://127.0.0.1:3000',browserName:'chromium',channel:'msedge',headless:true,trace:'off',screenshot:'off'},
 webServer:{command:'npm run dev -- --webpack --hostname 127.0.0.1 --port 3000',url:'http://127.0.0.1:3000',timeout:180000,reuseExistingServer:false,
  env:{NEXTAUTH_SECRET:'synthetic-agent-actual-browser-secret',NEXTAUTH_URL:'http://127.0.0.1:3000',API_INTERNAL_URL:'http://127.0.0.1:8080',NEXT_TELEMETRY_DISABLED:'1'}},
});

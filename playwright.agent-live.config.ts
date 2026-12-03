import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'./tests/browser',testMatch:process.env.CHECKINN_AGENT_LIVE_PHASE==='auth' ? 'agent-auth-actual.spec.ts' : process.env.CHECKINN_AGENT_LIVE_PHASE==='closure' ? 'agent-live-closure.spec.ts' : 'agent-live.spec.ts',workers:1,retries:0,maxFailures:1,timeout:240000,
 outputDir:'test-results/agent-live',
 use:{baseURL:'http://127.0.0.1:3000',browserName:'chromium',channel:'msedge',headless:true,trace:'off',screenshot:'off'},
 webServer:{command:'node tests/browser/start-server.mjs',url:'http://127.0.0.1:3000',timeout:60000,reuseExistingServer:false,
 env:{HOSTNAME:'127.0.0.1',PORT:'3000',NEXTAUTH_SECRET:'synthetic-agent-live-browser-secret',NEXTAUTH_URL:'http://127.0.0.1:3000',API_INTERNAL_URL:'http://127.0.0.1:8080',NEXT_TELEMETRY_DISABLED:'1'}},
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {createSessionClient} from '../lib/api/authed-fetch.ts';
import {writeSession,readExpiry,applyRefresh} from '../lib/auth/token-store.ts';
import {authUser,readAuth} from '../lib/auth/session.ts';
const base={userId:'11111111-1111-4111-8111-111111111111',role:'CUSTOMER',email:'c@example.invalid',fullName:'Synthetic Customer'};
const memory=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k),m};};
const seed=(storage,token,expiresIn)=>writeSession(storage,authUser({...base,token}),expiresIn);
const locks=()=>{let tail=Promise.resolve();return {request:(_n,cb)=>{const run=tail.then(cb);tail=run.catch(()=>{});return run;}};};
function harness({refresh,api}={}) {
  const storage=memory();const calls={refresh:0,api:[]};let signedOut=0;
  const fetchImpl=async(url,init={})=>{
    if(url.endsWith('/api/auth/refresh')){calls.refresh++;assert.equal(init.method,'POST');assert.equal(init.credentials,'include');await new Promise(r=>setTimeout(r,5));return refresh(calls.refresh);}
    const auth=new Headers(init.headers).get('Authorization');calls.api.push(auth);return api(auth);
  };
  const client=createSessionClient({storage,fetchImpl,apiRoot:'http://gw.invalid',locks:locks(),notifyAuthChanged:()=>signedOut++});
  return {storage,calls,client,signedOut:()=>signedOut};
}
const renewed=token=>Response.json({...base,token,expiresIn:900});
test('401 triggers one refresh and a single retry with the new token',async()=>{
  const h=harness({refresh:()=>renewed('new-token'),api:auth=>auth==='Bearer new-token'?Response.json({ok:true}):new Response('',{status:401})});
  seed(h.storage,'old-token',900);
  const res=await h.client.authedFetch('http://gw.invalid/api/x');
  assert.equal(res.status,200);assert.deepEqual(h.calls.api,['Bearer old-token','Bearer new-token']);
  assert.equal(h.storage.getItem('token'),'new-token');assert.equal(readAuth(h.storage).token,'new-token');
});
test('a retry that is still 401 is returned without another refresh',async()=>{
  const h=harness({refresh:()=>renewed('new-token'),api:()=>new Response('',{status:401})});
  seed(h.storage,'old-token');
  assert.equal((await h.client.authedFetch('http://gw.invalid/api/x')).status,401);assert.equal(h.calls.refresh,1);assert.equal(h.calls.api.length,2);
});
test('refresh 401 signs the user out',async()=>{
  const h=harness({refresh:()=>new Response('',{status:401}),api:()=>new Response('',{status:401})});
  seed(h.storage,'old-token',900);
  const res=await h.client.authedFetch('http://gw.invalid/api/x');
  assert.equal(res.status,401);assert.equal(h.storage.getItem('token'),null);assert.equal(h.storage.getItem('user'),null);assert.equal(h.storage.getItem('token-expires-at'),null);assert.equal(h.signedOut(),1);
});
test('refresh 503 keeps the token and surfaces the error',async()=>{
  const h=harness({refresh:()=>new Response('{}',{status:503}),api:()=>new Response('',{status:401})});
  seed(h.storage,'old-token');
  await assert.rejects(h.client.authedFetch('http://gw.invalid/api/x'),e=>e.status===503&&e.code==='DEPENDENCY_UNAVAILABLE');
  assert.equal(h.storage.getItem('token'),'old-token');assert.equal(h.signedOut(),0);
});
test('three concurrent 401s share one refresh',async()=>{
  const h=harness({refresh:()=>renewed('new-token'),api:auth=>auth==='Bearer new-token'?Response.json({}):new Response('',{status:401})});
  seed(h.storage,'old-token');
  const results=await Promise.all([1,2,3].map(()=>h.client.authedFetch('http://gw.invalid/api/x')));
  assert.deepEqual(results.map(r=>r.status),[200,200,200]);assert.equal(h.calls.refresh,1);
});
test('a tab that finds the token already rotated by another tab skips the network call',async()=>{
  const h=harness({refresh:()=>assert.fail('must not refresh'),api:auth=>auth==='Bearer other-tab-token'?Response.json({}):new Response('',{status:401})});
  seed(h.storage,'old-token');
  const inFlight=h.client.authedFetch('http://gw.invalid/api/x');
  seed(h.storage,'other-tab-token',900);
  assert.equal((await inFlight).status,200);assert.equal(h.calls.refresh,0);
});
test('expiry decides proactive refresh: missing or near-expiry tokens refresh, fresh ones do not',async()=>{
  let now=1_000_000;
  const storage=memory();
  const client=createSessionClient({storage,fetchImpl:async()=>renewed('fresh'),apiRoot:'http://gw.invalid',locks:locks(),now:()=>now});
  assert.equal(client.needsRefresh(),true);
  writeSession(storage,authUser({...base,token:'t'}),900,now);
  assert.equal(client.needsRefresh(),false);
  now+=(900-59)*1000;assert.equal(client.needsRefresh(),true);
});
test('start refreshes on load when the token is near expiry and rearms the timer',async()=>{
  const storage=memory();let refreshes=0;
  const client=createSessionClient({storage,fetchImpl:async()=>{refreshes++;return renewed('fresh');},apiRoot:'http://gw.invalid',locks:locks()});
  writeSession(storage,authUser({...base,token:'t'}),30);
  await client.start();
  assert.equal(refreshes,1);assert.equal(storage.getItem('token'),'fresh');
  assert.ok(readExpiry(storage)-Date.now()>800_000);client.stop();
});
test('start without a token tries the refresh cookie and a 401 leaves the visitor signed out',async()=>{
  const storage=memory();let refreshes=0;
  const client=createSessionClient({storage,fetchImpl:async()=>{refreshes++;return new Response('',{status:401});},apiRoot:'http://gw.invalid',locks:locks()});
  await client.start();assert.equal(refreshes,1);assert.equal(storage.getItem('token'),null);client.stop();
});
test('expiry falls back to the JWT exp claim and malformed refresh bodies are rejected',()=>{
  const storage=memory();const exp=Math.floor(Date.now()/1000)+600;
  const jwt=`h.${Buffer.from(JSON.stringify({exp})).toString('base64url')}.s`;
  seed(storage,jwt);assert.equal(readExpiry(storage),exp*1000);
  assert.equal(applyRefresh(storage,[]),null);assert.equal(storage.getItem('token'),jwt);
});
test('a successful refresh notifies same-tab listeners',async()=>{
  let notified=0;const storage=memory();seed(storage,'old-token',900);
  const client=createSessionClient({storage,fetchImpl:async()=>renewed('new-token'),apiRoot:'http://gw.invalid',locks:locks(),notifyAuthChanged:()=>notified++});
  assert.equal(await client.refreshOnce(),'new-token');assert.equal(notified,1);
});
test('a refresh 401 does not sign out a login that landed while it was in flight',async()=>{
  let notified=0;const storage=memory();seed(storage,'old-token',900);
  const client=createSessionClient({storage,fetchImpl:async()=>{seed(storage,'fresh-login-token',900);return new Response('',{status:401});},apiRoot:'http://gw.invalid',locks:locks(),notifyAuthChanged:()=>notified++});
  assert.equal(await client.refreshOnce('old-token'),'fresh-login-token');
  assert.equal(storage.getItem('token'),'fresh-login-token');assert.equal(notified,0);
});
test('stop() discards a refresh reply that arrives after logout',async()=>{
  const storage=memory();seed(storage,'old-token',900);let release;let notified=0;
  const gate=new Promise(r=>{release=r;});
  const client=createSessionClient({storage,fetchImpl:async()=>{await gate;return renewed('late-token');},apiRoot:'http://gw.invalid',locks:locks(),notifyAuthChanged:()=>notified++});
  const pending=client.refreshOnce();
  await new Promise(r=>setTimeout(r,5));
  client.stop();storage.removeItem('token');storage.removeItem('user');
  release();
  assert.equal(await pending,null);assert.equal(storage.getItem('token'),null);assert.equal(notified,0);
});
test('logout sends exactly the passed bearer, never the stored one, and never refreshes',async()=>{
  const {authApi}=await import('../lib/api/auth.ts');
  const previousFetch=globalThis.fetch,previousWindow=globalThis.window;
  const sent=[];
  globalThis.window={localStorage:{getItem:k=>k==='token'?'stored-token':null,setItem(){},removeItem(){}}};
  globalThis.fetch=async(url,init)=>{sent.push({url,auth:init.headers.Authorization,credentials:init.credentials});return new Response('',{status:401});};
  try {
    await assert.rejects(authApi.logout('rejected-token'));
    assert.deepEqual(sent.map(s=>[s.url.split('/api/')[1],s.auth,s.credentials]),[['auth/logout','Bearer rejected-token','include']]);
  } finally {globalThis.fetch=previousFetch;globalThis.window=previousWindow;}
});
test('a 1-minute token schedules one refresh about 30 s out instead of looping',async()=>{
  const realSet=globalThis.setTimeout,realClear=globalThis.clearTimeout;const delays=[];let refreshes=0;
  globalThis.setTimeout=(fn,ms,...a)=>{if(ms>=1000){delays.push(ms);return 1;}return realSet(fn,ms,...a);};
  globalThis.clearTimeout=id=>{if(id!==1)realClear(id);};
  try {
    const storage=memory();
    const client=createSessionClient({storage,fetchImpl:async()=>{refreshes++;return Response.json({...base,token:'short',expiresIn:60});},apiRoot:'http://gw.invalid',locks:locks()});
    await client.start();
    assert.equal(refreshes,1);assert.equal(delays.length,1);
    assert.ok(delays[0]>=29_000&&delays[0]<=30_100,`delay ${delays[0]}`);
  } finally {globalThis.setTimeout=realSet;globalThis.clearTimeout=realClear;}
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {validateRegulation,validateRegulationValue,regulationsApi} from '../lib/api/regulations.ts';

test('decimal validation consumes the entire input and keeps existing range policy',()=>{
  for(const value of ['2abc','0x10','NaN','Infinity','-1','1000000'])assert.notEqual(validateRegulationValue(value),null,value);
  for(const value of ['0',' 2.5 ','1e3','.5','+2','999999.99'])assert.equal(validateRegulationValue(value),null,value);
});
test('regulation conflict is actionable and contains no private backend payload',async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async()=>new Response(JSON.stringify({message:'private-synthetic-server-detail',code:'REGULATION_CONFLICT'}),{status:409});
  try {
    await assert.rejects(()=>regulationsApi.saveRegulation('SYNTHETIC',{regulationKey:'SYNTHETIC',name:'Synthetic',value:'2',active:true,version:1}),
      error=>error.status===409 && /tải lại/i.test(error.message) && !JSON.stringify(error).includes('private-synthetic-server-detail'));
  }finally{globalThis.fetch=original;}
});
test('malformed successful data is rejected instead of an empty or invalid configuration',async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async()=>new Response(JSON.stringify({unexpected:[]}));
  try {await assert.rejects(()=>regulationsApi.getRegulations());}
  finally{globalThis.fetch=original;}
});
test('every regulation request has an abort deadline covering response body consumption',async()=>{
  const original=globalThis.fetch;let signal;
  globalThis.fetch=async(url,options)=>{signal=options.signal;return new Response('[]');};
  try {assert.deepEqual(await regulationsApi.getSnapshots(),[]);assert.ok(signal instanceof AbortSignal);}
  finally{globalThis.fetch=original;}
});
async function withFetch(impl,run){
  const original=globalThis.fetch;globalThis.fetch=impl;
  try{return await run();}finally{globalThis.fetch=original;}
}
test('review reward returns points and sends a public request without authorization',async()=>{
  let url,headers;
  const fetchStub=body=>async(u,options)=>{url=String(u);headers=options.headers??{};return new Response(JSON.stringify(body));};
  assert.deepEqual(await withFetch(fetchStub({points:20}),()=>regulationsApi.getReviewReward()),{points:20});
  assert.ok(url.endsWith('/api/regulations/typed/review-reward'));
  assert.equal(Object.keys(headers).some(key=>key.toLowerCase()==='authorization'),false);
  assert.deepEqual(await withFetch(fetchStub({points:0}),()=>regulationsApi.getReviewReward()),{points:0});
});
test('review reward rejects invalid bodies',async()=>{
  for(const body of [JSON.stringify({points:-1}),JSON.stringify({points:1.5}),JSON.stringify({points:'20'}),'{}','not json']){
    await withFetch(async()=>new Response(body),()=>assert.rejects(()=>regulationsApi.getReviewReward(),
      error=>error.name==='RegulationApiError' && error.status===null,body));
  }
});
test('review reward reports HTTP and network failures',async()=>{
  await withFetch(async()=>new Response('x',{status:500}),()=>assert.rejects(()=>regulationsApi.getReviewReward(),
    error=>error.name==='RegulationApiError' && error.status===500));
  await withFetch(async()=>{throw new TypeError('network');},()=>assert.rejects(()=>regulationsApi.getReviewReward(),
    error=>error.name==='RegulationApiError' && error.status===null));
});
test('hold time is a whole number of minutes from 5 to 60; other settings keep their rule',()=>{
  const check=(regulationKey,value)=>validateRegulation({regulationKey,name:'Synthetic',value,active:true,version:1});
  for(const value of ['5',' 20 ','60'])assert.equal(check('HOLD_EXPIRY_MINUTES',value),null,value);
  for(const value of ['','4','61','15.5','1e1','-15'])assert.notEqual(check('HOLD_EXPIRY_MINUTES',value),null,value);
  assert.equal(check('COMMISSION_RATE','0.1'),null);
});

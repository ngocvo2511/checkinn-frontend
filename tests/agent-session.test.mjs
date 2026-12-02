import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AgentSession} from '../lib/agent-session.ts';
import {parseConversation,agentRequest} from '../lib/api/agent.ts';
import {ApiRequestError} from '../lib/api/request-error.ts';
const id='a'.repeat(22),ref='ref_'+'b'.repeat(32);
const view=(revision=0,patch={})=>({conversationId:id,revision,status:'SNAPSHOT',outcome:null,message:null,criteria:{},missingCriteria:[],pendingClarification:null,pendingConfirmation:null,selection:null,results:[],requiredActions:[],disclosures:[],errors:[],ingressGeneration:null,...patch});
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
test('validates actual projection and rejects malformed cards / pending tuple',()=>{
 assert.equal(parseConversation(view()).revision,0);
 // PublicAgentView.Card uses NON_NULL: review/availability cards omit reference entirely.
 assert.equal(parseConversation(view(1,{results:[{type:'REVIEW_SUMMARY',source:'REVIEW_SUMMARY',totalReviews:2,averageRating:8.5}]})).results[0].reference,undefined);
 for(const patch of [{revision:-1},{conversationId:'wrong'},{results:[{type:'HOTEL',source:'SEARCH_RESULT',reference:'hotel-id'}]}, {pendingConfirmation:{confirmationType:'OCCUPANCY',adults:0,children:0,rooms:1}},{results:[{type:'ROOM',source:'ROOM_LIST',reference:ref,referencePrice:'100'}]}])assert.throws(()=>parseConversation(view(0,patch)));
});
test('only current backend references and exact pending tuple may dispatch',async()=>{
 let calls=0;const pending={confirmationType:'OCCUPANCY',adults:2,children:0,rooms:1};
 const s=new AgentSession('token',async()=>{calls++;return view(calls-1,{results:[{type:'ROOM',source:'ROOM_LIST',reference:ref}],pendingConfirmation:pending});});await s.start();
 assert.equal(await s.send({kind:'selections',reference:'forged'}),false);
 assert.equal(await s.send({kind:'confirmations',pending:{...pending,rooms:2}}),false);assert.equal(calls,1);
 await s.send({kind:'confirmations',pending});assert.equal(calls,2);
});
test('newer request wins; late response and superseded errors ignored',async()=>{
 const a=deferred(),b=deferred();let count=0;
 const s=new AgentSession('token',async()=>++count===1?view():count===2?a.promise:b.promise);await s.start();
 const first=s.send({kind:'messages',message:'old'}),second=s.send({kind:'messages',message:'new'});
 b.resolve(view(1,{message:'new',ingressGeneration:2}));await second;a.resolve(view(2,{message:'old',ingressGeneration:1}));assert.equal(await first,false);
 assert.equal(s.snapshot().conversation.message,'new');assert.equal(s.snapshot().history.filter(x=>x.role==='assistant').length,1);
});
for(const code of ['STALE_REVISION','SESSION_BUSY','DEPENDENCY_TIMEOUT','TIMEOUT','NETWORK','SELECTION_NOT_ADMITTED'])test(`${code} reloads snapshot without replaying POST`,async()=>{
 const calls=[];const s=new AgentSession('t',async(t,i,r,c)=>{calls.push(c?.kind|| (i?'GET':'CREATE'));if(c)throw new ApiRequestError(code==='DEPENDENCY_TIMEOUT'?504:409,code,'private body');return view(i?2:0);});
 await s.start();await s.send({kind:'messages',message:'test'});assert.deepEqual(calls,['CREATE','messages','GET']);assert.equal(s.snapshot().conversation.revision,2);assert.equal(s.snapshot().history.some(x=>x.role==='assistant'),false);
});
test('lower revision never renders and failed recovery requires explicit GET',async()=>{
 let count=0;const s=new AgentSession('t',async()=>++count===1?view(3):count===2?view(2):view(3));await s.start();await s.send({kind:'messages',message:'x'});
 assert.equal(s.snapshot().conversation.revision,3);assert.equal(s.snapshot().needsReload,true);assert.equal(await s.send({kind:'messages',message:'y'}),false);await s.reload();assert.equal(s.snapshot().needsReload,false);
});
test('logout/unmount discards in-flight responses',async()=>{const d=deferred();const s=new AgentSession('t',()=>d.promise);const p=s.start();s.dispose();d.resolve(view());await p;assert.equal(s.snapshot().conversation,null);});
for(const status of [401,403,404])test(`${status} clears private history and current actions`,async()=>{let count=0;const s=new AgentSession('t',async()=>{if(++count>1)throw new ApiRequestError(status,'NOT_FOUND','');return view();});await s.start();await s.send({kind:'messages',message:'private'});assert.equal(s.snapshot().conversation,null);assert.deepEqual(s.snapshot().history,[]);});
test('transport uses JWT and exact DTO keys; no ingressGeneration or identity',async()=>{
 const original=global.fetch;const calls=[];
 global.fetch=async(url,init)=>{calls.push({url,...init});return new Response(JSON.stringify(view(1)));};
 try{await agentRequest('test-token',id,0,{kind:'confirmations',pending:{confirmationType:'OCCUPANCY',adults:2,children:0,rooms:1}});assert.equal(calls[0].headers.Authorization,'Bearer test-token');assert.deepEqual(JSON.parse(calls[0].body),{expectedRevision:0,confirmationType:'OCCUPANCY',occupancy:{adults:2,children:0,rooms:1}});}finally{global.fetch=original;}
});
test('REQUEST_SUPERSEDED is silent and cannot publish content',async()=>{
 let calls=0;const s=new AgentSession('t',async()=>{if(++calls===1)return view();throw new ApiRequestError(409,'REQUEST_SUPERSEDED','');});await s.start();await s.send({kind:'messages',message:'x'});assert.equal(s.snapshot().error,'');assert.equal(s.snapshot().conversation.revision,0);assert.equal(calls,2);
});
test('failed recovery keeps draft boundary blocked until explicit snapshot reload',async()=>{
 let calls=0;const s=new AgentSession('t',async()=>{calls++;if(calls===1)return view();if(calls===2)throw new ApiRequestError(504,'DEPENDENCY_TIMEOUT','');if(calls===3)throw new ApiRequestError(503,'UNAVAILABLE','');return view(1);});await s.start();await s.send({kind:'messages',message:'x'});assert.equal(s.snapshot().needsReload,true);assert.equal(await s.send({kind:'messages',message:'x'}),false);assert.equal(calls,3);await s.reload();assert.equal(calls,4);assert.equal(s.snapshot().needsReload,false);
});
test('body timeout remains bounded and raw response text never reaches UI',async()=>{
 const original=global.fetch;
 global.fetch=async(_url,init)=>{assert.ok(init.signal);return {ok:true,json:async()=>{throw new DOMException('private','AbortError');}};};
 try{
  await assert.rejects(agentRequest('t'),e=>e.code==='TIMEOUT' && !e.message.includes('private'));
  global.fetch=async()=>new Response('malformed');
  await assert.rejects(agentRequest('t'),e=>e.code==='INVALID_RESPONSE');
 }finally{global.fetch=original;}
});

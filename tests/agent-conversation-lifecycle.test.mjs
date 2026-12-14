// Phase 9: the open agent conversation survives a reload (only its ID, per tab and account), "Cuộc trò chuyện mới"
// closes it with DELETE, and CONVERSATION_LIMIT has its own message. Synthetic transports only; no backend.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AgentSession,ConversationMemory,CONVERSATION_STORAGE_KEY,CONVERSATION_LIMIT_MESSAGE,CLOSE_BUSY_MESSAGE,CLOSE_FAILED_MESSAGE,
 RESTORED_MESSAGE,RESTORE_FAILED_MESSAGE,accountKey,agentErrorMessage,forgetConversation} from '../lib/agent-session.ts';
import {AgentRequestError,deleteAgentConversation} from '../lib/api/agent.ts';
import {ApiRequestError} from '../lib/api/request-error.ts';

const A='aaaaaaaa-0000-4000-8000-00000000000a',B='bbbbbbbb-0000-4000-8000-00000000000b';
const id='a'.repeat(22),other='c'.repeat(22),TOKEN='eyJhbGciOiJIUzI1NiJ9.synthetic.signature';
const view=(revision=0,patch={})=>({conversationId:id,revision,status:'SNAPSHOT',outcome:null,message:null,criteria:{},missingCriteria:[],pendingClarification:null,
 pendingConfirmation:null,selection:null,results:[],requiredActions:[],disclosures:[],errors:[],ingressGeneration:null,retryable:false,suggestedReads:[],bookings:[],pendingWrite:null,writeResult:null,...patch});
const storage=()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),map:m};};
const memoryFor=async(store,subject=A)=>new ConversationMemory(store,await accountKey(subject));
/** Records every call: CREATE (POST /), GET /{id}, or the command kind. */
const transport=(calls,reply)=>async(_t,i,_r,c)=>{const call=c?c.kind:i?`GET ${i}`:'CREATE';calls.push(call);return reply(call,i);};

test('account key is a one-way hash of the subject, stable per account',async()=>{
 const a=await accountKey(A);
 assert.match(a,/^[0-9a-f]{32}$/);assert.equal(await accountKey(A),a);assert.notEqual(await accountKey(B),a);assert.ok(!a.includes(A.slice(0,8)));
});

test('a created conversation saves only its ID and account hash; reload reopens it with GET, never a resend',async()=>{
 const store=storage(),calls=[];
 const first=new AgentSession(TOKEN,transport(calls,()=>view()),{memory:memoryFor(store)});
 await first.start();
 const saved=JSON.parse(store.map.get(CONVERSATION_STORAGE_KEY));
 assert.deepEqual(Object.keys(saved).sort(),['account','conversationId']);assert.equal(saved.conversationId,id);assert.equal(saved.account,await accountKey(A));
 // F5: a new mount of the same tab and account.
 const after=new AgentSession(TOKEN,transport(calls,(call)=>call.startsWith('GET')?view(3,{criteria:{cityName:'Đà Lạt'}}):view(4,{message:'tiếp'})),{memory:memoryFor(store)});
 await after.restore();
 assert.deepEqual(calls,['CREATE',`GET ${id}`]);
 assert.equal(after.snapshot().conversation.revision,3);assert.deepEqual(after.snapshot().history,[{role:'assistant',text:RESTORED_MESSAGE}]);
 await after.start(); // opening the widget does not create another conversation
 assert.equal(await after.send({kind:'messages',message:'Gửi tiếp'}),true);
 assert.deepEqual(calls,['CREATE',`GET ${id}`,'messages']);
});

test('a start racing the restore waits for it and never creates a second conversation',async()=>{
 const store=storage(),calls=[];(await memoryFor(store)).save(id);
 const s=new AgentSession(TOKEN,transport(calls,()=>view(2)),{memory:memoryFor(store)});
 await Promise.all([s.restore(),s.start(),s.start()]);
 assert.deepEqual(calls,[`GET ${id}`]);assert.equal(s.snapshot().conversation.revision,2);
});

test('404 on restore forgets the ID silently and the next message creates a new conversation',async()=>{
 const store=storage(),calls=[];(await memoryFor(store)).save(id);
 const s=new AgentSession(TOKEN,transport(calls,(call)=>{if(call.startsWith('GET'))throw new AgentRequestError(404,'NOT_FOUND','',false);return call==='CREATE'?view(0,{conversationId:other}):view(1,{conversationId:other,message:'ok'});}),{memory:memoryFor(store)});
 await s.restore();
 const st=s.snapshot();
 assert.equal(st.conversation,null);assert.equal(st.error,'');assert.equal(st.expired,false);assert.equal(st.restorePending,false);
 assert.equal(store.map.has(CONVERSATION_STORAGE_KEY),false);
 assert.equal(await s.send({kind:'messages',message:'Tìm khách sạn ở Huế'}),true);
 assert.deepEqual(calls,[`GET ${id}`,'CREATE','messages']);
 assert.equal(JSON.parse(store.map.get(CONVERSATION_STORAGE_KEY)).conversationId,other);
});

for(const failure of [new ApiRequestError(0,'NETWORK',''),new AgentRequestError(503,'DEPENDENCY_UNAVAILABLE','',true)])test(`restore failure ${failure.code} keeps the ID and offers only an explicit reload`,async()=>{
 const store=storage(),calls=[];let down=true;(await memoryFor(store)).save(id);
 const s=new AgentSession(TOKEN,transport(calls,(call)=>{if(call.startsWith('GET')&&down)throw failure;return view(1);}),{memory:memoryFor(store)});
 await s.restore();
 assert.equal(s.snapshot().restorePending,true);assert.equal(s.snapshot().error,RESTORE_FAILED_MESSAGE);
 assert.equal(JSON.parse(store.map.get(CONVERSATION_STORAGE_KEY)).conversationId,id);
 await s.start();assert.equal(await s.send({kind:'messages',message:'x'}),false); // no new conversation while the old one may be open
 assert.deepEqual(calls,[`GET ${id}`]);
 down=false;await s.retryRestore();
 assert.deepEqual(calls,[`GET ${id}`,`GET ${id}`]);assert.equal(s.snapshot().restorePending,false);assert.equal(s.snapshot().conversation.revision,1);
});

test('an ID saved by another account is ignored and removed; malformed entries too',async()=>{
 const store=storage(),calls=[];(await memoryFor(store,B)).save(id);
 const s=new AgentSession(TOKEN,transport(calls,()=>view(0,{conversationId:other})),{memory:memoryFor(store,A)});
 await s.restore();
 assert.deepEqual(calls,[]);assert.equal(store.map.has(CONVERSATION_STORAGE_KEY),false);
 const mine=await memoryFor(store);
 for(const raw of ['not json','{}',JSON.stringify({account:await accountKey(A),conversationId:'../x'}),JSON.stringify({account:await accountKey(A),conversationId:id,token:TOKEN})]){
  store.setItem(CONVERSATION_STORAGE_KEY,raw);assert.equal(mine.load(),null);assert.equal(store.map.has(CONVERSATION_STORAGE_KEY),false);
 }
});

test('sign-out forgets the ID; storage failures never break the widget',async()=>{
 const store=storage();(await memoryFor(store)).save(id);
 forgetConversation(store);assert.equal(store.map.has(CONVERSATION_STORAGE_KEY),false);
 forgetConversation(null);
 const broken={getItem(){throw new Error('denied');},setItem(){throw new Error('quota');},removeItem(){throw new Error('denied');}};
 const s=new AgentSession(TOKEN,async()=>view(),{memory:memoryFor(broken)});
 await s.start();assert.equal(s.snapshot().conversation.conversationId,id);
});

test('sessionStorage never holds a token, Bearer value, chat text, criteria or booking data',async()=>{
 const store=storage();
 const s=new AgentSession(TOKEN,async(_t,_i,_r,c)=>c?view(1,{message:'Khách sạn Sông Hàn',criteria:{cityName:'Đà Nẵng'},bookings:[]}):view(),{memory:memoryFor(store)});
 await s.start();await s.send({kind:'messages',message:'Tìm khách sạn ở Đà Nẵng cho 2 người'});
 assert.deepEqual([...store.map.keys()],[CONVERSATION_STORAGE_KEY]);
 const value=store.map.get(CONVERSATION_STORAGE_KEY);
 for(const forbidden of ['eyJ','Bearer','Đà Nẵng','Sông Hàn','2 người',A,TOKEN])assert.ok(!value.includes(forbidden),forbidden);
});

test('an expired conversation (404 on a command) forgets the saved ID',async()=>{
 const store=storage();let n=0;
 const s=new AgentSession(TOKEN,async()=>{if(++n>1)throw new AgentRequestError(404,'NOT_FOUND','',false);return view();},{memory:memoryFor(store)});
 await s.start();await s.send({kind:'messages',message:'x'});
 assert.equal(s.snapshot().conversation,null);assert.equal(store.map.has(CONVERSATION_STORAGE_KEY),false);
});

for(const [label,outcome] of [['204',()=>undefined],['404',()=>undefined]])test(`close ${label}: ID, history and conversation go; the next message creates a new one`,async()=>{
 const store=storage(),calls=[],removed=[];
 const s=new AgentSession(TOKEN,transport(calls,(call)=>call==='CREATE'?view(0,{conversationId:calls.filter(c=>c==='CREATE').length===1?id:other}):view(1,{conversationId:other,message:'mới'})),
  {memory:memoryFor(store),remove:async(t,i)=>{removed.push([t,i]);return outcome();}});
 await s.start();s['state'].history=[{role:'user',text:'riêng tư'}];
 assert.equal(await s.closeConversation(),true);
 assert.deepEqual(removed,[[TOKEN,id]]);
 const st=s.snapshot();assert.equal(st.conversation,null);assert.deepEqual(st.history,[]);assert.equal(st.error,'');assert.equal(st.busy,false);
 assert.equal(store.map.has(CONVERSATION_STORAGE_KEY),false);
 assert.equal(await s.send({kind:'messages',message:'Bắt đầu lại'}),true);
 assert.deepEqual(calls,['CREATE','CREATE','messages']);
});

for(const [label,error,message] of [['409 SESSION_BUSY',new AgentRequestError(409,'SESSION_BUSY','',false),CLOSE_BUSY_MESSAGE],
 ['network',new ApiRequestError(0,'NETWORK',''),CLOSE_FAILED_MESSAGE],['timeout',new ApiRequestError(0,'TIMEOUT',''),CLOSE_FAILED_MESSAGE],
 ['503',new AgentRequestError(503,'DEPENDENCY_UNAVAILABLE','',true),CLOSE_FAILED_MESSAGE]])test(`close ${label}: conversation and saved ID are kept`,async()=>{
 const store=storage();let removes=0;
 const s=new AgentSession(TOKEN,async()=>view(),{memory:memoryFor(store),remove:async()=>{removes++;throw error;}});
 await s.start();
 assert.equal(await s.closeConversation(),false);
 assert.equal(s.snapshot().conversation.conversationId,id);assert.equal(s.snapshot().error,message);assert.equal(s.snapshot().busy,false);
 assert.equal(JSON.parse(store.map.get(CONVERSATION_STORAGE_KEY)).conversationId,id);assert.equal(removes,1); // never retried
});

test('close is locked while a request runs and is a no-op without a conversation',async()=>{
 let release;const pending=new Promise(r=>{release=r;});let removes=0;
 const s=new AgentSession(TOKEN,async(_t,_i,_r,c)=>c?pending:view(),{remove:async()=>{removes++;}});
 assert.equal(await s.closeConversation(),false);
 await s.start();const sending=s.send({kind:'messages',message:'x'});
 assert.equal(await s.closeConversation(),false);assert.equal(removes,0);
 release(view(1));await sending;
});

test('a DELETE response for a disposed mount changes nothing',async()=>{
 let resolve;const s=new AgentSession(TOKEN,async()=>view(),{remove:()=>new Promise(r=>{resolve=r;})});
 await s.start();const closing=s.closeConversation();await Promise.resolve();s.dispose();resolve();
 assert.equal(await closing,false);assert.equal(s.snapshot().conversation.conversationId,id);
});

test('DELETE adapter: bearer only, no body, 204/404 resolve, others throw typed errors',async()=>{
 const original=global.fetch;const calls=[];
 try{
  for(const status of [204,404]){global.fetch=async(url,init)=>{calls.push({url,...init});return new Response(null,{status});};await deleteAgentConversation('t-1',id);}
  assert.match(calls[0].url,new RegExp(`/api/agent/conversations/${id}$`));assert.equal(calls[0].method,'DELETE');
  assert.equal(calls[0].headers.Authorization,'Bearer t-1');assert.equal(calls[0].body,undefined);assert.ok(calls[0].signal);
  global.fetch=async()=>new Response(JSON.stringify({code:'SESSION_BUSY',message:'private',retryable:false}),{status:409});
  await assert.rejects(deleteAgentConversation('t',id),e=>e instanceof AgentRequestError && e.status===409 && e.code==='SESSION_BUSY' && !e.message.includes('private'));
  global.fetch=async()=>new Response('{}',{status:503});
  await assert.rejects(deleteAgentConversation('t',id),e=>e.status===503);
  global.fetch=async()=>{throw new TypeError('offline');};
  await assert.rejects(deleteAgentConversation('t',id),e=>e.status===0 && e.code==='NETWORK');
  global.fetch=async()=>new Response('{}',{status:200});
  await assert.rejects(deleteAgentConversation('t',id),e=>e.code==='INVALID_RESPONSE');
  await assert.rejects(deleteAgentConversation('t','../x'),e=>e.status===400);
 }finally{global.fetch=original;}
});

test('CONVERSATION_LIMIT has its own message; other 429s keep the generic one',()=>{
 assert.equal(agentErrorMessage(new AgentRequestError(429,'CONVERSATION_LIMIT','',false)),CONVERSATION_LIMIT_MESSAGE);
 assert.match(CONVERSATION_LIMIT_MESSAGE,/Cuộc trò chuyện mới/);assert.match(CONVERSATION_LIMIT_MESSAGE,/30 phút/);
 assert.equal(agentErrorMessage(new ApiRequestError(429,'RATE_LIMITED','')),'Có quá nhiều yêu cầu. Hãy chờ rồi thử lại có chủ đích.');
});

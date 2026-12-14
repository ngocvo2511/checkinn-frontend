// Phase 9B: GET history rebuilt after a reload (text only, memory only) and lazy creation (the first message, or an
// untargeted READ, creates the conversation). Synthetic transports only; no backend.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AgentSession,ConversationMemory,CONVERSATION_STORAGE_KEY,CONVERSATION_LIMIT_MESSAGE,RESTORED_MESSAGE,RESTORED_SEPARATOR,
 accountKey,historyEntry} from '../lib/agent-session.ts';
import {AgentRequestError,MAX_HISTORY_TEXT,parseConversation,validHistory} from '../lib/api/agent.ts';
import {ApiRequestError} from '../lib/api/request-error.ts';

const A='aaaaaaaa-0000-4000-8000-00000000000a';
const id='a'.repeat(22),other='c'.repeat(22),TOKEN='eyJhbGciOiJIUzI1NiJ9.synthetic.signature';
const view=(revision=0,patch={})=>({conversationId:id,revision,status:'SNAPSHOT',outcome:null,message:null,criteria:{},missingCriteria:[],pendingClarification:null,
 pendingConfirmation:null,selection:null,results:[],requiredActions:[],disclosures:[],errors:[],ingressGeneration:null,retryable:false,suggestedReads:[],bookings:[],pendingWrite:null,writeResult:null,...patch});
const storage=()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),map:m};};
const memoryFor=async store=>new ConversationMemory(store,await accountKey(A));
const transport=(calls,reply)=>async(_t,i,_r,c)=>{const call=c?c.kind:i?`GET ${i}`:'CREATE';calls.push(call);return reply(call,i);};
const HISTORY=[{role:'USER',text:'Yêu cầu READ: SEARCH'},{role:'ASSISTANT',text:'Mình tìm thấy 2 khách sạn ở Đà Lạt.'},
 {role:'USER',text:'Yêu cầu: Đơn của tôi'},{role:'ASSISTANT',text:'Liên hệ [SĐT] nếu cần.'}];

test('the adapter keeps a valid history and drops a malformed or absent one without failing the snapshot',()=>{
 assert.deepEqual(parseConversation(view(3,{history:HISTORY})).history,HISTORY);
 assert.deepEqual(parseConversation(view(3,{history:[]})).history,[]);
 assert.equal(parseConversation(view(3)).history,undefined);
 const bad=[{},'x',[{role:'SYSTEM',text:'x'}],[{role:'USER'}],[{role:'USER',text:1}],[{role:'USER',text:'x',html:'<b>'}],
  Array.from({length:9},()=>({role:'USER',text:'x'})),[{role:'ASSISTANT',text:'x'.repeat(MAX_HISTORY_TEXT+1)}]];
 for(const history of bad){
  assert.equal(validHistory(history),false);
  const parsed=parseConversation(view(3,{history}));
  assert.equal(parsed.history,undefined);assert.equal(parsed.revision,3);
 }
});

test('restore rebuilds the history in order as plain text, then a small separator; nothing is resent',async()=>{
 const store=storage(),calls=[];(await memoryFor(store)).save(id);
 const s=new AgentSession(TOKEN,transport(calls,()=>parseConversation(view(4,{history:HISTORY}))),{memory:memoryFor(store)});
 await s.restore();
 assert.deepEqual(calls,[`GET ${id}`]);
 assert.deepEqual(s.snapshot().history,[{role:'user',text:'Yêu cầu: Tìm khách sạn'},{role:'assistant',text:'Mình tìm thấy 2 khách sạn ở Đà Lạt.'},
  {role:'user',text:'Yêu cầu: Đơn của tôi'},{role:'assistant',text:'Liên hệ [SĐT] nếu cần.'},{role:'assistant',text:RESTORED_SEPARATOR,notice:true}]);
 for(const entry of s.snapshot().history)assert.equal(entry.view,undefined,'no result cards from history');
 assert.equal(s.snapshot().conversation.revision,4);
});

test('history text is never interpreted: markup stays literal text, unknown intents get a neutral label',()=>{
 assert.deepEqual(historyEntry({role:'ASSISTANT',text:'<img src=x onerror=alert(1)>'}),{role:'assistant',text:'<img src=x onerror=alert(1)>'});
 assert.deepEqual(historyEntry({role:'USER',text:'Yêu cầu READ: NEW_INTENT'}),{role:'user',text:'Yêu cầu: tra cứu'});
 assert.deepEqual(historyEntry({role:'USER',text:'Yêu cầu READ: SEARCH thêm'}),{role:'user',text:'Yêu cầu READ: SEARCH thêm'});
});

for(const [label,patch] of [['absent',{}],['malformed',{history:[{role:'BOT',text:'x'}]}],['empty',{history:[]}]])test(`restore with ${label} history keeps the previous notice`,async()=>{
 const store=storage();(await memoryFor(store)).save(id);
 const s=new AgentSession(TOKEN,async()=>parseConversation(view(2,patch)),{memory:memoryFor(store)});
 await s.restore();
 assert.deepEqual(s.snapshot().history,[{role:'assistant',text:RESTORED_MESSAGE}]);
});

test('the restored history is never written to sessionStorage',async()=>{
 const store=storage();(await memoryFor(store)).save(id);
 const s=new AgentSession(TOKEN,async()=>parseConversation(view(4,{history:HISTORY})),{memory:memoryFor(store)});
 await s.restore();
 assert.deepEqual([...store.map.keys()],[CONVERSATION_STORAGE_KEY]);
 const value=store.map.get(CONVERSATION_STORAGE_KEY);
 for(const forbidden of ['Đà Lạt','khách sạn','Đơn của tôi','SĐT','Yêu cầu','eyJ','Bearer',TOKEN])assert.ok(!value.includes(forbidden),forbidden);
});

test('a new mount without a saved ID makes no request at all (opening the widget calls nothing)',async()=>{
 const store=storage(),calls=[];
 const s=new AgentSession(TOKEN,transport(calls,()=>view()),{memory:memoryFor(store)});
 s.activate();await s.restore();
 assert.deepEqual(calls,[]);assert.equal(s.snapshot().conversation,null);assert.equal(s.snapshot().busy,false);
});

test('the first message creates the conversation, then sends it exactly once',async()=>{
 const store=storage(),calls=[];
 const s=new AgentSession(TOKEN,transport(calls,call=>call==='CREATE'?view(0):view(1,{message:'Bạn muốn đi ngày nào?'})),{memory:memoryFor(store)});
 await s.restore();
 assert.equal(await s.send({kind:'messages',message:'Tìm khách sạn ở Huế'}),true);
 assert.deepEqual(calls,['CREATE','messages']);
 assert.deepEqual(s.snapshot().history.map(e=>e.role),['user','assistant']);
 assert.equal(JSON.parse(store.map.get(CONVERSATION_STORAGE_KEY)).conversationId,id);
});

test('an untargeted READ without a conversation goes through the same create-then-send path',async()=>{
 const calls=[];
 const s=new AgentSession(TOKEN,transport(calls,call=>call==='CREATE'?view(0):view(1,{status:'MY_BOOKINGS',message:'Đơn của bạn'})));
 assert.equal(await s.send({kind:'reads',readType:'MY_BOOKINGS'}),true);
 assert.deepEqual(calls,['CREATE','reads']);
 const none=[];const t=new AgentSession(TOKEN,transport(none,()=>view()));
 assert.equal(await t.send({kind:'reads',readType:'HOTEL_DETAIL',reference:'ref_'+'a'.repeat(32)}),false); // targeted: needs a card
 assert.equal(await t.send({kind:'selections',reference:'ref_'+'a'.repeat(32)}),false);
 assert.deepEqual(none,[]);
});

for(const [label,error,message] of [['429 CONVERSATION_LIMIT',new AgentRequestError(429,'CONVERSATION_LIMIT','',false),CONVERSATION_LIMIT_MESSAGE],
 ['503',new AgentRequestError(503,'DEPENDENCY_UNAVAILABLE','',false),'Trợ lý đang tắt hoặc dịch vụ chưa sẵn sàng. Vui lòng thử lại sau.'],
 ['network',new ApiRequestError(0,'NETWORK',''),null]])test(`a refused create (${label}) sends nothing, reports the error and is never retried automatically`,async()=>{
 const calls=[];
 const s=new AgentSession(TOKEN,transport(calls,call=>{if(call==='CREATE')throw error;return view(1);}));
 assert.equal(await s.send({kind:'messages',message:'Tìm khách sạn ở Huế'}),false); // false: the widget keeps the draft
 assert.deepEqual(calls,['CREATE']);
 const st=s.snapshot();assert.equal(st.conversation,null);assert.equal(st.busy,false);assert.deepEqual(st.history,[]);
 if(message)assert.equal(st.error,message);else assert.ok(st.error.length>0);
 s.dismiss();assert.equal(s.snapshot().error,'');assert.deepEqual(calls,['CREATE']); // clearing the notice calls nothing
 assert.equal(await s.send({kind:'messages',message:'Tìm khách sạn ở Huế'}),false); // a deliberate resend tries once more
 assert.deepEqual(calls,['CREATE','CREATE']);
});

test('a double send without a conversation creates one conversation only',async()=>{
 const calls=[];
 const s=new AgentSession(TOKEN,transport(calls,call=>call==='CREATE'?view(0):view(1,{message:'ok'})));
 const results=await Promise.all([s.send({kind:'messages',message:'Tìm khách sạn ở Huế'}),s.send({kind:'messages',message:'Tìm khách sạn ở Huế'})]);
 assert.equal(calls.filter(c=>c==='CREATE').length,1);
 assert.equal(calls.filter(c=>c==='messages').length,1);
 assert.deepEqual(results.sort(),[false,true]);
});

test('after "Cuộc trò chuyện mới" nothing is created until the next message',async()=>{
 const calls=[];let created=0;
 const s=new AgentSession(TOKEN,transport(calls,call=>call==='CREATE'?view(0,{conversationId:++created===1?id:other}):view(1,{conversationId:other,message:'ok'})),{remove:async()=>undefined});
 await s.send({kind:'messages',message:'Tìm khách sạn ở Huế'});
 assert.equal(await s.closeConversation(),true);
 await s.restore();
 assert.deepEqual(calls,['CREATE','messages']);
 assert.equal(await s.send({kind:'messages',message:'Tìm khách sạn ở Đà Nẵng'}),true);
 assert.deepEqual(calls,['CREATE','messages','CREATE','messages']);
});

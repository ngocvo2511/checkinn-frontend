import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AgentSession} from '../lib/agent-session.ts';
import {parseConversation,agentRequest,statedPreferences} from '../lib/api/agent.ts';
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
test('hybrid NLU: validates pendingProposals and keeps older payloads valid',()=>{
 assert.equal(parseConversation(view()).pendingProposals,undefined);
 const ok=parseConversation(view(0,{pendingProposals:[{confirmationType:'STAY_DATES',checkIn:'2026-12-05',checkOut:'2026-12-06'},{confirmationType:'DESTINATION',cityName:'Sa Pa'}]}));
 assert.equal(ok.pendingProposals.length,2);
 for(const pendingProposals of [null,{},[{confirmationType:'STAY_DATES',checkIn:'2026-12-06',checkOut:'2026-12-05'}],
   [{confirmationType:'STAY_DATES',checkIn:'05/12/2026',checkOut:'2026-12-06'}],[{confirmationType:'DESTINATION',cityName:''}],
   [{confirmationType:'DESTINATION',cityName:'Sa Pa',checkIn:'2026-12-05'}],[{confirmationType:'OCCUPANCY',adults:2,children:0,rooms:1}],
   [{confirmationType:'DESTINATION',cityName:'A'},{confirmationType:'DESTINATION',cityName:'B'}]])
  assert.throws(()=>parseConversation(view(0,{pendingProposals})));
});
test('hybrid NLU: only the exact current proposal may be confirmed, with exact DTO keys',async()=>{
 const stay={confirmationType:'STAY_DATES',checkIn:'2026-12-05',checkOut:'2026-12-06'},city={confirmationType:'DESTINATION',cityName:'Sa Pa'};
 const commands=[];const s=new AgentSession('t',async(t,i,r,c)=>{if(c)commands.push(c);return view(commands.length,{pendingProposals:[stay,city]});});await s.start();
 assert.equal(await s.send({kind:'confirmations',pending:{...stay,checkOut:'2026-12-07'}}),false);
 assert.equal(await s.send({kind:'confirmations',pending:{...city,cityName:'Đà Lạt'}}),false);assert.equal(commands.length,0);
 await s.send({kind:'confirmations',pending:stay});assert.equal(commands.length,1);
 const original=global.fetch;const calls=[];
 global.fetch=async(url,init)=>{calls.push({url,...init});return new Response(JSON.stringify(view(1)));};
 try{
  await agentRequest('tok',id,3,{kind:'confirmations',pending:stay});
  await agentRequest('tok',id,4,{kind:'confirmations',pending:city});
  assert.deepEqual(JSON.parse(calls[0].body),{expectedRevision:3,confirmationType:'STAY_DATES',stay:{checkIn:'2026-12-05',checkOut:'2026-12-06'}});
  assert.deepEqual(JSON.parse(calls[1].body),{expectedRevision:4,confirmationType:'DESTINATION',destination:{cityName:'Sa Pa'}});
  assert.ok(calls.every(c=>c.url.endsWith(`/${id}/confirmations`)));
 }finally{global.fetch=original;}
});
// Phase 6A: retryable advice, distinct messages and the explicit "Thử lại" action.
import {agentErrorMessage,agentViewNotice,AGENT_BUSY_MESSAGE,AGENT_DISABLED_MESSAGE} from '../lib/agent-session.ts';
import {AgentRequestError} from '../lib/api/agent.ts';
test('phase 6A: retryable is optional, typed and normalized',()=>{
 assert.equal(parseConversation(view()).retryable,false);
 assert.equal(parseConversation(view(0,{retryable:true})).retryable,true);
 assert.equal(parseConversation(view(0,{retryable:false})).retryable,false);
 for(const retryable of ['true',1,null,{}])assert.throws(()=>parseConversation(view(0,{retryable})));
});
test('phase 6A: error envelope retryable is read only when literally true',async()=>{
 const original=global.fetch;
 try{
  for(const [body,expected] of [[{code:'UNAVAILABLE',retryable:true},true],[{code:'UNAVAILABLE'},false],[{code:'UNAVAILABLE',retryable:'true'},false],['not json',false]]){
   global.fetch=async()=>new Response(typeof body==='string'?body:JSON.stringify(body),{status:503});
   await assert.rejects(agentRequest('t'),e=>e instanceof AgentRequestError && e.status===503 && e.retryable===expected && !e.message.includes('UNAVAILABLE'));
  }
 }finally{global.fetch=original;}
});
test('phase 6A: messages separate busy, disabled and keep the existing copy',()=>{
 const err=(status,code,retryable=false)=>new AgentRequestError(status,code,'',retryable);
 assert.equal(agentErrorMessage(err(503,'AGENT_DISABLED')),AGENT_DISABLED_MESSAGE);
 for(const [status,code] of [[409,'SESSION_BUSY'],[503,'CAPACITY_EXHAUSTED'],[503,'DEPENDENCY_UNAVAILABLE'],[503,'UNAVAILABLE']])assert.equal(agentErrorMessage(err(status,code,true)),AGENT_BUSY_MESSAGE);
 assert.notEqual(AGENT_DISABLED_MESSAGE,AGENT_BUSY_MESSAGE);
 // Older backend (no retryable): unchanged 503 copy.
 assert.equal(agentErrorMessage(new ApiRequestError(503,'UNAVAILABLE','')),'Trợ lý đang tắt hoặc dịch vụ chưa sẵn sàng. Vui lòng thử lại sau.');
 const unchanged={401:'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',403:'Tài khoản không có quyền dùng trợ lý.',404:'Cuộc trò chuyện đã hết hạn hoặc không còn tồn tại. Hãy bắt đầu phiên mới.',429:'Có quá nhiều yêu cầu. Hãy chờ rồi thử lại có chủ đích.'};
 for(const [status,text] of Object.entries(unchanged))assert.equal(agentErrorMessage(err(Number(status),'X',true)),text);
 assert.match(agentErrorMessage(err(409,'SELECTION_NOT_ADMITTED')),/^Lựa chọn đã hết hạn/);
 assert.equal(agentErrorMessage(err(409,'CONFIRMATION_NOT_ADMITTED')),'Thông tin cần xác nhận đã thay đổi. Hãy xem trạng thái mới.');
});
test('phase 6A: turn notices separate (b) data, (a) busy and (c) clarification; (b) is not an empty result',()=>{
 const data=agentViewNotice(view(1,{status:'READ_UNAVAILABLE',outcome:'UNAVAILABLE',errors:['DEPENDENCY_UNAVAILABLE'],retryable:true}));
 assert.equal(data.kind,'DATA');assert.match(data.text,/không phải kết quả trống/);assert.doesNotMatch(data.text,/Không có kết quả phù hợp/);
 assert.equal(agentViewNotice(view(1,{status:'GROUNDED',outcome:'PARTIAL',errors:['TOOL_TIMEOUT'],retryable:true})).kind,'DATA');
 assert.equal(agentViewNotice(view(1,{status:'MODEL_TIMEOUT',outcome:'UNAVAILABLE',errors:['UNAVAILABLE'],retryable:true})).kind,'BUSY');
 assert.equal(agentViewNotice(view(1,{status:'GROUNDING_REJECTED',outcome:'UNAVAILABLE',errors:['UNVERIFIED_CLAIM'],retryable:false})).kind,'UNVERIFIED');
 assert.equal(agentViewNotice(view(1,{status:'NEED_DATES',outcome:'CLARIFICATION',message:'Bạn muốn nhận phòng ngày nào?'})),null);
 assert.equal(agentViewNotice(view(1,{status:'GROUNDED',outcome:'EMPTY'})),null);
 // Older backend: READ_UNAVAILABLE still gets the (b) notice from its status.
 assert.equal(agentViewNotice(parseConversation(view(1,{status:'READ_UNAVAILABLE',outcome:'UNAVAILABLE',errors:['UNAVAILABLE']}))).kind,'DATA');
});
test('an answer from content has no notice that contradicts it; missing data still has one',()=>{
 const sources=[{title:'Đặt cọc',type:'POLICY',excerpt:'Khách đặt cọc 300.000 đồng.'}];
 for(const turn of [{status:'NEED_ROOM',outcome:'CLARIFICATION',errors:['SELECTION_REQUIRED']},{status:'MODEL_TIMEOUT',outcome:'UNAVAILABLE',errors:['UNAVAILABLE'],retryable:true}]){
  assert.notEqual(agentViewNotice(view(1,turn)),null);
  assert.notEqual(agentViewNotice(view(1,{...turn,sources:[]})),null);
  assert.equal(agentViewNotice(view(1,{...turn,sources})),null);
 }
 assert.equal(agentViewNotice(view(1,{status:'GROUNDED',outcome:'PARTIAL',errors:['TOOL_TIMEOUT'],sources})).kind,'DATA');
 assert.equal(agentViewNotice(view(1,{status:'READ_UNAVAILABLE',outcome:'UNAVAILABLE',errors:['UNAVAILABLE'],sources})).kind,'DATA');
});
test('phase 6A: retryable turn offers Thử lại; nothing is sent until clicked, then exactly once with the current revision',async()=>{
 const calls=[];
 const s=new AgentSession('t',async(t,i,r,c)=>{calls.push({kind:c?.kind||(i?'GET':'CREATE'),revision:r,message:c?.message});
  if(!c)return view(0);return calls.length===2?view(1,{status:'READ_UNAVAILABLE',outcome:'UNAVAILABLE',errors:['DEPENDENCY_UNAVAILABLE'],retryable:true}):view(2,{status:'GROUNDED',outcome:'ANSWER'});});
 await s.start();await s.send({kind:'messages',message:'Tìm khách sạn ở Đà Lạt'});
 await new Promise(r=>setTimeout(r,50));
 assert.deepEqual(calls.map(c=>c.kind),['CREATE','messages']);assert.equal(s.snapshot().retry,'Tìm khách sạn ở Đà Lạt');
 const first=s.retry(),second=s.retry();assert.equal(await second,false);await first;
 assert.deepEqual(calls.map(c=>c.kind),['CREATE','messages','messages']);
 assert.equal(calls[2].message,'Tìm khách sạn ở Đà Lạt');assert.equal(calls[2].revision,1);
 assert.equal(s.snapshot().retry,null);assert.equal(await s.retry(),false);assert.equal(calls.length,3);
});
test('phase 6A: retryable error recovers with GET only and offers one explicit retry; non-retryable offers none',async()=>{
 for(const retryable of [true,false]){
  const calls=[];let failed=false;
  const s=new AgentSession('t',async(t,i,r,c)=>{calls.push({kind:c?.kind||(i?'GET':'CREATE'),revision:r});
   if(c&&!failed){failed=true;throw new AgentRequestError(503,'UNAVAILABLE','',retryable);}return view(c?4:i?3:0);});
  await s.start();await s.send({kind:'messages',message:'x'});
  assert.deepEqual(calls.map(c=>c.kind),['CREATE','messages','GET']);
  assert.equal(s.snapshot().error,retryable?AGENT_BUSY_MESSAGE:'Trợ lý đang tắt hoặc dịch vụ chưa sẵn sàng. Vui lòng thử lại sau.');
  assert.equal(s.snapshot().retry,retryable?'x':null);
  assert.equal(await s.retry(),retryable);
  assert.equal(calls.length,retryable?4:3);
  if(retryable)assert.equal(calls[3].revision,3);
 }
});
test('phase 6A: AGENT_DISABLED and terminal errors never offer a retry',async()=>{
 for(const [status,code] of [[503,'AGENT_DISABLED'],[401,'UNAUTHORIZED'],[404,'NOT_FOUND']]){
  const s=new AgentSession('t',async(t,i,r,c)=>{if(c)throw new AgentRequestError(status,code,'',code!=='AGENT_DISABLED' && status!==401 && status!==404);return view(0);});
  await s.start();await s.send({kind:'messages',message:'x'});assert.equal(s.snapshot().retry,null,code);
 }
});
test('phase 7: suggestedReads is optional, filtered to known READ types and deduplicated',()=>{
 assert.deepEqual(parseConversation(view()).suggestedReads,[]);
 assert.deepEqual(parseConversation(view(0,{suggestedReads:['CANCELLATION_POLICY','FUTURE_READ','CANCELLATION_POLICY']})).suggestedReads,['CANCELLATION_POLICY']);
 for(const suggestedReads of ['CANCELLATION_POLICY',[1],null,Array(10).fill('REVIEWS')])assert.throws(()=>parseConversation(view(0,{suggestedReads})));
});
test('phase 7: FILTERS proposal shape is catalog codes only, at least one list',()=>{
 const ok={confirmationType:'FILTERS',amenityCodes:['POOL']};
 assert.deepEqual(parseConversation(view(0,{pendingProposals:[ok]})).pendingProposals,[ok]);
 assert.equal(parseConversation(view(0,{pendingProposals:[{confirmationType:'STAY_DATES',checkIn:'2027-01-01',checkOut:'2027-01-02'},{confirmationType:'DESTINATION',cityName:'Huế'},{confirmationType:'FILTERS',accommodationTypes:['VILLA']}]})).pendingProposals.length,3);
 for(const p of [{confirmationType:'FILTERS'},{confirmationType:'FILTERS',amenityCodes:[]},{confirmationType:'FILTERS',amenityCodes:['hồ bơi']},{confirmationType:'FILTERS',amenityCodes:['POOL','POOL']},
  {confirmationType:'FILTERS',amenityCodes:['POOL'],labels:['Hồ bơi']},{confirmationType:'FILTERS',amenityCodes:Array.from({length:11},(_,i)=>`A${i}`)}])assert.throws(()=>parseConversation(view(0,{pendingProposals:[p]})));
});
test('phase 7: FILTERS confirmation repeats the exact proposal with both keys',async()=>{
 const original=global.fetch;const calls=[];
 global.fetch=async(url,init)=>{calls.push({url,...init});return new Response(JSON.stringify(view(1)));};
 try{await agentRequest('t',id,0,{kind:'confirmations',pending:{confirmationType:'FILTERS',amenityCodes:['POOL']}});
  assert.ok(calls[0].url.endsWith(`/${id}/confirmations`));
  assert.deepEqual(JSON.parse(calls[0].body),{expectedRevision:0,confirmationType:'FILTERS',filters:{accommodationTypes:[],amenityCodes:['POOL']}});}finally{global.fetch=original;}
 let n=0;const pending={confirmationType:'FILTERS',amenityCodes:['POOL']};
 const s=new AgentSession('t',async()=>view(n++,{pendingProposals:[pending]}));await s.start();
 assert.equal(await s.send({kind:'confirmations',pending:{confirmationType:'FILTERS',amenityCodes:['GYM']}}),false);assert.equal(n,1);
 await s.send({kind:'confirmations',pending});assert.equal(n,2);assert.equal(s.snapshot().history[0].text,'Xác nhận bộ lọc');
});
test('phase 7: /reads sends exact keys, never a forged reference; policy needs no target',async()=>{
 const original=global.fetch;const calls=[];
 global.fetch=async(url,init)=>{calls.push({url,...init});return new Response(JSON.stringify(view(1)));};
 try{
  await agentRequest('t',id,0,{kind:'reads',readType:'CANCELLATION_POLICY'});
  assert.ok(calls[0].url.endsWith(`/${id}/reads`));assert.equal(calls[0].method,'POST');
  assert.deepEqual(JSON.parse(calls[0].body),{expectedRevision:0,readType:'CANCELLATION_POLICY'});
  await agentRequest('t',id,0,{kind:'reads',readType:'REVIEWS',reference:ref});
  assert.deepEqual(JSON.parse(calls[1].body),{expectedRevision:0,readType:'REVIEWS',reference:ref});
  for(const c of [{kind:'reads',readType:'REVIEWS',reference:'forged'},{kind:'reads',readType:'CANCELLATION_POLICY',reference:ref},{kind:'reads',readType:'CANCEL_BOOKING'}])
   await assert.rejects(agentRequest('t',id,0,c),e=>e.code==='INVALID_REQUEST');
  assert.equal(calls.length,2);
 }finally{global.fetch=original;}
});
test('phase 7: session dispatches a READ only for a current card, the current selection, or the general policy',async()=>{
 const sent=[];let n=0;
 const s=new AgentSession('t',async(t,i,r,c)=>{if(c)sent.push(c);return view(n++,{results:[{type:'HOTEL',source:'SEARCH_RESULT',reference:ref}]});});await s.start();
 assert.equal(await s.send({kind:'reads',readType:'REVIEWS',reference:'ref_'+'c'.repeat(32)}),false);
 assert.equal(await s.send({kind:'reads',readType:'REVIEWS'}),false); // no selection
 assert.equal(await s.send({kind:'reads',readType:'CANCELLATION_POLICY',reference:ref}),false);
 assert.equal(sent.length,0);
 await s.send({kind:'reads',readType:'ROOMS',reference:ref});await s.send({kind:'reads',readType:'CANCELLATION_POLICY'});
 assert.deepEqual(sent.map(c=>c.readType),['ROOMS','CANCELLATION_POLICY']);
 assert.deepEqual(s.snapshot().history.filter(h=>h.role==='user').map(h=>h.text),['Xem phòng','Xem chính sách hủy chung']);
});
test('stated wishes are shown only when the server sends a clean list',()=>{
 const wishes=criteria=>statedPreferences(parseConversation(view(1,{criteria})));
 assert.deepEqual(wishes({cityName:'Huế',preferences:['yên tĩnh','gần biển']}),['yên tĩnh','gần biển']);
 for(const criteria of [null,{},{preferences:null},{preferences:'yên tĩnh'},{preferences:[1,{},'x'.repeat(101)]}])assert.deepEqual(wishes(criteria),[]);
 assert.deepEqual(statedPreferences(null),[]);
});

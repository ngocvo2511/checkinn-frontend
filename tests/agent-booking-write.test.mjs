import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AgentSession, CANCEL_UNCERTAIN_MESSAGE, WRITE_DISABLED_MESSAGE} from '../lib/agent-session.ts';
import {parseConversation, agentRequest, bookingLinkHref, validBookingLink} from '../lib/api/agent.ts';
import {ApiRequestError} from '../lib/api/request-error.ts';

// Phase 8 agent booking write: adapter shape checks and session rules (synthetic data only, no backend).
const id='a'.repeat(22), ref='ref_'+'b'.repeat(32), ref2='ref_'+'c'.repeat(32), cf='cf_'+'d'.repeat(22);
const view=(revision=0,patch={})=>({conversationId:id,revision,status:'SNAPSHOT',outcome:null,message:null,criteria:{},missingCriteria:[],
  pendingClarification:null,pendingConfirmation:null,selection:null,results:[],requiredActions:[],disclosures:[],errors:[],ingressGeneration:null,...patch});
const booking=(reference=ref,patch={})=>({reference,hotelName:'Khách sạn tổng hợp',roomName:'Phòng tổng hợp',checkIn:'2026-12-25',checkOut:'2026-12-27',
  adults:2,children:0,rooms:1,status:'CONFIRMED',totalAmount:1600000,paidAmount:1600000,paymentMethod:'VNPAY',paymentState:'PAID',actions:['DETAIL','CANCEL'],...patch});
const pendingWrite=(patch={})=>({confirmationType:'CANCEL_BOOKING',confirmationId:cf,confirmable:true,hotelName:'Khách sạn tổng hợp',
  checkIn:'2026-12-25',checkOut:'2026-12-27',outcome:'CANCELLABLE_FULL_REFUND_REQUEST',refundAmount:1600000,currency:'VND',
  freeCancellationUntil:'2026-12-24T07:00:00Z',expiresAt:'2026-12-14T05:05:00Z',...patch});
const link=(patch={})=>({path:'/booking',params:{hotelId:'11111111-1111-4111-8111-111111111111',hotelName:'Khách sạn tổng hợp',
  roomId:'22222222-2222-4222-8222-222222222222',roomName:'Phòng tổng hợp',roomPrice:'800000.00',checkIn:'2026-12-25',checkOut:'2026-12-27',
  adults:'2',children:'0',rooms:'1',quantity:'1',...patch}});

test('older backends without phase 8 fields normalize to no bookings, no pending write, no result',()=>{
  const v=parseConversation(view());
  assert.deepEqual(v.bookings,[]);assert.equal(v.pendingWrite,null);assert.equal(v.writeResult,null);
});
test('booking cards, pending write and write result are strictly validated',()=>{
  const v=parseConversation(view(1,{bookings:[booking()],pendingWrite:pendingWrite(),requiredActions:['CONFIRM_CANCEL_BOOKING']}));
  assert.equal(v.bookings[0].reference,ref);assert.equal(v.pendingWrite.confirmationId,cf);
  for(const patch of [
    {bookings:[booking('b-raw-id')]},                                   // raw booking ID instead of an opaque reference
    {bookings:[booking(ref,{bookingId:'0b0b0b0b-0000-4000-8000-000000000001'})]}, // extra identifier
    {bookings:[booking(ref,{status:'PAID'})]},
    {bookings:[booking(ref,{actions:['DELETE']})]},
    {bookings:[booking(ref,{totalAmount:'1600000'})]},
    {bookings:[booking(),booking()]},
    {pendingWrite:pendingWrite({confirmationId:'cf_short'})},
    {pendingWrite:pendingWrite({outcome:'REVIEW_REQUIRED'})},            // confirmable non-CANCELLABLE outcome
    {pendingWrite:pendingWrite({refundAmount:undefined})},               // full refund without its amount
    {pendingWrite:pendingWrite({outcome:'CANCELLABLE_NO_CHARGE'})},      // amount on a no-charge outcome
    {pendingWrite:pendingWrite({confirmable:false})},                    // ID on an unconfirmable card
    {pendingWrite:pendingWrite({currency:'USD'})},
    {writeResult:{confirmationType:'CANCEL_BOOKING',confirmationId:cf,outcome:'CANCELLED',refundRequested:true,replayed:false}},
    {results:[{type:'AVAILABILITY',source:'AVAILABILITY',bookingLink:link({quantity:'2'})}]},
  ])assert.throws(()=>parseConversation(view(1,patch)),undefined,JSON.stringify(patch).slice(0,80));
  const review=parseConversation(view(1,{pendingWrite:{confirmationType:'CANCEL_BOOKING',confirmable:false,outcome:'REVIEW_REQUIRED'}}));
  assert.equal(review.pendingWrite.confirmable,false);
});
test('booking link carries exactly the /booking params and builds a same-site href',()=>{
  assert.equal(validBookingLink(link()),true);
  for(const bad of [link({roomPrice:'0'}),link({roomPrice:'1e6'}),link({hotelId:'x'}),link({checkOut:'2026-12-25'}),link({adults:'0'}),{path:'https://evil.example/booking',params:link().params},
    {path:'/booking',params:{...link().params,unitPrice:'1'}}])assert.equal(validBookingLink(bad),false);
  const href=bookingLinkHref(link());
  assert.ok(href.startsWith('/booking?'));
  const params=new URLSearchParams(href.slice('/booking?'.length));
  assert.equal(params.get('hotelName'),'Khách sạn tổng hợp');assert.equal(params.get('roomPrice'),'800000.00');assert.equal(params.get('quantity'),'1');
});
test('personal reads: MY_BOOKINGS without reference; booking reads only for a current card offering the action',async()=>{
  const calls=[];
  const s=new AgentSession('t',async(t,i,r,c)=>{calls.push(c?{...c}:'CREATE');
    return c?.readType==='MY_BOOKINGS' ? view(1,{status:'MY_BOOKINGS',bookings:[booking(),booking(ref2,{status:'CHECKED_OUT',actions:['DETAIL']})]}) : view(calls.length-1);});
  await s.start();
  assert.equal(await s.send({kind:'reads',readType:'CANCEL_PREVIEW',reference:ref}),false,'no card yet');
  await s.send({kind:'reads',readType:'MY_BOOKINGS'});
  assert.equal(await s.send({kind:'reads',readType:'CANCEL_PREVIEW',reference:ref2}),false,'card without CANCEL');
  assert.equal(await s.send({kind:'reads',readType:'CANCEL_PREVIEW',reference:'ref_'+'z'.repeat(32)}),false,'forged reference');
  assert.equal(await s.send({kind:'reads',readType:'MY_BOOKINGS',reference:ref}),false);
  await s.send({kind:'reads',readType:'CANCEL_PREVIEW',reference:ref});
  assert.deepEqual(calls.slice(1).map(c=>c.readType),['MY_BOOKINGS','CANCEL_PREVIEW']);
  assert.deepEqual(s.snapshot().history.filter(h=>h.role==='user').map(h=>h.text),['Đơn của tôi','Hủy đơn này']);
});
test('cancel confirmation: only the current confirmable card ID, sent once while pending',async()=>{
  let resolveCancel;const calls=[];
  const s=new AgentSession('t',async(t,i,r,c)=>{calls.push(c?.kind ?? 'CREATE');
    if(c?.kind==='confirmations')return new Promise(res=>{resolveCancel=res;});
    return c ? view(1,{status:'NEED_CONFIRMATION',pendingWrite:pendingWrite(),requiredActions:['CONFIRM_CANCEL_BOOKING']}) : view();});
  await s.start();
  assert.equal(await s.send({kind:'confirmations',pending:{confirmationType:'CANCEL_BOOKING',confirmationId:cf}}),false,'no card');
  await s.send({kind:'reads',readType:'MY_BOOKINGS'});
  assert.equal(await s.send({kind:'confirmations',pending:{confirmationType:'CANCEL_BOOKING',confirmationId:'cf_'+'e'.repeat(22)}}),false,'other ID');
  const first=s.send({kind:'confirmations',pending:{confirmationType:'CANCEL_BOOKING',confirmationId:cf}});
  assert.equal(await s.send({kind:'confirmations',pending:{confirmationType:'CANCEL_BOOKING',confirmationId:cf}}),false,'locked while pending');
  resolveCancel(view(2,{status:'WRITE_RESULT',message:'Đã hủy đơn.',writeResult:{confirmationType:'CANCEL_BOOKING',confirmationId:cf,outcome:'CANCELLED',refundAmount:1600000,currency:'VND',refundRequested:true,replayed:false}}));
  await first;
  assert.equal(calls.filter(c=>c==='confirmations').length,1);
  assert.equal(s.snapshot().conversation.writeResult.outcome,'CANCELLED');
  assert.equal(await s.send({kind:'confirmations',pending:{confirmationType:'CANCEL_BOOKING',confirmationId:cf}}),false,'card consumed');
});
test('a cancel with an unknown outcome is never resent: the state is reloaded with GET',async()=>{
  for(const failure of [new ApiRequestError(0,'TIMEOUT',''),new ApiRequestError(504,'DEPENDENCY_TIMEOUT',''),new ApiRequestError(503,'DEPENDENCY_UNAVAILABLE','')]){
    const calls=[];
    const s=new AgentSession('t',async(t,i,r,c)=>{calls.push(c?.kind ?? (i?'GET':'CREATE'));
      if(c?.kind==='confirmations')throw failure;
      return c ? view(1,{pendingWrite:pendingWrite(),requiredActions:['CONFIRM_CANCEL_BOOKING']}) : view(i?2:0);});
    await s.start();await s.send({kind:'reads',readType:'MY_BOOKINGS'});
    await s.send({kind:'confirmations',pending:{confirmationType:'CANCEL_BOOKING',confirmationId:cf}});
    assert.deepEqual(calls,['CREATE','reads','confirmations','GET']);
    assert.equal(s.snapshot().error,CANCEL_UNCERTAIN_MESSAGE);assert.equal(s.snapshot().retry,null);
  }
});
test('WRITE_DISABLED refuses the command but keeps the conversation',async()=>{
  const s=new AgentSession('t',async(t,i,r,c)=>{if(c?.readType==='CANCEL_PREVIEW')throw new ApiRequestError(403,'WRITE_DISABLED','');
    return c ? view(1,{status:'MY_BOOKINGS',bookings:[booking()]}) : view();});
  await s.start();await s.send({kind:'reads',readType:'MY_BOOKINGS'});await s.send({kind:'reads',readType:'CANCEL_PREVIEW',reference:ref});
  assert.equal(s.snapshot().denied,false);assert.notEqual(s.snapshot().conversation,null);assert.equal(s.snapshot().error,WRITE_DISABLED_MESSAGE);
});
test('transport: exact CANCEL_BOOKING and personal read bodies with the JWT; invalid input never leaves the browser',async()=>{
  const original=global.fetch;const sent=[];
  global.fetch=async(url,init)=>{sent.push({url:String(url),init});return new Response(JSON.stringify(view(4)),{status:200,headers:{'Content-Type':'application/json'}});};
  try{
    await agentRequest('jwt',id,3,{kind:'confirmations',pending:{confirmationType:'CANCEL_BOOKING',confirmationId:cf}});
    await agentRequest('jwt',id,3,{kind:'reads',readType:'MY_BOOKINGS'});
    await agentRequest('jwt',id,3,{kind:'reads',readType:'BOOKING_DETAIL',reference:ref});
    assert.deepEqual(JSON.parse(sent[0].init.body),{expectedRevision:3,confirmationType:'CANCEL_BOOKING',confirmationId:cf});
    assert.ok(sent[0].url.endsWith(`/api/agent/conversations/${id}/confirmations`));
    assert.deepEqual(JSON.parse(sent[1].init.body),{expectedRevision:3,readType:'MY_BOOKINGS'});
    assert.deepEqual(JSON.parse(sent[2].init.body),{expectedRevision:3,readType:'BOOKING_DETAIL',reference:ref});
    for(const s of sent)assert.equal(new Headers(s.init.headers).get('Authorization'),'Bearer jwt');
    await assert.rejects(agentRequest('jwt',id,3,{kind:'confirmations',pending:{confirmationType:'CANCEL_BOOKING',confirmationId:'0b0b0b0b-0000-4000-8000-000000000001'}}));
    await assert.rejects(agentRequest('jwt',id,3,{kind:'reads',readType:'CANCEL_PREVIEW'}));
    await assert.rejects(agentRequest('jwt',id,3,{kind:'reads',readType:'MY_BOOKINGS',reference:ref}));
    assert.equal(sent.length,3);
  }finally{global.fetch=original;}
});

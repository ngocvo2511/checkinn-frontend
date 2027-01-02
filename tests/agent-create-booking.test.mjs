import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {AgentSession, CREATE_DISABLED_MESSAGE, CREATE_REFUSED_MESSAGE, CREATE_UNCERTAIN_MESSAGE, PREVIEW_EXPIRED_MESSAGE} from '../lib/agent-session.ts';
import {agentRequest, parseConversation, paymentLinkHref, validPaymentLink} from '../lib/api/agent.ts';
import {ApiRequestError} from '../lib/api/request-error.ts';
import {validateEmail, validateName, validatePhone, withoutAccents} from '../lib/booking/contact-validation.ts';

// Booking from a chat card: adapter shape checks and session rules (synthetic data only, no backend).
const id='a'.repeat(22), ref='ref_'+'b'.repeat(32), cf='cf_'+'d'.repeat(22), cf2='cf_'+'e'.repeat(22), bookingId='0d0d0d0d-0000-4000-8000-000000000001';
const view=(revision=0,patch={})=>({conversationId:id,revision,status:'SNAPSHOT',outcome:null,message:null,criteria:{},missingCriteria:[],
  pendingClarification:null,pendingConfirmation:null,selection:null,results:[],requiredActions:[],disclosures:[],errors:[],ingressGeneration:null,...patch});
const facts=(patch={})=>({adults:2,children:0,rooms:2,nights:2,unitPrice:800000.5,totalAmount:3200002,cancellationPolicyVersion:'STANDARD_24H_V1',
  checkInTime:'14:00',timeZone:'Asia/Ho_Chi_Minh',freeCancellationHours:24,existingBooking:'NONE',...patch});
const card=(patch={},booking={})=>({confirmationType:'CREATE_BOOKING',confirmationId:cf,confirmable:true,hotelName:'Khách sạn',roomName:'Phòng',checkIn:'2026-12-25',
  checkOut:'2026-12-27',outcome:'READY',currency:'VND',expiresAt:'2026-12-14T05:10:00Z',booking:facts(booking),...patch});
const offered=(revision=1,patch={})=>view(revision,{status:'NEED_CONFIRMATION',pendingWrite:card(),requiredActions:['CONFIRM_CREATE_BOOKING'],...patch});
const payment={path:'/booking/payment',params:{bookingId}};
const result=(patch={})=>({confirmationType:'CREATE_BOOKING',confirmationId:cf,outcome:'CREATED',refundRequested:false,replayed:false,holdExpiresAt:'2026-12-14T05:15:00Z',paymentLink:payment,...patch});
const link={path:'/booking',params:{hotelId:bookingId,hotelName:'K',roomId:bookingId,roomName:'P',roomPrice:'800000',checkIn:'2026-12-25',checkOut:'2026-12-27',adults:'2',children:'0',rooms:'2',quantity:'2'}};
const room=(patch={})=>({type:'AVAILABILITY',source:'AVAILABILITY',bookingLink:link,previewReference:ref,...patch});
const contact={name:'Nguyen Van Sentinel',email:'sentinel@example.test',phone:'+84912345678'};
const command=(patch={})=>({kind:'confirmations',pending:{confirmationType:'CREATE_BOOKING',confirmationId:cf,contact,acceptedCancellationPolicyVersion:'STANDARD_24H_V1',...patch}});

test('the booking card, its result and the preview reference are strictly validated',()=>{
  assert.equal(parseConversation(offered()).pendingWrite.booking.totalAmount,3200002);
  assert.deepEqual(parseConversation(view(1,{writeResult:result()})).writeResult.paymentLink,payment);
  assert.equal(parseConversation(view(1,{writeResult:result({outcome:'UNKNOWN',holdExpiresAt:undefined,paymentLink:undefined})})).writeResult.outcome,'UNKNOWN');
  assert.equal(parseConversation(view(1,{results:[room()]})).results[0].previewReference,ref);
  for(const patch of [
    ...[card({confirmationId:undefined}),card({confirmable:false}),card({outcome:'CANCELLABLE_NO_CHARGE'}),card({currency:'USD'}),card({booking:undefined}),card({hotelName:''}),
      card({checkOut:'2026-12-28'}),card({idempotencyKey:bookingId}),card({refundAmount:1}),card({expiresAt:'x'}),
      card({},{totalAmount:3200001}),card({},{unitPrice:0,totalAmount:0}),card({},{rooms:'2'}),card({},{adults:0}),card({},{existingBooking:'MAYBE'}),card({},{note:'x'})].map(pendingWrite=>({pendingWrite})),
    ...[result({paymentLink:undefined}),result({outcome:'UNKNOWN'}),result({bookingId}),result({paymentLink:{path:'https://evil.example/booking/payment',params:{bookingId}}}),
      result({paymentLink:{path:'/booking/payment',params:{bookingId:'1'}}}),result({paymentLink:{path:'/booking/payment',params:{bookingId,next:'x'}}}),result({refundRequested:true}),
      // A cancellation has no payment page.
      result({confirmationType:'CANCEL_BOOKING'})].map(writeResult=>({writeResult})),
    {results:[room({previewReference:'ref_short'})]},{results:[room({bookingLink:undefined})]},{results:[room({type:'ROOM'})]},
  ])assert.throws(()=>parseConversation(view(1,patch)),undefined,JSON.stringify(patch).slice(0,120));
});
test('the payment link is same-site with one UUID',()=>{
  assert.equal(validPaymentLink(payment),true);assert.equal(paymentLinkHref(payment),`/booking/payment?bookingId=${bookingId}`);
  for(const bad of [null,{path:'/booking',params:{bookingId}},{path:'//evil/booking/payment',params:{bookingId}},{...payment,extra:1}])assert.equal(validPaymentLink(bad),false);
});
test('a preview names the previewReference of a current card only',async()=>{
  const sent=[];
  const s=new AgentSession('t',async(t,i,r,c)=>{if(c)sent.push(c);return c ? c.kind==='messages' ? view(1,{results:[room()]}) : offered(2) : view();});
  await s.start();await s.send({kind:'messages',message:'x'});
  assert.equal(await s.send({kind:'reads',readType:'BOOKING_PREVIEW'}),false);
  assert.equal(await s.send({kind:'reads',readType:'BOOKING_PREVIEW',reference:'ref_'+'z'.repeat(32)}),false);
  assert.equal(await s.send({kind:'reads',readType:'ROOM_DETAIL',reference:ref}),false,'it is not a room selection');
  assert.equal(await s.send({kind:'reads',readType:'BOOKING_PREVIEW',reference:ref}),true);
  assert.equal(sent.length,2);assert.equal(s.snapshot().history.at(-2).text,'Đặt trong chat');
});
const session=async(reply,first=offered())=>{
  const calls=[];
  const s=new AgentSession('t',async(t,i,r,c)=>{calls.push(c?.kind ?? (i ? 'GET' : 'CREATE'));return c?.kind==='confirmations' ? reply(c) : i && !c ? view(2) : c ? first : view();});
  await s.start();await s.send({kind:'messages',message:'x'});calls.length=0;
  return {s,calls};
};
test('the confirmation is sent once, for the live card and its policy, and the chat line holds no contact',async()=>{
  let finish;const {s,calls}=await session(()=>new Promise(r=>{finish=r;}));
  for(const wrong of [{confirmationId:cf2},{acceptedCancellationPolicyVersion:'OTHER'}])assert.equal(await s.send(command(wrong)),false);
  assert.equal(await s.send({kind:'confirmations',pending:{confirmationType:'CANCEL_BOOKING',confirmationId:cf}}),false,'not a cancellation card');
  const first=s.send(command());
  assert.equal(await s.send(command()),false,'locked while sending');
  finish(view(2,{status:'WRITE_RESULT',message:'Đã tạo đơn',writeResult:result()}));await first;
  assert.deepEqual(calls,['confirmations']);
  assert.ok(s.snapshot().history.some(h=>h.text==='Xác nhận đặt phòng'));
  for(const secret of Object.values(contact))assert.ok(!JSON.stringify(s.snapshot()).includes(secret));
  assert.equal(await s.send(command()),false,'the card is gone');
});
test('a card without CONFIRM_CREATE_BOOKING cannot be confirmed',async()=>{
  const {s}=await session(()=>view(2),offered(1,{requiredActions:[]}));
  assert.equal(await s.send(command()),false);
});
test('lost answers reload with GET and never resend; refusals say what happened',async()=>{
  for(const [status,code,message,calls] of [[0,'NETWORK',CREATE_UNCERTAIN_MESSAGE,['confirmations','GET']],[504,'DEPENDENCY_TIMEOUT',CREATE_UNCERTAIN_MESSAGE,['confirmations','GET']],
    [400,'VALIDATION_ERROR',CREATE_REFUSED_MESSAGE,['confirmations','GET']],[403,'WRITE_DISABLED',CREATE_DISABLED_MESSAGE,['confirmations']]]) {
    const run=await session(()=>{throw new ApiRequestError(status,code,'');});
    await run.s.send(command());
    assert.deepEqual(run.calls,calls,code);assert.equal(run.s.snapshot().error,message);assert.equal(run.s.snapshot().retry,null);
  }
  assert.match(CREATE_UNCERTAIN_MESSAGE,/chưa biết đơn đã được tạo hay chưa/);
  const s=new AgentSession('t',async(t,i,r,c)=>{if(c?.kind==='reads')throw new ApiRequestError(409,'SELECTION_NOT_ADMITTED','');return c ? view(1,{results:[room()]}) : view(i ? 1 : 0);});
  await s.start();await s.send({kind:'messages',message:'x'});await s.send({kind:'reads',readType:'BOOKING_PREVIEW',reference:ref});
  assert.equal(s.snapshot().error,PREVIEW_EXPIRED_MESSAGE);
});
test('an expired login on a confirmation keeps its own message',async()=>{
  const run=await session(()=>{throw new ApiRequestError(401,'UNAUTHENTICATED','');});
  await run.s.send(command());
  assert.equal(run.s.snapshot().denied,true);assert.notEqual(run.s.snapshot().error,CREATE_UNCERTAIN_MESSAGE);
});
test('the request body has exactly the agreed fields and no price, date or ID',async()=>{
  const original=globalThis.fetch;const seen=[];
  globalThis.fetch=async(url,init)=>{seen.push([String(url),init]);return new Response(JSON.stringify(view(2)),{status:200});};
  try{await agentRequest('t',id,1,command());
    await assert.rejects(agentRequest('t',id,1,command({confirmationId:'cf_x'})));await assert.rejects(agentRequest('t',id,1,{kind:'reads',readType:'BOOKING_PREVIEW'}));}
  finally{globalThis.fetch=original;}
  assert.equal(seen.length,1);assert.ok(seen[0][0].endsWith(`/api/agent/conversations/${id}/confirmations`));
  assert.deepEqual(JSON.parse(seen[0][1].body),{expectedRevision:1,confirmationType:'CREATE_BOOKING',confirmationId:cf,contact,acceptedCancellationPolicyVersion:'STANDARD_24H_V1'});
});
test('contact rules and wording are those of the booking page',()=>{
  assert.equal(validateName(' '),'Họ tên là phần bắt buộc');assert.equal(validateName('A'),'Họ tên tối thiểu là 2');
  assert.equal(validateName('Nguyễn A'),'Rất tiếc, vui lòng chỉ nhập chữ (a-z)');assert.equal(validateName('Nguyen A'),'');
  assert.equal(validateEmail(''),'Email là phần bắt buộc');assert.equal(validateEmail('a@b'),'Email không hợp lệ');assert.equal(validateEmail('a@b.vn'),'');
  assert.equal(validatePhone(''),'Điện thoại là phần bắt buộc');assert.equal(validatePhone('123'),'Số điện thoại không hợp lệ (ví dụ 912345678 hoặc +84912345678)');assert.equal(validatePhone('0912345678'),'');
  assert.equal(withoutAccents('Đặng Thị Ánh đào'),'Dang Thi Anh dao');assert.equal(validateName(withoutAccents('Đỗ Hoàng Yến')),'');
  const page=readFileSync(new URL('../app/booking/page.tsx',import.meta.url),'utf8');
  assert.match(page,/from "@\/lib\/booking\/contact-validation"/);assert.doesNotMatch(page,/const validate(Name|Email|Phone) =/);
});
test('the card and the chat never write to a browser storage, a URL or the console',()=>{
  const form=readFileSync(new URL('../components/AgentBookingForm.tsx',import.meta.url),'utf8');
  assert.doesNotMatch(form,/Storage|console\.|location|router|URLSearchParams/);
});

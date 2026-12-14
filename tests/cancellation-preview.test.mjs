import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bookingApi, parseCancellationPreview} from '../lib/api/booking.ts';
import {PREVIEW_UNAVAILABLE_NOTE, REFUND_BY_ADMIN_NOTE, cancellationPreviewSummary} from '../lib/booking/cancellation-preview.ts';

// Phase 8 web cancellation preview: adapter shape checks and dialog copy (synthetic values, no backend).
const id='0b0b0b0b-0000-4000-8000-000000000001';
const body=(patch={})=>({bookingId:id,outcome:'CANCELLABLE_FULL_REFUND_REQUEST',reasonCode:null,refundAmount:1600000,currency:'VND',
  freeCancellationUntil:'2026-12-24T07:00:00Z',checkInAt:'2026-12-25T07:00:00Z',policyVersion:'STANDARD_24H_V1',pointsReversal:true,
  evaluatedAt:'2026-12-14T05:00:00Z',...patch});

test('parses the booking-service preview and rejects anything that could fabricate a refund',()=>{
  assert.equal(parseCancellationPreview(body(),id).refundAmount,1600000);
  assert.equal(parseCancellationPreview(body({outcome:'CANCELLABLE_NO_CHARGE',refundAmount:null,currency:null}),id).refundAmount,null);
  for(const patch of [{bookingId:'0b0b0b0b-0000-4000-8000-000000000002'},{outcome:'REFUNDED'},{refundAmount:null},{refundAmount:-1},
    {refundAmount:'1600000'},{currency:'USD'},{outcome:'CANCELLABLE_NO_CHARGE'},{pointsReversal:'yes'},{evaluatedAt:'later'}])
    assert.throws(()=>parseCancellationPreview(body(patch),id),undefined,JSON.stringify(patch));
});
test('dialog copy: only CANCELLABLE_* confirmable, refund handled by ADMIN, no zero amounts',()=>{
  const refund=cancellationPreviewSummary(parseCancellationPreview(body(),id));
  assert.equal(refund.confirmable,true);assert.ok(refund.lines.some(l=>l.includes('1.600.000')));assert.ok(refund.lines.includes(REFUND_BY_ADMIN_NOTE));
  const free=cancellationPreviewSummary(parseCancellationPreview(body({outcome:'CANCELLABLE_NO_CHARGE',refundAmount:null,currency:null}),id));
  assert.equal(free.confirmable,true);assert.ok(free.lines.every(l=>!/0\s?₫|hoàn 0/.test(l)));
  for(const outcome of ['REVIEW_REQUIRED','NOT_CANCELLABLE','ALREADY_CANCELLED','RECONCILIATION_REQUIRED','ORDER_BACKED'])
    assert.equal(cancellationPreviewSummary(parseCancellationPreview(body({outcome,refundAmount:null,currency:null}),id)).confirmable,false,outcome);
  assert.match(PREVIEW_UNAVAILABLE_NOTE,/Chưa xem trước được số tiền hoàn/);
});
test('getCancellationPreview: GET with deadline, failures surface as errors (never a default preview)',async()=>{
  const original=global.fetch;const seen=[];
  try{
    global.fetch=async(url,init)=>{seen.push({url:String(url),init});return new Response(JSON.stringify(body()),{status:200,headers:{'Content-Type':'application/json'}});};
    assert.equal((await bookingApi.getCancellationPreview(id)).outcome,'CANCELLABLE_FULL_REFUND_REQUEST');
    assert.ok(seen[0].url.endsWith(`/api/bookings/${id}/cancellation-preview`));assert.equal(seen[0].init.method ?? 'GET','GET');assert.ok(seen[0].init.signal);
    global.fetch=async()=>new Response(JSON.stringify({code:'NOT_FOUND',message:'Booking not found'}),{status:404,headers:{'Content-Type':'application/json'}});
    await assert.rejects(bookingApi.getCancellationPreview(id),e=>e.status===404);
    global.fetch=async()=>new Response('{"bookingId":',{status:200});
    await assert.rejects(bookingApi.getCancellationPreview(id),e=>e.code==='INVALID_RESPONSE');
  }finally{global.fetch=original;}
});

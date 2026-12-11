import test from 'node:test';
import assert from 'node:assert/strict';
import {bookingApi} from '../lib/api/booking.ts';
import {createWithBusyRetry,INVENTORY_BUSY_MESSAGE,DEPENDENCY_UNAVAILABLE_MESSAGE} from '../lib/booking/creation-command.ts';

const payload={hotelId:'h',hotelName:'H',checkInDate:'2027-01-01',checkOutDate:'2027-01-02',adults:2,children:0,
 contactName:'A',contactEmail:'a@example.test',contactPhone:'0901234567',items:[],idempotencyKey:'00000000-0000-4000-8000-000000000001'};

function answering(responses){
 const keys=[];const previous=globalThis.fetch;
 globalThis.fetch=async(url,init)=>{keys.push(JSON.parse(init.body).idempotencyKey);return responses.shift()();};
 return {keys,restore:()=>{globalThis.fetch=previous;}};
}
const busy=()=>new Response(JSON.stringify({status:429,code:'INVENTORY_BUSY',message:'This room type is busy; retry shortly'}),{status:429,headers:{'Retry-After':'1'}});
const created=()=>new Response(JSON.stringify({id:'booking-1'}),{status:201});
const unavailable=()=>new Response(JSON.stringify({status:503,code:'DEPENDENCY_UNAVAILABLE',message:'Service temporarily unavailable'}),{status:503,headers:{'Retry-After':'15'}});

test('busy room type is retried once with the same idempotency key after Retry-After',async()=>{
 const api=answering([busy,created]);const waits=[];
 try{
  const booking=await createWithBusyRetry(()=>bookingApi.createBooking(payload),async ms=>{waits.push(ms);});
  assert.equal(booking.id,'booking-1');
  assert.deepEqual(api.keys,[payload.idempotencyKey,payload.idempotencyKey]);
  assert.deepEqual(waits,[1000]);
 }finally{api.restore();}
});

test('second busy answer stops retrying and explains the situation in Vietnamese',async()=>{
 const api=answering([busy,busy]);
 try{
  await assert.rejects(()=>createWithBusyRetry(()=>bookingApi.createBooking(payload),async()=>{}),error=>{
   assert.equal(error.code,'INVENTORY_BUSY');assert.equal(error.message,INVENTORY_BUSY_MESSAGE);return true;});
  assert.equal(api.keys.length,2);
 }finally{api.restore();}
});

test('dependency outage is not retried automatically and keeps its Retry-After',async()=>{
 const api=answering([unavailable]);
 try{
  await assert.rejects(()=>createWithBusyRetry(()=>bookingApi.createBooking(payload),async()=>{assert.fail('must not wait');}),error=>{
   assert.equal(error.code,'DEPENDENCY_UNAVAILABLE');assert.equal(error.message,DEPENDENCY_UNAVAILABLE_MESSAGE);
   assert.equal(error.retryAfterSeconds,15);return true;});
  assert.equal(api.keys.length,1);
 }finally{api.restore();}
});

test('busy wait is capped at three seconds and never shorter than one',async()=>{
 const long=()=>new Response(JSON.stringify({code:'INVENTORY_BUSY'}),{status:429,headers:{'Retry-After':'30'}});
 const none=()=>new Response(JSON.stringify({code:'INVENTORY_BUSY'}),{status:429});
 for(const [answer,expected] of [[long,3000],[none,1000]]){
  const api=answering([answer,created]);const waits=[];
  try{await createWithBusyRetry(()=>bookingApi.createBooking(payload),async ms=>{waits.push(ms);});assert.deepEqual(waits,[expected]);}
  finally{api.restore();}
 }
});

test('other errors pass through unchanged',async()=>{
 const api=answering([()=>new Response(JSON.stringify({code:'CONFLICT',message:'Hết phòng'}),{status:409})]);
 try{
  await assert.rejects(()=>createWithBusyRetry(()=>bookingApi.createBooking(payload),async()=>{assert.fail('must not wait');}),error=>{
   assert.equal(error.code,'CONFLICT');assert.equal(error.message,'Hết phòng');return true;});
 }finally{api.restore();}
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {bookableNights,stayProblem,roomStayCheck} from '../lib/booking/stay-validation.ts';
import {createWithRetiredKeyRetry,KEY_RETIRED_MESSAGE} from '../lib/booking/creation-command.ts';
import {ApiRequestError} from '../lib/api/request-error.ts';

const retired=()=>new ApiRequestError(409,'IDEMPOTENCY_KEY_RETIRED','x');

test('nights are whole days between valid date-only strings and zero otherwise',()=>{
 assert.equal(bookableNights('2999-01-01','2999-01-03'),2);
 assert.equal(bookableNights('2000-01-01','2000-01-03'),0);
 for(const [a,b] of [['','2999-01-03'],['2999-01-03','2999-01-03'],['2999-01-04','2999-01-03'],['2999-02-30','2999-03-02'],['x','y']])assert.equal(bookableNights(a,b),0);
});

test('stay problems cover dates, quantity and party',()=>{
 const ok={checkIn:'2999-01-01',checkOut:'2999-01-02',quantity:'1',adults:'2',children:'0'};
 assert.equal(stayProblem(ok),null);
 assert.equal(stayProblem({...ok,checkIn:null}),'DATES');
 assert.equal(stayProblem({...ok,quantity:'0'}),'QUANTITY');
 assert.equal(stayProblem({...ok,adults:'0'}),'PARTY');
 assert.equal(stayProblem({...ok,children:'-1'}),'PARTY');
});

test('room stay check caps by free rooms and capacity',()=>{
 const base={nights:2,freeRooms:2,quantity:1,adults:2,children:0,capacity:{adults:2,children:1}};
 assert.equal(roomStayCheck(base).ok,true);
 assert.equal(roomStayCheck({...base,freeRooms:0}).message,'Hết phòng');
 assert.equal(roomStayCheck({...base,quantity:3}).maxQuantity,2);
 assert.equal(roomStayCheck({...base,adults:5}).ok,false);
 assert.equal(roomStayCheck({...base,capacity:{adults:2,children:0},adults:1,children:1}).ok,false);
 assert.equal(roomStayCheck({...base,adults:2,children:1}).ok,true);
 assert.equal(roomStayCheck({...base,nights:0}).ok,false);
});

test('a retired key resets the attempt and retries once',async()=>{
 let resets=0,calls=0;
 const result=await createWithRetiredKeyRetry(async()=>{if(calls++===0)throw retired();return 'ok';},()=>{resets++;});
 assert.equal(result,'ok');assert.equal(resets,1);assert.equal(calls,2);
});

test('a second retired answer is explained and not retried again',async()=>{
 let calls=0;
 await assert.rejects(createWithRetiredKeyRetry(async()=>{calls++;throw retired();},()=>{}),error=>error.message===KEY_RETIRED_MESSAGE);
 assert.equal(calls,2);
});

test('other errors pass through without a reset',async()=>{
 let resets=0;
 await assert.rejects(createWithRetiredKeyRetry(async()=>{throw new ApiRequestError(503,'DEPENDENCY_UNAVAILABLE','x');},()=>{resets++;}),error=>error.code==='DEPENDENCY_UNAVAILABLE');
 assert.equal(resets,0);
});

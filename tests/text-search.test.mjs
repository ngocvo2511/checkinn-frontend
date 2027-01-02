import test from 'node:test';
import assert from 'node:assert/strict';
import {hotelApi} from '../lib/api/hotels.ts';
import {ReadApiError} from '../lib/api/read-request.ts';
import {TextSearchUnavailableError,declinesNamedCity,parseTextQuery,patchDeclineNamedCity,patchTextQuery,searchOffersByText} from '../lib/search/text-query.ts';

const row=(id,rank)=>({hotel:{id,name:`Hotel ${id}`,isActive:true,approvedStatus:'APPROVED',roomTypes:[]},
 offer:{roomTypeId:'room',quantity:1,unitPrice:200000,totalPerNight:200000,availableRooms:null,checkIn:null,checkOut:null,checkedAt:null},
 reviews:{hotelId:id,totalReviews:0,averageRating:null},match:{rank,score:0.9,sources:['HOTEL']}});
const answer={page:1,size:2,sort:'RELEVANCE',totalElements:4,totalPages:2,availableAmenities:[],content:[row('a',3),row('b',4)],
 search:{mode:'HYBRID',reranked:true,indexRevision:7,modelVersion:'m1'}};
async function mocked(fetcher,run){const previous=globalThis.fetch;globalThis.fetch=fetcher;try{await run();}finally{globalThis.fetch=previous;}}
const unavailable=code=>new Response(JSON.stringify({status:503,code}),{status:503});

test('a description is sent with the filters, without destination and without sort',async()=>{
 await mocked(async url=>{const p=new URL(url).searchParams;assert.equal(p.get('q'),'yên tĩnh');assert.equal(p.has('sort'),false);assert.equal(p.has('cityName'),false);assert.equal(p.get('maxPrice'),'900000');return Response.json(answer);},async()=>{
  const page=await hotelApi.searchHotelOfferPage({q:' yên tĩnh ',maxPrice:900000,page:1,size:2,sort:'PRICE_ASC'});
  assert.deepEqual(page.content.map(h=>h.id),['a','b']);assert.equal(page.sort,'RELEVANCE');
 });
});
test('cities read from the description are reported, and can be declined',async()=>{
 const sent=[];
 await mocked(async url=>{const p=new URL(url).searchParams;sent.push(p.get('detectDestination'));
  return Response.json(p.get('detectDestination')==='false'?answer:{...answer,search:{...answer.search,destinations:['Huế']}});},async()=>{
  const ask=anyCity=>searchOffersByText(p=>hotelApi.searchHotelOfferPage(p),{page:1,size:2},'yên tĩnh ở Huế',false,anyCity);
  assert.deepEqual((await ask(false)).page.destinations,['Huế']);assert.deepEqual((await ask(true)).page.destinations,[]);
 });
 assert.deepEqual(sent,[null,'false']);
});
test('declining the named city lasts until the description changes',()=>{
 const original=new URLSearchParams('q=y%C3%AAn+t%C4%A9nh&page=2&maxPrice=5');
 const declined=patchDeclineNamedCity(original);
 assert.equal(declinesNamedCity(original),false);assert.equal(declinesNamedCity(declined),true);assert.equal(declined.has('page'),false);assert.equal(declined.get('maxPrice'),'5');
 assert.equal(declinesNamedCity(patchTextQuery(declined,'gần biển')),false);
});
test('a normal search never sends q',async()=>{
 await mocked(async url=>{assert.equal(new URL(url).searchParams.has('q'),false);return Response.json({...answer,sort:'DEFAULT',search:undefined});},
  async()=>{await hotelApi.searchHotelOfferPage({cityName:'x',q:'',page:1,size:2});});
});
test('answers that are not a ranked text result are rejected',async()=>{
 for(const value of [{...answer,sort:'DEFAULT'},{...answer,search:undefined},{...answer,search:null},{...answer,search:{}},{...answer,search:{...answer.search,destinations:'Huế'}},{...answer,search:{...answer.search,destinations:[1]}},
  {...answer,content:[row('a',4),row('b',3)]},{...answer,content:[row('a',1),row('b',2)]},{...answer,content:[{...row('a',3),match:undefined},row('b',4)]}])
  await mocked(async()=>Response.json(value),async()=>{await assert.rejects(hotelApi.searchHotelOfferPage({q:'yên tĩnh',page:1,size:2}),e=>e.code==='INVALID_RESPONSE');});
});
test('too short or too long descriptions are not sent',async()=>{
 await mocked(()=>assert.fail('must not fetch'),async()=>{for(const q of ['a','a'.repeat(301)])await assert.rejects(hotelApi.searchHotelOfferPage({q}),e=>e.code==='VALIDATION');});
});
test('an unavailable text search falls back to the destination and says so',async()=>{
 for(const code of ['SEARCH_NOT_READY','SEARCH_BUSY']){
  const queries=[];
  await mocked(async url=>{const p=new URL(url).searchParams;queries.push(p.get('q'));return p.has('q')?unavailable(code):Response.json({...answer,sort:'DEFAULT',search:undefined});},async()=>{
   const result=await searchOffersByText(p=>hotelApi.searchHotelOfferPage(p),{cityId:'c',page:1,size:2},'yên tĩnh',true);
   assert.equal(result.textApplied,false);assert.equal(result.page.content.length,2);assert.deepEqual(queries,['yên tĩnh',null]);
  });
 }
});
test('without a destination an unavailable text search asks for one and does not search again',async()=>{
 let calls=0;await mocked(async()=>{calls++;return unavailable('SEARCH_NOT_READY');},async()=>{
  await assert.rejects(searchOffersByText(p=>hotelApi.searchHotelOfferPage(p),{},'yên tĩnh',false),e=>e instanceof TextSearchUnavailableError&&/chọn điểm đến/.test(e.message));
  assert.equal(calls,1);
 });
});
test('other failures are not hidden by the fallback',async()=>{
 for(const status of [400,500]){let calls=0;await mocked(async()=>{calls++;return new Response(null,{status});},async()=>{
  await assert.rejects(searchOffersByText(p=>hotelApi.searchHotelOfferPage(p),{cityId:'c'},'yên tĩnh',true),e=>e instanceof ReadApiError&&e.status===status);assert.equal(calls,1);});}
});
test('the description lives in the page address and resets page and sort',()=>{
 const original=new URLSearchParams('cityId=x&page=3&sort=PRICE_ASC&maxPrice=5');
 const next=patchTextQuery(original,'  gần   biển ');
 assert.equal(next.toString(),new URLSearchParams({cityId:'x',maxPrice:'5',q:'gần biển'}).toString());
 assert.equal(parseTextQuery(next,true),'gần biển');assert.equal(parseTextQuery(next,false),'');
 assert.equal(patchTextQuery(next,' ').has('q'),false);assert.equal(original.get('page'),'3');
});

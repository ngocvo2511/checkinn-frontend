import {test,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {articleHref,getHelpArticles,groupArticles} from '../lib/api/help.ts';
import {guidanceShown,parseConversation} from '../lib/api/agent.ts';

const article=(id,group,title)=>({id,group,title,body:`Nội dung ${id}`});
const articles=[article('cach-huy-phong','Hủy','Hủy đặt phòng ở đâu?'),article('tich-diem','Điểm','Tích điểm thế nào?'),article('hoan-tien','Hủy','Hoàn tiền ra sao?')];
const real=globalThis.fetch;
afterEach(()=>{globalThis.fetch=real;});
const answer=(body,status=200)=>{globalThis.fetch=async()=>new Response(JSON.stringify(body),{status});};

test('articles are read as they are, and nothing incomplete becomes an empty page',async()=>{
 answer({version:1,articles});assert.deepEqual(await getHelpArticles(),articles);
 for(const body of [[],{},{articles:[]},{articles:[{...articles[0],body:' '}]},{articles:[{...articles[0],id:'A b'}]},{articles:[articles[0],articles[0]]}]){
  answer(body);await assert.rejects(getHelpArticles(),{code:'INVALID_RESPONSE'});
 }
 answer({},503);await assert.rejects(getHelpArticles(),{code:'UPSTREAM'});
});

test('the filter reads titles with or without accents and keeps groups together',()=>{
 assert.deepEqual(groupArticles(articles).map(g=>[g.name,g.articles.map(a=>a.id)]),[['Hủy',['cach-huy-phong','hoan-tien']],['Điểm',['tich-diem']]]);
 for(const typed of ['đặt HỦY','dat huy','  Hủy  phòng '])assert.deepEqual(groupArticles(articles,typed).flatMap(g=>g.articles).map(a=>a.id),['cach-huy-phong']);
 assert.deepEqual(groupArticles(articles,'visa'),[]);
 assert.equal(articleHref('tich-diem'),'/help-center#tich-diem');
});

const view=patch=>({conversationId:'a'.repeat(22),revision:1,status:'UNSUPPORTED',outcome:null,message:'x',criteria:{},missingCriteria:[],pendingClarification:null,
 pendingConfirmation:null,selection:null,results:[],requiredActions:[],disclosures:[],errors:[],ingressGeneration:null,...patch});

test('malformed sources are dropped and the answer stays',()=>{
 const help={title:'Tích điểm',type:'HELP',excerpt:'Điểm…',articleId:'tich-diem'};
 const parsed=parseConversation(view({sources:[{...help,later:1}]}));
 assert.deepEqual(parsed.sources,[help]);assert.equal(guidanceShown(parsed),true);
 assert.equal(parseConversation(view({sources:Array(6).fill(help)})).sources.length,6); // four passages of the hotel and two articles
 assert.equal(guidanceShown(parseConversation(view({sources:[{title:'Chính sách',type:'POLICY',excerpt:'x'}]}))),false);
 for(const sources of [undefined,null,'x',[],[{}],[{...help,title:' '}],[{...help,articleId:'javascript:alert(1)'}],[{...help,excerpt:1}],[{...help,type:'help'}],Array(7).fill(help)]){
  const kept=parseConversation(view({sources}));assert.equal(kept.sources,undefined);assert.equal(kept.message,'x');assert.equal(guidanceShown(kept),false);
 }
 assert.equal(guidanceShown(null),false);
});

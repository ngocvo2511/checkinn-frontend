import test from 'node:test';
import assert from 'node:assert/strict';
import {authUser,readAuth,storeAuth,clearAuth} from '../lib/auth/session.ts';
import {clearLegacyKeys} from '../lib/auth/token-store.ts';
const fixture={token:'synthetic-internal-token',userId:'11111111-1111-4111-8111-111111111111',role:'OWNER',email:'owner@example.invalid',fullName:'Synthetic Owner'};
test('every internal role maps to the same identity and malformed or external identities are rejected',() => {
  for(const role of ['CUSTOMER','OWNER','ADMIN','TRANSPORT_OPERATOR','TOUR_OPERATOR']) assert.equal(authUser({...fixture,role}).role,role);
  for(const value of [null,{}, {...fixture,provider:'google'}, {...fixture,userId:undefined}, {...fixture,token:'undefined'}, {...fixture,role:'UNKNOWN'}]) assert.equal(authUser(value),null);
});
test('legacy keys are removed so a browser holding only old keys ends signed out',() => {
  const values=new Map([['authToken','a'],['accessToken','b'],['userId','c'],['token','kept']]);
  const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
  const session=new Map([['token','x'],['accessToken','y']]);
  clearLegacyKeys(storage,{getItem:k=>session.get(k)??null,setItem:()=>{},removeItem:k=>session.delete(k)});
  assert.deepEqual([...values.keys()],['token']);assert.equal(session.size,0);assert.equal(readAuth(storage),null);
});
test('storage migration retains legacy internal users, removes invalid sessions and never stores undefined tokens',()=>{
  const values=new Map(); const storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
  storage.setItem('user',JSON.stringify({...fixture,token:undefined}));storage.setItem('token',fixture.token);
  assert.equal(readAuth(storage).role,'OWNER');
  storeAuth(storage,authUser(fixture));assert.equal(readAuth(storage).userId,fixture.userId);
  storage.setItem('user',JSON.stringify({...fixture,provider:'google'}));assert.equal(readAuth(storage),null);
  clearAuth(storage);assert.equal(storage.getItem('token'),null);assert.equal(storage.getItem('user'),null);
});

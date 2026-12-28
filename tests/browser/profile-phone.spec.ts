import {test,expect,type Page} from '@playwright/test';
const userId='55555555-5555-4555-8555-555555555555';
const cors={'access-control-allow-origin':'http://127.0.0.1:3300','access-control-allow-credentials':'true','access-control-allow-headers':'Authorization,Content-Type','access-control-allow-methods':'GET,PUT,OPTIONS'};
async function openProfile(page:Page,phone:string){
 const sent:Record<string,unknown>[]=[];
 await page.addInitScript(userId=>{localStorage.setItem('token','synthetic-profile-token');localStorage.setItem('user',JSON.stringify({userId,fullName:'Synthetic Guest',role:'CUSTOMER'}));},userId);
 await page.route('**/*',async route=>{
  const request=route.request(),u=new URL(request.url());
  if(u.port==='8080'){
   if(request.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
   if(u.pathname==='/api/user/profile'){
    if(request.method()==='PUT'){sent.push(request.postDataJSON());return route.fulfill({headers:cors,json:{}});}
    return route.fulfill({headers:cors,json:{id:userId,fullName:'Synthetic Guest',email:'guest@example.invalid',phone}});
   }
   return route.fulfill({headers:cors,json:[]});
  }
  if(u.origin!=='http://127.0.0.1:3300')return route.abort();
  if(u.pathname==='/api/auth/session')return route.fulfill({json:null});
  return route.continue();
 });
 await page.goto('/personal-data');
 const field=page.getByLabel('Số điện thoại');
 await expect(field).toHaveValue(phone);
 return {sent,field,save:page.getByRole('button',{name:'Lưu thay đổi'})};
}
test('an invalid number is explained at the field and nothing is sent',async({page})=>{
 const {sent,field,save}=await openProfile(page,'');
 await expect(field).toHaveAttribute('placeholder','0912 345 678');
 for(const value of ['abc12','12345']){
  await field.fill(value);
  await expect(field).toHaveAttribute('aria-invalid','false');
  await save.click();
  await expect(field).toHaveAccessibleDescription(/Số điện thoại không hợp lệ/);
  await expect(field).toHaveAttribute('aria-invalid','true');
 }
 expect(sent).toEqual([]);
});
test('a national number is saved and shown in the +84 form',async({page})=>{
 const {sent,field,save}=await openProfile(page,'');
 await field.fill('091 234 5678');
 await save.click();
 await expect.poll(()=>sent.map(body=>body.phone)).toEqual(['+84912345678']);
 await expect(field).toHaveValue('+84912345678');
});
test('clearing the number sends an empty phone',async({page})=>{
 const {sent,field,save}=await openProfile(page,'+84912345678');
 await field.fill('');
 await save.click();
 await expect.poll(()=>sent.map(body=>body.phone)).toEqual(['']);
});
test('an invalid number is brought into view and focused',async({page})=>{
 await page.setViewportSize({width:1280,height:500});
 const {field,save}=await openProfile(page,'');
 await field.fill('abc12');
 await save.click();
 await expect(field).toBeFocused();
 const visible=(selector:string)=>page.locator(selector).evaluate(element=>{
  const {left,top,height}=element.getBoundingClientRect();
  return element.contains(document.elementFromPoint(left+5,top+height/2));
 });
 await expect.poll(()=>visible('#profile-phone')).toBe(true);
 await expect.poll(()=>visible('#profile-phone-error')).toBe(true);
});

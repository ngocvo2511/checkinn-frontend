import {test,expect,type Page,type Route} from '@playwright/test';
const hotelId='11111111-1111-4111-8111-111111111111',owner='22222222-2222-4222-8222-222222222222',changeId='33333333-3333-4333-8333-333333333333';
const cors={'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type,accept','access-control-allow-methods':'GET,PUT,POST,OPTIONS'};
const values=(suffix:string)=>({businessLicenseNumber:'BL-'+suffix,taxId:'TAX-'+suffix,operationLicenseNumber:'OP-'+suffix,ownerIdentityNumber:'ID-'+suffix});
const links=(tag:string)=>({businessLicenseUrl:`https://signed.example.invalid/${tag}-business.pdf?sig=1`,operationLicenseUrl:null,ownerIdentityFrontUrl:null,ownerIdentityBackUrl:null});
const change=(over:Record<string,unknown>={})=>({id:changeId,hotelId,hotelName:'Synthetic legal hotel',status:'PENDING',reason:null,baseRevision:4,createdAt:'2026-12-01T00:00:00Z',decidedAt:null,
 current:values('OLD'),proposed:values('NEW'),currentDocuments:links('old'),proposedDocuments:links('new'),...over});
const hotel={textEncoding:'PLAIN_V1',id:hotelId,name:'Synthetic legal hotel',description:'Synthetic description',ownerId:owner,starRating:3,approvedStatus:'APPROVED',isActive:true,
 accommodationType:'HOTEL',cityId:1,address:{street:'Synthetic',city:'Synthetic',country:'VN'},roomTypes:[],mediaAssets:[],amenityCategories:[],policies:[],faqs:[],questions:[]};
const docs={hotelId,approvedStatus:'APPROVED',...values('OLD')};
async function login(page:Page,role:string){
 await page.addInitScript(({owner,role})=>{localStorage.setItem('token','synthetic-legal-token');localStorage.setItem('user',JSON.stringify({userId:owner,fullName:'Synthetic user',role}));},{owner,role});
 page.on('dialog',d=>void d.accept());
}
async function mock(page:Page,handle:(u:URL,method:string,route:Route)=>Promise<boolean>|boolean){
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url()),method=route.request().method();
  if(u.port==='8080'){
   if(method==='OPTIONS')return route.fulfill({status:204,headers:cors});
   if(await handle(u,method,route))return;
   return route.fulfill({headers:cors,json:[]});
  }
  if(u.origin!=='http://127.0.0.1:3300')return route.abort();
  if(u.pathname==='/api/auth/session')return route.fulfill({json:null});
  return route.continue();
 });
}
test('admin sees current and proposed legal values, signed links, and approves',async({page})=>{
 await login(page,'ADMIN');let pending=[change()],approved=0;
 await mock(page,(u,m,route)=>{
  if(u.pathname.endsWith('/hotels/legal-changes/pending')){route.fulfill({headers:cors,json:pending});return true;}
  if(u.pathname.endsWith(`/legal-changes/${changeId}/approve`)&&m==='POST'){approved++;pending=[];route.fulfill({headers:cors,json:change({status:'APPROVED',currentDocuments:null,proposedDocuments:null})});return true;}
  return false;
 });
 await page.goto('/admin/pending');
 const section=page.getByRole('region',{name:'Duyệt thay đổi giấy tờ'});
 await expect(section.getByText('BL-OLD')).toBeVisible();await expect(section.getByText('BL-NEW')).toBeVisible();
 await expect(section.getByRole('link',{name:'Giấy phép kinh doanh'})).toHaveCount(2);
 await expect(section.getByRole('link',{name:'Giấy phép kinh doanh'}).last()).toHaveAttribute('href',/new-business\.pdf/);
 await section.getByRole('button',{name:'Chấp thuận giấy tờ'}).click();
 await expect.poll(()=>approved).toBe(1);
 await expect(section.getByText('Không có yêu cầu thay đổi giấy tờ chờ duyệt.')).toBeVisible();
});
test('admin rejection needs a reason and sends it',async({page})=>{
 await login(page,'ADMIN');let body:unknown=null;
 await mock(page,(u,m,route)=>{
  if(u.pathname.endsWith('/hotels/legal-changes/pending')){route.fulfill({headers:cors,json:body?[]:[change()]});return true;}
  if(u.pathname.endsWith(`/legal-changes/${changeId}/reject`)&&m==='POST'){body=route.request().postDataJSON();route.fulfill({headers:cors,json:change({status:'REJECTED',reason:'Ảnh mờ'})});return true;}
  return false;
 });
 await page.goto('/admin/pending');
 const section=page.getByRole('region',{name:'Duyệt thay đổi giấy tờ'});
 await expect(section.getByRole('button',{name:'Từ chối giấy tờ'})).toBeDisabled();
 await section.getByLabel(/Lý do từ chối giấy tờ/).fill('Ảnh mờ');
 await section.getByRole('button',{name:'Từ chối giấy tờ'}).click();
 await expect.poll(()=>body).toEqual({reason:'Ảnh mờ'});
});
test('hotel reject sends the loaded revision',async({page})=>{
 await login(page,'ADMIN');let seen:string|null=null;
 await mock(page,(u,m,route)=>{
  if(u.pathname.endsWith(`/hotels/pending/${hotelId}`)){route.fulfill({headers:cors,json:{...hotel,revision:7,approvedStatus:'PENDING',contactEmail:'a@example.invalid',contactPhone:'0900000000',createdAt:'2026-12-01T00:00:00Z',owner:{id:owner,fullName:'Owner',email:'o@example.invalid'}}});return true;}
  if(u.pathname.endsWith(`/hotels/${hotelId}/reject`)&&m==='POST'){seen=u.searchParams.get('revision');route.fulfill({headers:cors,body:'ok'});return true;}
  return false;
 });
 await page.goto('/admin/pending/'+hotelId);
 await page.getByPlaceholder('Mô tả ngắn gọn lý do không duyệt').fill('Thiếu hồ sơ');
 await page.getByRole('button',{name:'Từ chối',exact:true}).click();
 await expect.poll(()=>seen).toBe('7');
});
test('host edit on an approved hotel proposes a legal change instead of updating the hotel',async({page})=>{
 await login(page,'OWNER');let proposals=0,directWrites=0,history:unknown[]=[],fields:string|null=null;
 await mock(page,(u,m,route)=>{
  if(u.pathname.endsWith('/preview')){route.fulfill({headers:cors,json:hotel});return true;}
  if(u.pathname.endsWith('/documents')){route.fulfill({headers:cors,json:docs});return true;}
  if(u.pathname.endsWith(`/hotels/${hotelId}/legal-changes`)){
   if(m==='POST'){proposals++;fields=route.request().postData();history=[change()];route.fulfill({headers:cors,json:change()});return true;}
   route.fulfill({headers:cors,json:history});return true;
  }
  if(u.pathname.endsWith('/'+hotelId)&&m==='PUT'){directWrites++;route.fulfill({status:409,headers:cors,json:{code:'LEGAL_CHANGE_REVIEW_REQUIRED'}});return true;}
  return false;
 });
 await page.goto('/host/hotels/'+hotelId);
 const section=page.locator('#documents');
 await section.getByRole('button',{name:'Chỉnh sửa'}).click();
 await page.locator('form input[type="text"]').first().fill('BL-NEW');
 await page.getByRole('button',{name:'Lưu giấy tờ',exact:true}).click();
 await expect.poll(()=>proposals).toBe(1);
 expect(directWrites).toBe(0);expect(fields).toContain('businessLicenseNumber');
 await expect(section.getByRole('status')).toContainText('đang chờ quản trị viên duyệt');
 await expect(section.getByText('BL-OLD')).toBeVisible();
});
test('host sees the last rejection reason',async({page})=>{
 await login(page,'OWNER');
 await mock(page,(u,m,route)=>{
  if(u.pathname.endsWith('/preview')){route.fulfill({headers:cors,json:hotel});return true;}
  if(u.pathname.endsWith('/documents')){route.fulfill({headers:cors,json:docs});return true;}
  if(u.pathname.endsWith(`/hotels/${hotelId}/legal-changes`)){route.fulfill({headers:cors,json:[change({status:'REJECTED',reason:'Ảnh mờ',decidedAt:'2026-12-02T00:00:00Z'})]});return true;}
  return false;
 });
 await page.goto('/host/hotels/'+hotelId);
 await expect(page.locator('#documents').getByRole('alert')).toContainText('Ảnh mờ');
});

test('hotel reject 409 shows the reload message',async({page})=>{
 await login(page,'ADMIN');
 await mock(page,(u,m,route)=>{
  if(u.pathname.endsWith(`/hotels/pending/${hotelId}`)){route.fulfill({headers:cors,json:{...hotel,revision:7,approvedStatus:'PENDING',contactEmail:'a@example.invalid',contactPhone:'0900000000',createdAt:'2026-12-01T00:00:00Z',owner:{id:owner,fullName:'Owner',email:'o@example.invalid'}}});return true;}
  if(u.pathname.endsWith(`/hotels/${hotelId}/reject`)&&m==='POST'){route.fulfill({status:409,headers:cors,json:{code:'CONFLICT'}});return true;}
  return false;
 });
 await page.goto('/admin/pending/'+hotelId);
 await page.getByPlaceholder('Mô tả ngắn gọn lý do không duyệt').fill('Thiếu hồ sơ');
 await page.getByRole('button',{name:'Từ chối',exact:true}).click();
 await expect(page.getByRole('alert').filter({hasText:'Thông tin đã thay đổi, tải lại'})).toBeVisible();
});
test('hotel reject 400 shows the server message at the reason and allows sending again',async({page})=>{
 await login(page,'ADMIN');const notes:string[]=[];
 await mock(page,(u,m,route)=>{
  if(u.pathname.endsWith(`/hotels/pending/${hotelId}`)){route.fulfill({headers:cors,json:{...hotel,revision:7,approvedStatus:'PENDING',contactEmail:'a@example.invalid',contactPhone:'0900000000',createdAt:'2026-12-01T00:00:00Z',owner:{id:owner,fullName:'Owner',email:'o@example.invalid'}}});return true;}
  if(u.pathname.endsWith(`/hotels/${hotelId}/reject`)&&m==='POST'){
   notes.push(route.request().postDataJSON().note);
   route.fulfill(notes.length===1?{status:400,headers:cors,json:{message:'Cần lý do từ chối (1–1000 ký tự)'}}:{headers:cors,body:'ok'});return true;
  }
  return false;
 });
 await page.goto('/admin/pending/'+hotelId);
 const reason=page.getByLabel(/Lý do từ chối \(bắt buộc/);
 await expect(reason).toHaveAttribute('maxlength','1000');
 await reason.fill('Thiếu hồ sơ');
 await page.getByRole('button',{name:'Từ chối',exact:true}).click();
 await expect(reason).toHaveAccessibleDescription('Cần lý do từ chối (1–1000 ký tự)');
 await expect(page.getByRole('button',{name:'Duyệt khách sạn'})).toBeEnabled();
 await reason.fill('Thiếu giấy phép');
 await expect(page.getByText('Cần lý do từ chối (1–1000 ký tự)')).toHaveCount(0);
 await page.getByRole('button',{name:'Từ chối',exact:true}).click();
 await expect.poll(()=>notes).toEqual(['Thiếu hồ sơ','Thiếu giấy phép']);
});
test('unchanged submit on an approved hotel sends no request',async({page})=>{
 await login(page,'OWNER');let proposals=0;
 await mock(page,(u,m,route)=>{
  if(u.pathname.endsWith('/preview')){route.fulfill({headers:cors,json:hotel});return true;}
  if(u.pathname.endsWith('/documents')){route.fulfill({headers:cors,json:docs});return true;}
  if(u.pathname.endsWith(`/hotels/${hotelId}/legal-changes`)){if(m==='POST')proposals++;route.fulfill({headers:cors,json:[]});return true;}
  return false;
 });
 await page.goto('/host/hotels/'+hotelId);
 await page.locator('#documents').getByRole('button',{name:'Chỉnh sửa'}).click();
 await page.getByRole('button',{name:'Lưu giấy tờ',exact:true}).click();
 await expect(page.getByText('Bạn chưa thay đổi thông tin hoặc giấy tờ nào')).toBeVisible();
 expect(proposals).toBe(0);
});
test('a stale PENDING status that gets LEGAL_CHANGE_REVIEW_REQUIRED reloads the hotel and the next submit proposes a change',async({page})=>{
 await login(page,'OWNER');let previews=0,puts=0,proposals=0;
 await mock(page,(u,m,route)=>{
  if(u.pathname.endsWith('/preview')){previews++;route.fulfill({headers:cors,json:{...hotel,approvedStatus:previews===1?'PENDING':'APPROVED'}});return true;}
  if(u.pathname.endsWith('/documents')){route.fulfill({headers:cors,json:docs});return true;}
  if(u.pathname.endsWith(`/hotels/${hotelId}/legal-changes`)){if(m==='POST'){proposals++;route.fulfill({headers:cors,json:change()});return true;}route.fulfill({headers:cors,json:[]});return true;}
  if(u.pathname.endsWith('/'+hotelId)&&m==='PUT'){puts++;route.fulfill({status:409,headers:cors,json:{code:'LEGAL_CHANGE_REVIEW_REQUIRED',message:'review'}});return true;}
  return false;
 });
 await page.goto('/host/hotels/'+hotelId);
 const section=page.locator('#documents');
 await section.getByRole('button',{name:'Chỉnh sửa'}).click();
 await page.locator('form input[type="text"]').first().fill('BL-CHANGED');
 await page.getByRole('button',{name:'Lưu giấy tờ',exact:true}).click();
 await expect.poll(()=>previews).toBe(2);
 await expect(page.getByText('Trạng thái khách sạn đã thay đổi')).toBeVisible();
 await expect(page.getByText('Không thể xác nhận hồ sơ sau cập nhật')).toHaveCount(0);
 await expect(section.getByText('BL-OLD')).toBeVisible();
 await page.locator('form input[type="text"]').first().fill('BL-CHANGED');
 await page.getByRole('button',{name:'Lưu giấy tờ',exact:true}).click();
 await expect.poll(()=>proposals).toBe(1);expect(puts).toBe(1);
});
test('a proposal rejected with 409 because the hotel is no longer approved reloads and keeps documents',async({page})=>{
 await login(page,'OWNER');let previews=0;
 await mock(page,(u,m,route)=>{
  if(u.pathname.endsWith('/preview')){previews++;route.fulfill({headers:cors,json:hotel});return true;}
  if(u.pathname.endsWith('/documents')){route.fulfill({headers:cors,json:docs});return true;}
  if(u.pathname.endsWith(`/hotels/${hotelId}/legal-changes`)){if(m==='POST'){route.fulfill({status:409,headers:cors,json:{message:'not approved'}});return true;}route.fulfill({headers:cors,json:[]});return true;}
  return false;
 });
 await page.goto('/host/hotels/'+hotelId);
 const section=page.locator('#documents');
 await section.getByRole('button',{name:'Chỉnh sửa'}).click();
 await page.locator('form input[type="text"]').first().fill('BL-CHANGED');
 await page.getByRole('button',{name:'Lưu giấy tờ',exact:true}).click();
 await expect.poll(()=>previews).toBe(2);
 await expect(page.getByText('yêu cầu chưa được gửi')).toBeVisible();
 await expect(section.getByText('BL-OLD')).toBeVisible();
});
test('emptying an approved value is refused without a request',async({page})=>{
 await login(page,'OWNER');let proposals=0;
 await mock(page,(u,m,route)=>{
  if(u.pathname.endsWith('/preview')){route.fulfill({headers:cors,json:hotel});return true;}
  if(u.pathname.endsWith('/documents')){route.fulfill({headers:cors,json:docs});return true;}
  if(u.pathname.endsWith(`/hotels/${hotelId}/legal-changes`)){if(m==='POST')proposals++;route.fulfill({headers:cors,json:[]});return true;}
  return false;
 });
 await page.goto('/host/hotels/'+hotelId);
 await page.locator('#documents').getByRole('button',{name:'Chỉnh sửa'}).click();
 await page.locator('form input[type="text"]').nth(2).fill('');
 await page.getByRole('button',{name:'Lưu giấy tờ',exact:true}).click();
 await expect(page.getByText('Không thể xóa trống thông tin đã được duyệt')).toBeVisible();
 expect(proposals).toBe(0);
});
test('a non-approved hotel still uses the direct update and documents path',async({page})=>{
 await login(page,'OWNER');let puts=0,proposals=0;
 const draft={...hotel,approvedStatus:'REJECTED'};
 await mock(page,(u,m,route)=>{
  if(u.pathname.endsWith('/preview')){route.fulfill({headers:cors,json:draft});return true;}
  if(u.pathname.endsWith('/documents')){route.fulfill({headers:cors,json:{...docs,approvedStatus:'REJECTED'}});return true;}
  if(u.pathname.endsWith(`/hotels/${hotelId}/legal-changes`)){if(m==='POST')proposals++;route.fulfill({headers:cors,json:[]});return true;}
  if(u.pathname.endsWith('/'+hotelId)&&m==='PUT'){puts++;route.fulfill({headers:cors,json:{...draft,approvedStatus:'DRAFT'}});return true;}
  return false;
 });
 await page.goto('/host/hotels/'+hotelId);
 await page.locator('#documents').getByRole('button',{name:'Chỉnh sửa'}).click();
 await page.getByRole('button',{name:'Lưu giấy tờ',exact:true}).click();
 await expect.poll(()=>puts).toBe(1);
 expect(proposals).toBe(0);
});

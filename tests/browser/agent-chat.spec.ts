import {test,expect,type Page} from '@playwright/test';
const id='a'.repeat(22),reference='ref_'+'b'.repeat(32);
const token='synthetic.'+Buffer.from(JSON.stringify({role:'CUSTOMER'})).toString('base64')+'.signature';
const initial={conversationId:id,revision:0,status:'CREATED',outcome:null,message:null,criteria:{},missingCriteria:[],pendingClarification:null,pendingConfirmation:null,selection:null,results:[],requiredActions:[],disclosures:[],errors:[],ingressGeneration:null};
const hotel={type:'HOTEL',source:'SEARCH_RESULT',reference,name:'Khách sạn kiểm thử',referencePrice:800000,priceScope:'BASE_REFERENCE_PRICE_NOT_FINAL_TOTAL',availabilityScope:'NOT_CHECKED'};
const cors={'access-control-allow-origin':'*','access-control-allow-headers':'Authorization,Content-Type','access-control-allow-methods':'GET,POST,DELETE,OPTIONS'};
type Reply={status?:number;body?:object;delay?:number};
async function setup(page:Page,respond:(path:string,body:Record<string,unknown>|null,method:string)=>Reply|Promise<Reply>=()=>({body:initial}),role='CUSTOMER') {
 await page.addInitScript(({role,token})=>{localStorage.setItem('token',token);localStorage.setItem('user',JSON.stringify({userId:'11111111-1111-4111-8111-111111111111',token,role,fullName:'Chat Tester',provider:'credentials'}));},{role,token});
 await page.route('**/*',async route=>{const u=new URL(route.request().url());
  if(u.pathname==='/api/auth/session')return route.fulfill({json:{}});
  if(u.port==='8080'){
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
   if(u.pathname.startsWith('/api/agent/')){expect(route.request().headers().authorization).toBe(`Bearer ${token}`);const body=route.request().postDataJSON();if(body)expect(body).not.toHaveProperty('ingressGeneration');const r=await respond(u.pathname,body,route.request().method());if(r.delay)await new Promise(a=>setTimeout(a,r.delay));return route.fulfill({status:r.status||200,headers:cors,json:r.body||initial});}
   return route.fulfill({headers:cors,json:[]});
  }
  if(u.origin!=='http://127.0.0.1:3327')return route.abort();return route.continue();
 });
 await page.goto('/');
}
async function open(page:Page){await page.getByRole('button',{name:'Mở trợ lý CheckInn'}).click();await expect(page.getByRole('status')).toHaveCount(0);}
async function send(page:Page,text='Tìm khách sạn ở Đà Nẵng'){await page.getByLabel('Tin nhắn cho trợ lý').fill(text);await page.getByRole('button',{name:'Gửi tin nhắn',exact:true}).click();}
test('01 customer welcome/create, suggestions, keyboard minimize and reopen history',async({page})=>{
 await setup(page,async(path)=>({body:path.endsWith('/messages')?{...initial,revision:1,message:'Kết quả tìm kiếm',results:[hotel]}:initial}));await open(page);
 await page.getByRole('button',{name:'Tìm khách sạn ở Đà Nẵng',exact:true}).click();await expect(page.getByText('Kết quả tìm kiếm', {exact:true})).toBeVisible();
 await page.getByLabel('Tin nhắn cho trợ lý').press('Escape');await expect(page.getByRole('dialog')).toHaveCount(0);await open(page);await expect(page.getByText('Khách sạn kiểm thử',{exact:true})).toBeVisible();
});
test('02 browse/reference price, dated/filter results, empty versus dependency error',async({page})=>{
 let n=0;await setup(page,path=>({body:path.endsWith('/messages')?{...initial,revision:++n,outcome:n===3?'EMPTY':n===4?'UNAVAILABLE':'ANSWER',message:n===3?'Không tìm thấy kết quả':n===4?'Không thể kiểm tra dữ liệu':'Kết quả',results:n===1?[hotel]:n===2?[{...hotel,priceScope:'BASE_PRICE_PER_ROOM_NIGHT_NOT_FINAL_TOTAL',checkIn:'2026-12-10',checkOut:'2026-12-12',availableRooms:2,availabilityScope:'CHECKED_AT_READ_TIME_NOT_HELD'}]:[],errors:n===4?['DEPENDENCY_UNAVAILABLE']:[]}:initial}));await open(page);await send(page);await expect(page.getByText('Chưa kiểm tra phòng trống.',{exact:true})).toBeVisible();await expect(page.getByText('Giá tham khảo cơ sở;', {exact:false})).toBeVisible();
 await send(page,'10/12/2026 đến 12/12/2026, tối đa 1000000 VND/phòng/đêm');await expect(page.getByText('Giá cơ sở theo ngày lưu trú;', {exact:false})).toBeVisible();await expect(page.getByText('Số phòng trống được trả về: 2')).toBeVisible();
 await send(page,'Huế');await expect(page.getByText('Không tìm thấy kết quả',{exact:true})).toBeVisible();await expect(page.getByText('Không có kết quả phù hợp trong dữ liệu trả về.',{exact:true})).toBeVisible();await send(page,'Kiểm tra lại');await expect(page.getByText('đây không phải kết quả trống.',{exact:false})).toBeVisible();
});
test('03 hotel and room selection only opaque references',async({page})=>{
 let revision=0;const bodies:unknown[]=[];await setup(page,(path,body)=>{if(path.endsWith('/selections')){bodies.push(body);return {body:{...initial,revision:++revision,status:'SELECTED',selection:{type:'ROOM'}}};}return {body:path.endsWith('/messages')?{...initial,revision:++revision,message:'Chọn kết quả',results:[{...hotel,type:revision===1?'HOTEL':'ROOM',source:'ROOM_LIST'}]}:initial};});await open(page);await send(page);await page.getByRole('button',{name:'Chọn khách sạn',exact:true}).click();await expect(page.getByText('Đã chọn.',{exact:false})).toBeVisible();await send(page,'Các loại phòng');await page.getByRole('button',{name:'Chọn phòng',exact:true}).click();await expect.poll(()=>bodies.length).toBe(2);expect(bodies[0]).toEqual({expectedRevision:1,reference});
});
test('04 exact pending occupancy confirmation and clarification',async({page})=>{
 const pending={confirmationType:'OCCUPANCY',adults:2,children:0,rooms:1};let captured:unknown;
 await setup(page,(path,body)=>{if(path.endsWith('/confirmations')){captured=body;return {body:{...initial,revision:2,status:'OCCUPANCY_CONFIRMED'}};}return {body:path.endsWith('/messages')?{...initial,revision:1,status:'NEED_OCCUPANCY',message:'Vui lòng xác nhận',pendingConfirmation:pending,pendingClarification:'OCCUPANCY'}:initial};});await open(page);await send(page);await page.getByRole('button',{name:'Xác nhận số khách và số phòng',exact:true}).click();await expect(page.getByText('Đã xác nhận số khách', {exact:false})).toBeVisible();expect(captured).toEqual({expectedRevision:1,confirmationType:'OCCUPANCY',occupancy:{adults:2,children:0,rooms:1}});
});
test('05 availability date change does not imply hold',async({page})=>{
 let n=0;await setup(page,path=>({body:path.endsWith('/messages')?{...initial,revision:++n,message:'Kiểm tra phòng',results:[{type:'AVAILABILITY',source:'AVAILABILITY_CHECK',reference:null,available:n===1,availableRooms:n===1?3:0,availabilityScope:'CHECKED_AT_READ_TIME_NOT_HELD',checkIn:n===1?'2026-12-10':'2026-12-15',checkOut:'2026-12-17'}]}:initial}));await open(page);await send(page);await expect(page.getByText('Còn phòng cho yêu cầu này: 3')).toBeVisible();await send(page,'Đổi ngày');await expect(page.getByText('Hết phòng cho yêu cầu này: 0')).toBeVisible();await expect(page.getByText('Tại thời điểm kiểm tra. Chưa giữ phòng.').last()).toBeVisible();
});
test('06 comparison and nullable review facts render without arithmetic',async({page})=>{
 await setup(page,path=>({body:path.endsWith('/messages')?{...initial,revision:1,message:'So sánh hai khách sạn',results:[hotel,{...hotel,name:'Khách sạn thứ hai',reference:null},{type:'REVIEW_SUMMARY',source:'REVIEW_SUMMARY',reference:null,totalReviews:2,averageRating:8.5}],disclosures:['COMPARISON_TWO_SELECTED_ONLY']}:initial}));await open(page);await send(page);await expect(page.getByText('2 đánh giá · Điểm trung bình 8.5')).toBeVisible();await expect(page.getByText('So sánh chỉ áp dụng cho hai khách sạn đã chọn.')).toBeVisible();
});
test('07 expired reference after human reading interval offers reselection, no replay',async({page})=>{
 let posts=0;await setup(page,(path,_body,method)=>{if(path.endsWith('/selections')){posts++;return {status:409,body:{code:'SELECTION_NOT_ADMITTED'}};}return {body:method==='GET'?{...initial,revision:1,status:'SNAPSHOT'}:path.endsWith('/messages')?{...initial,revision:1,message:'Danh sách phòng',results:[{...hotel,type:'ROOM'}]}:initial};});await open(page);await send(page);await expect(page.getByRole('button',{name:'Chọn phòng',exact:true})).toBeVisible();await new Promise(r=>setTimeout(r,31000));await page.getByRole('button',{name:'Chọn phòng',exact:true}).click();await expect(page.getByRole('dialog').getByRole('alert')).toContainText('chọn lại');expect(posts).toBe(1);await expect(page.getByRole('button',{name:'Chọn phòng',exact:true})).toBeDisabled();
});
test('08 conversation expiry clears private transcript and starts fresh',async({page})=>{
 let create=0;await setup(page,path=>path.endsWith('/messages')?{status:404,body:{code:'NOT_FOUND'}}:{body:{...initial,conversationId:(++create===1?'a':'c').repeat(22)}});await open(page);await send(page,'Nội dung riêng');await expect(page.getByRole('log').getByText('Nội dung riêng',{exact:true})).toHaveCount(0);await page.getByRole('button',{name:'Bắt đầu phiên mới',exact:true}).click();
 // Phase 9B: the button only clears the notice; the next message creates the new conversation.
 await expect(page.getByRole('dialog').getByRole('alert')).toHaveCount(0);await page.waitForTimeout(300);expect(create).toBe(1);
 await send(page,'Tin sau khi hết hạn');await expect.poll(()=>create).toBe(2);
});
test('09 out of order response and REQUEST_SUPERSEDED never overwrite latest',async({page})=>{
 let n=0;await setup(page,path=>{if(!path.endsWith('/messages'))return {body:initial};n++;return n===1?{body:{...initial,revision:2,message:'Phản hồi cũ',ingressGeneration:1},delay:800}:{body:{...initial,revision:1,message:'Phản hồi mới',ingressGeneration:2}};});await open(page);await send(page,'Tin cũ');await send(page,'Tin mới');await expect(page.getByText('Phản hồi mới',{exact:true})).toBeVisible();await page.getByLabel('Tin nhắn cho trợ lý').fill('Tin cũ');await page.waitForTimeout(1000);await expect(page.getByText('Phản hồi cũ',{exact:true})).toHaveCount(0);await expect(page.getByLabel('Tin nhắn cho trợ lý')).toHaveValue('Tin cũ');
});
test('10 stale/busy/504 recover with GET, no automatic POST replay',async({page})=>{
 let posts=0,gets=0;await setup(page,(path,_body,method)=>{if(method==='GET'){gets++;return {body:{...initial,revision:posts,status:'SNAPSHOT'}};}if(path.endsWith('/messages')){posts++;return {status:posts===3?504:409,body:{code:posts===1?'STALE_REVISION':posts===2?'SESSION_BUSY':'DEPENDENCY_TIMEOUT'}};}return {body:initial};});await open(page);for(let i=1;i<=3;i++){await send(page,'Kiểm tra '+i);await expect.poll(()=>gets).toBe(i);await expect(page.getByRole('status')).toHaveCount(0);}expect(posts).toBe(3);
});
test('11 401/403/429/503 feedback and customer-only visibility',async({page})=>{
 for(const status of [429,503,401,403]){await setup(page,path=>path.endsWith('/messages')?{status,body:{code:'UNAVAILABLE',message:'private provider body'}}:{body:initial});await open(page);await send(page);await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();await expect(page.getByText('private provider body')).toHaveCount(0);}
 await setup(page,()=>({body:initial}),'OWNER');await expect(page.getByRole('button',{name:'Mở trợ lý CheckInn'})).toHaveCount(0);
});
test('12 account switch/logout isolation and desktop/mobile screenshots',async({page})=>{
 await setup(page,path=>({body:path.endsWith('/messages')?{...initial,revision:1,message:'Thông tin phiên A',results:[hotel]}:initial}));await open(page);await send(page);await expect(page.getByText('Thông tin phiên A',{exact:true})).toBeVisible();await page.screenshot({path:'test-results/agent/desktop.png'});await page.setViewportSize({width:390,height:844});await expect(page.getByRole('dialog')).toBeVisible();expect(await page.getByRole('dialog').evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=0 && r.right<=innerWidth && el.scrollWidth<=el.clientWidth;})).toBe(true);await page.screenshot({path:'test-results/agent/mobile.png'});
 await page.evaluate(()=>{const user=JSON.parse(localStorage.getItem('user')!);user.userId='22222222-2222-4222-8222-222222222222';user.token='other-synthetic-token';localStorage.setItem('user',JSON.stringify(user));localStorage.setItem('token',user.token);window.dispatchEvent(new Event('checkinn:auth-changed'));});await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.getByText('Thông tin phiên A',{exact:true})).toHaveCount(0);
 // Phase 9: account A's saved ID is never reopened by account B, and is removed.
 await expect.poll(()=>page.evaluate(()=>sessionStorage.getItem('checkinn.agent.conversation'))).toBeNull();
 await page.evaluate(()=>{localStorage.removeItem('user');localStorage.removeItem('token');window.dispatchEvent(new Event('checkinn:auth-changed'));});await expect(page.getByRole('button',{name:'Mở trợ lý CheckInn'})).toHaveCount(0);
 await page.evaluate(()=>sessionStorage.setItem('checkinn.agent.conversation','{"account":"x","conversationId":"aaaaaaaaaaaaaaaaaaaaaa"}'));
 await page.evaluate(()=>window.dispatchEvent(new Event('checkinn:auth-changed')));await page.reload(); // signed out: the saved ID goes
 await expect.poll(()=>page.evaluate(()=>sessionStorage.getItem('checkinn.agent.conversation'))).toBeNull();
});
test('13 phase 6A: Thử lại only on click, exactly once, same message and current revision; disabled offers none',async({page})=>{
 const posts:{expectedRevision?:unknown;message?:unknown}[]=[];
 await setup(page,(path,body)=>{
  if(!path.endsWith('/messages'))return {body:initial};
  posts.push(body as {expectedRevision?:unknown;message?:unknown});
  return posts.length===1
   ? {body:{...initial,revision:1,status:'READ_UNAVAILABLE',outcome:'UNAVAILABLE',message:'Chưa đủ dữ liệu được xác minh để trả lời yêu cầu này.',errors:['DEPENDENCY_UNAVAILABLE'],retryable:true}}
   : {body:{...initial,revision:2,status:'GROUNDED',outcome:'ANSWER',message:'Kết quả sau khi thử lại',results:[hotel],retryable:false}};
 });
 await open(page);await send(page,'Tìm khách sạn ở Đà Lạt');
 await expect(page.getByText('Chưa lấy được dữ liệu để trả lời; đây không phải kết quả trống.',{exact:false})).toBeVisible();
 const retry=page.getByRole('button',{name:'Thử lại',exact:true});await expect(retry).toBeVisible();
 await page.waitForTimeout(1500);expect(posts).toHaveLength(1);
 await retry.dblclick();
 await expect(page.getByText('Kết quả sau khi thử lại',{exact:true})).toBeVisible();await page.waitForTimeout(800);
 expect(posts).toHaveLength(2);expect(posts[1]).toEqual({expectedRevision:1,message:'Tìm khách sạn ở Đà Lạt'});
 await expect(retry).toHaveCount(0);
 await setup(page,path=>path.endsWith('/messages')?{status:503,body:{code:'AGENT_DISABLED',retryable:false}}:{body:initial});
 await open(page);await send(page);
 await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Trợ lý hiện đang tắt');
 await expect(page.getByRole('button',{name:'Thử lại',exact:true})).toHaveCount(0);
});
test('14 phase 7: card READ buttons, selection READs and general policy via /reads only',async({page})=>{
 const reads:unknown[]=[];let revision=0;
 const policy={type:'CANCELLATION_POLICY',source:'CANCELLATION_POLICY',freeCancellationHours:24,checkInTime:'14:00',timeZone:'Asia/Ho_Chi_Minh',policyScope:'GENERAL_ONLY'};
 await setup(page,(path,body)=>{
  if(path.endsWith('/reads')){reads.push(body);const b=body as {readType:string};
   return {body:b.readType==='CANCELLATION_POLICY'?{...initial,revision:++revision,status:'GROUNDED',message:'Chính sách hủy chung',results:[policy],disclosures:['GENERAL_POLICY_ONLY']}
    :{...initial,revision:++revision,status:'GROUNDED',message:'Danh sách phòng',selection:{type:'HOTEL',hotelId:'h',roomTypeId:null},results:[{...hotel,type:'ROOM',source:'ROOM_LIST',name:'Phòng kiểm thử'}]}};}
  return {body:path.endsWith('/messages')?{...initial,revision:++revision,message:'Kết quả',results:[hotel]}:initial};
 });
 await open(page);await send(page);
 await page.getByRole('button',{name:'Xem phòng',exact:true}).click();
 await expect(page.getByText('Phòng kiểm thử',{exact:true})).toBeVisible();
 expect(reads[0]).toEqual({expectedRevision:1,readType:'ROOMS',reference});
 // Selected hotel offers its READs; room card offers detail; availability waits for confirmed dates/occupancy.
 await expect(page.getByText('Với lựa chọn hiện tại:')).toBeVisible();
 await expect(page.getByRole('button',{name:'Chi tiết phòng',exact:true})).toBeEnabled();
 await expect(page.getByRole('button',{name:'Kiểm tra còn phòng',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Xem đánh giá',exact:true}).last().click();
 await expect.poll(()=>reads.length).toBe(2);expect(reads[1]).toEqual({expectedRevision:2,readType:'REVIEWS'});
 await page.getByRole('button',{name:'Chính sách hủy',exact:true}).click();
 await expect(page.getByText('Chính sách hủy chung, không phải điều kiện hoàn tiền của đơn cụ thể.')).toBeVisible();
 expect(reads[2]).toEqual({expectedRevision:3,readType:'CANCELLATION_POLICY'});
});
test('15 phase 7: refused cancellation offers the general policy; FILTERS proposal is confirmed exactly',async({page})=>{
 const bodies:{path:string;body:unknown}[]=[];let revision=0;
 await setup(page,(path,body)=>{
  if(body && path!=='/api/agent/conversations')bodies.push({path,body});
  if(path.endsWith('/reads'))return {body:{...initial,revision:++revision,status:'GROUNDED',message:'Chính sách hủy chung',results:[{type:'CANCELLATION_POLICY',source:'CANCELLATION_POLICY',policyScope:'GENERAL_ONLY',freeCancellationHours:24}]}};
  if(path.endsWith('/confirmations'))return {body:{...initial,revision:++revision,status:'FILTERS_CONFIRMED'}};
  if(!path.endsWith('/messages'))return {body:initial};
  return bodies.length===1
   ? {body:{...initial,revision:++revision,status:'UNSUPPORTED',message:'Mình chỉ hỗ trợ tìm kiếm và xem thông tin khách sạn.',suggestedReads:['CANCELLATION_POLICY']}}
   : {body:{...initial,revision:++revision,status:'NEED_CONFIRMATION',message:'Hãy xác nhận bộ lọc.',pendingProposals:[{confirmationType:'FILTERS',amenityCodes:['POOL']}]}};
 });
 await open(page);await send(page,'Hủy đặt phòng giúp tôi');
 await page.getByRole('button',{name:'Xem chính sách hủy chung',exact:true}).click();
 await expect(page.getByText('không phải điều kiện hoàn tiền',{exact:false})).toBeVisible();
 expect(bodies[1]).toEqual({path:`/api/agent/conversations/${id}/reads`,body:{expectedRevision:1,readType:'CANCELLATION_POLICY'}});
 await send(page,'Khách sạn có hồ bơi ở Đà Nẵng');
 await expect(page.getByText('Tiện ích: POOL',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Xác nhận bộ lọc',exact:true}).click();
 await expect(page.getByText('Đã xác nhận bộ lọc.',{exact:false})).toBeVisible();
 expect(bodies[3].body).toEqual({expectedRevision:3,confirmationType:'FILTERS',filters:{accommodationTypes:[],amenityCodes:['POOL']}});
});
// Phase 8 (intercepted backend, synthetic data; not full-stack evidence).
const bookingRef='ref_'+'k'.repeat(32),doneRef='ref_'+'m'.repeat(32),cf='cf_'+'q'.repeat(22);
const myBooking={reference:bookingRef,hotelName:'Khách sạn tổng hợp',roomName:'Phòng tổng hợp',checkIn:'2026-12-25',checkOut:'2026-12-27',adults:2,children:0,rooms:1,status:'CONFIRMED',totalAmount:1600000,paidAmount:1600000,paymentMethod:'VNPAY',paymentState:'PAID',actions:['DETAIL','CANCEL']};
const pastBooking={...myBooking,reference:doneRef,hotelName:'Khách sạn đã ở',status:'CHECKED_OUT',actions:['DETAIL']};
const cancelCard={confirmationType:'CANCEL_BOOKING',confirmationId:cf,confirmable:true,hotelName:'Khách sạn tổng hợp',roomName:'Phòng tổng hợp',checkIn:'2026-12-25',checkOut:'2026-12-27',outcome:'CANCELLABLE_FULL_REFUND_REQUEST',refundAmount:1600000,currency:'VND',freeCancellationUntil:'2026-12-24T07:00:00Z',expiresAt:'2026-12-14T05:05:00Z'};
test('16 phase 8: Đơn của tôi → Hủy đơn này → one confirmed CANCEL_BOOKING with the server confirmationId',async({page})=>{
 const bodies:{path:string;body:unknown}[]=[];let revision=0;
 await setup(page,(path,body)=>{
  if(body && path!=='/api/agent/conversations')bodies.push({path,body});
  const b=body as {readType?:string}|null;
  if(path.endsWith('/reads') && b?.readType==='MY_BOOKINGS')return {body:{...initial,revision:++revision,status:'MY_BOOKINGS',outcome:'COMPLETE',message:'Đây là các đơn của bạn.',bookings:[myBooking,pastBooking],disclosures:['PERSONAL_BOOKINGS_OWN_ACCOUNT']}};
  if(path.endsWith('/reads') && b?.readType==='CANCEL_PREVIEW')return {body:{...initial,revision:++revision,status:'NEED_CONFIRMATION',outcome:'COMPLETE',message:'Bạn xác nhận hủy đơn này?',pendingWrite:cancelCard,requiredActions:['CONFIRM_CANCEL_BOOKING']}};
  if(path.endsWith('/confirmations'))return {delay:600,body:{...initial,revision:++revision,status:'WRITE_RESULT',outcome:'COMPLETE',message:'Đã hủy đơn. Yêu cầu hoàn tiền đã được tạo và đang chờ quản trị viên xử lý.',writeResult:{confirmationType:'CANCEL_BOOKING',confirmationId:cf,outcome:'CANCELLED',refundAmount:1600000,currency:'VND',refundRequested:true,replayed:false}}};
  return {body:initial};
 });
 await open(page);
 await page.getByRole('button',{name:'Đơn của tôi',exact:true}).click();
 await expect(page.getByTestId('agent-booking-card')).toHaveCount(2);
 await expect(page.getByTestId('agent-booking-card').filter({hasText:'Khách sạn đã ở'}).getByRole('button',{name:'Hủy đơn này'})).toHaveCount(0);
 await page.getByRole('button',{name:'Hủy đơn này',exact:true}).click();
 const card=page.getByTestId('agent-cancel-card');
 await expect(card).toContainText('1.600.000');await expect(card).toContainText('Hoàn tiền do quản trị viên xử lý sau khi hủy.');
 await card.getByRole('button',{name:'Xác nhận hủy',exact:true}).dblclick();
 await expect(page.getByText('Đã hủy đơn. Yêu cầu hoàn tiền',{exact:false})).toBeVisible();
 await page.waitForTimeout(800);
 const confirmations=bodies.filter(x=>x.path.endsWith('/confirmations'));
 expect(confirmations).toEqual([{path:`/api/agent/conversations/${id}/confirmations`,body:{expectedRevision:2,confirmationType:'CANCEL_BOOKING',confirmationId:cf}}]);
 expect(bodies.slice(0,2).map(x=>x.body)).toEqual([{expectedRevision:0,readType:'MY_BOOKINGS'},{expectedRevision:1,readType:'CANCEL_PREVIEW',reference:bookingRef}]);
 await expect(card.getByRole('button',{name:'Xác nhận hủy',exact:true})).toBeDisabled();
 // No raw booking ID is ever shown or sent.
 expect(JSON.stringify(bodies)).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
});
for(const width of [375,1280])test(`greeting and cancellation cards name the refund only where there is one (${width} px)`,async({page})=>{
 const outcomes=['CANCELLABLE_NO_CHARGE','CANCELLABLE_FULL_REFUND_REQUEST'];let revision=0,previews=0;
 await setup(page,(path,body)=>{
  const b=body as {readType?:string}|null;
  if(path.endsWith('/reads') && b?.readType==='MY_BOOKINGS')return {body:{...initial,revision:++revision,status:'MY_BOOKINGS',outcome:'COMPLETE',message:'Đơn của bạn',bookings:[myBooking]}};
  if(path.endsWith('/reads')){const outcome=outcomes[previews++];
   return {body:{...initial,revision:++revision,status:'NEED_CONFIRMATION',outcome:'COMPLETE',message:'Bạn xác nhận hủy đơn này?',pendingWrite:{...cancelCard,outcome,refundAmount:outcome==='CANCELLABLE_NO_CHARGE'?undefined:1600000},requiredActions:['CONFIRM_CANCEL_BOOKING']}};}
  return {body:initial};
 });
 await page.setViewportSize({width,height:740});await open(page);
 await expect(page.getByText('Trợ lý chỉ đặt phòng hoặc hủy đơn khi bạn bấm nút xác nhận trên thẻ, và không tự thanh toán. Hoàn tiền do quản trị viên xử lý.',{exact:true})).toBeVisible();
 await page.screenshot({path:`test-results/agent/greeting-${width}.png`});
 const card=page.getByTestId('agent-cancel-card').last(),refund='Hoàn tiền do quản trị viên xử lý sau khi hủy.';
 for(const free of [true,false]){
  await page.getByRole('button',{name:'Đơn của tôi',exact:true}).last().click();
  await page.getByRole('button',{name:'Hủy đơn này',exact:true}).last().click();
  await expect(card.getByRole('button',{name:'Xác nhận hủy',exact:true})).toBeEnabled();
  if(free){await expect(card).toContainText('không phát sinh hoàn tiền');await expect(card).not.toContainText(refund);}
  else await expect(card).toContainText(refund);
  await page.screenshot({path:`test-results/agent/cancel-${free?'free':'refund'}-${width}.png`});
 }
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});
test('17 phase 8: unconfirmable preview offers no button; WRITE_DISABLED keeps the chat; lost cancel response reloads, never resends',async({page})=>{
 let revision=0,confirmations=0,gets=0;let mode:'review'|'disabled'|'timeout'='review';
 await setup(page,(path,body,method)=>{
  if(method==='GET'){gets++;return {body:{...initial,revision,status:'SNAPSHOT'}};}
  const b=body as {readType?:string}|null;
  if(path.endsWith('/reads') && b?.readType==='MY_BOOKINGS')return {body:{...initial,revision:++revision,status:'MY_BOOKINGS',outcome:'COMPLETE',message:'Đơn của bạn',bookings:[myBooking]}};
  if(path.endsWith('/reads') && b?.readType==='CANCEL_PREVIEW'){
   if(mode==='disabled')return {status:403,body:{code:'WRITE_DISABLED',retryable:false}};
   return {body:{...initial,revision:++revision,status:mode==='review'?'CANCELLATION_NOT_AVAILABLE_HERE':'NEED_CONFIRMATION',outcome:'COMPLETE',message:'Kết quả xem trước',
    pendingWrite:mode==='review'?{confirmationType:'CANCEL_BOOKING',confirmable:false,outcome:'REVIEW_REQUIRED'}:cancelCard,requiredActions:mode==='review'?[]:['CONFIRM_CANCEL_BOOKING']}};
  }
  if(path.endsWith('/confirmations')){confirmations++;return {status:504,body:{code:'DEPENDENCY_TIMEOUT'}};}
  return {body:initial};
 });
 await open(page);
 await page.getByRole('button',{name:'Đơn của tôi',exact:true}).click();
 await page.getByRole('button',{name:'Hủy đơn này',exact:true}).last().click();
 await expect(page.getByTestId('agent-cancel-card').last()).toContainText('Trợ lý không hủy đơn này');
 await expect(page.getByRole('button',{name:'Xác nhận hủy',exact:true})).toHaveCount(0);
 mode='disabled';
 await page.getByRole('button',{name:'Đơn của tôi',exact:true}).click();
 await page.getByRole('button',{name:'Hủy đơn này',exact:true}).last().click();
 await expect(page.getByRole('dialog').getByRole('alert')).toContainText('chưa hỗ trợ hủy đơn');
 await expect(page.getByRole('button',{name:'Đơn của tôi',exact:true})).toBeEnabled();
 mode='timeout';
 await page.getByRole('button',{name:'Đơn của tôi',exact:true}).click();
 await page.getByRole('button',{name:'Hủy đơn này',exact:true}).last().click();
 await page.getByRole('button',{name:'Xác nhận hủy',exact:true}).last().click();
 await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Chưa xác định được kết quả hủy');
 await expect.poll(()=>gets).toBe(1);await page.waitForTimeout(800);expect(confirmations).toBe(1);
});
test('18 phase 8: "Đặt phòng này" opens /booking with the server-verified params; expired login signs out',async({page})=>{
 const bookingLink={path:'/booking',params:{hotelId:'11111111-1111-4111-8111-111111111111',hotelName:'Khách sạn tổng hợp',roomId:'22222222-2222-4222-8222-222222222222',roomName:'Phòng tổng hợp',roomPrice:'800000.00',checkIn:'2026-12-25',checkOut:'2026-12-27',adults:'2',children:'0',rooms:'1',quantity:'1'}};
 let posts=0;
 await setup(page,path=>{
  if(path.endsWith('/messages'))return {body:{...initial,revision:1,status:'GROUNDED',outcome:'ANSWER',message:'Còn phòng',results:[{type:'AVAILABILITY',source:'AVAILABILITY_CHECK',available:true,availableRooms:3,availabilityScope:'CHECKED_AT_READ_TIME_NOT_HELD',checkIn:'2026-12-25',checkOut:'2026-12-27',bookingLink}]}};
  if(path.endsWith('/reads')){posts++;return {status:401,body:{code:'UNAUTHENTICATED'}};}
  return {body:initial};
 });
 await open(page);await send(page,'Còn phòng không?');
 const book=page.getByRole('link',{name:'Đặt phòng này',exact:true});
 const href=await book.getAttribute('href');
 const params=new URL(href!,'http://127.0.0.1:3327').searchParams;
 expect(new URL(href!,'http://127.0.0.1:3327').pathname).toBe('/booking');
 expect(Object.fromEntries(params)).toEqual(bookingLink.params);
 // Expired login: the personal read is 401 and the refresh is refused, so the app signs out (no fabricated empty list).
 await page.route('**/api/auth/refresh',route=>route.fulfill({status:401,headers:{...cors,'access-control-allow-credentials':'true','access-control-allow-origin':'http://127.0.0.1:3327'},json:{code:'UNAUTHORIZED'}}));
 await page.getByRole('button',{name:'Đơn của tôi',exact:true}).click();
 await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.getByTestId('agent-booking-card')).toHaveCount(0);expect(posts).toBe(1);
 await setup(page,path=>({body:path.endsWith('/messages')?{...initial,revision:1,status:'GROUNDED',outcome:'ANSWER',message:'Còn phòng',results:[{type:'AVAILABILITY',source:'AVAILABILITY_CHECK',available:true,availabilityScope:'CHECKED_AT_READ_TIME_NOT_HELD',bookingLink}]}:initial}));
 await open(page);await send(page,'Còn phòng không?');
 await page.getByRole('link',{name:'Đặt phòng này',exact:true}).click();
 await expect(page).toHaveURL(/\/booking\?hotelId=11111111-1111-4111-8111-111111111111&hotelName=/);
});
// Phase 9 (intercepted backend, not full-stack): reload keeps the conversation, "Cuộc trò chuyện mới" closes it, CONVERSATION_LIMIT copy.
test('19 phase 9: F5 reopens the same conversation with GET only; sessionStorage holds only the ID and an account hash',async({page})=>{
 const calls:string[]=[];
 await setup(page,(path,_body,method)=>{calls.push(`${method} ${path}`);
  if(method==='GET')return {body:{...initial,revision:1,status:'SNAPSHOT',criteria:{cityName:'Đà Nẵng'}}};
  return {body:path.endsWith('/messages')?{...initial,revision:calls.filter(c=>c.endsWith('/messages')).length,message:'Kết quả ở Đà Nẵng',results:[hotel]}:initial};});
 await open(page);await send(page);await expect(page.getByText('Kết quả ở Đà Nẵng',{exact:true})).toBeVisible();
 const stored=await page.evaluate(()=>({keys:Object.keys(sessionStorage),value:sessionStorage.getItem('checkinn.agent.conversation')}));
 expect(stored.keys).toEqual(['checkinn.agent.conversation']);
 const saved=JSON.parse(stored.value!);expect(Object.keys(saved).sort()).toEqual(['account','conversationId']);expect(saved.conversationId).toBe(id);expect(saved.account).toMatch(/^[0-9a-f]{32}$/);
 for(const forbidden of ['eyJ','Bearer',token,'Đà Nẵng','Kết quả','11111111-1111'])expect(stored.value).not.toContain(forbidden);
 await page.reload();
 await expect.poll(()=>calls.filter(c=>c===`GET /api/agent/conversations/${id}`).length).toBe(1);
 await open(page);
 await expect(page.getByText('Đã mở lại cuộc trò chuyện đang dở.',{exact:false})).toBeVisible();
 expect(calls.filter(c=>c==='POST /api/agent/conversations')).toHaveLength(1); // no second conversation after F5
 expect(calls.filter(c=>c.endsWith('/messages'))).toHaveLength(1); // nothing resent
 await send(page,'Gửi tiếp sau F5');await expect(page.getByText('Kết quả ở Đà Nẵng',{exact:true})).toBeVisible();
 expect(calls.filter(c=>c.endsWith('/messages'))).toHaveLength(2);expect(calls.filter(c=>c==='POST /api/agent/conversations')).toHaveLength(1);
});
test('20 phase 9: an expired saved conversation is forgotten silently; the next message starts a new one',async({page})=>{
 const calls:string[]=[];
 await setup(page,(path,_body,method)=>{calls.push(`${method} ${path}`);return method==='GET'?{status:404,body:{code:'NOT_FOUND'}}:{body:{...initial,conversationId:'c'.repeat(22)}};});
 await page.evaluate(async id=>{const raw=new TextEncoder().encode('checkinn-agent:11111111-1111-4111-8111-111111111111');const d=new Uint8Array(await crypto.subtle.digest('SHA-256',raw));
  sessionStorage.setItem('checkinn.agent.conversation',JSON.stringify({account:Array.from(d.slice(0,16),b=>b.toString(16).padStart(2,'0')).join(''),conversationId:id}));},id);
 await page.reload();await expect.poll(()=>calls.includes(`GET /api/agent/conversations/${id}`)).toBe(true);
 await open(page);await expect(page.getByRole('dialog').getByRole('alert')).toHaveCount(0);
 await page.waitForTimeout(300);expect(calls.filter(c=>c==='POST /api/agent/conversations')).toHaveLength(0); // opening creates nothing
 expect(await page.evaluate(()=>sessionStorage.getItem('checkinn.agent.conversation'))).toBeNull();
 await send(page);await expect.poll(()=>calls.filter(c=>c==='POST /api/agent/conversations').length).toBe(1);
 expect(JSON.parse((await page.evaluate(()=>sessionStorage.getItem('checkinn.agent.conversation')))!).conversationId).toBe('c'.repeat(22));
});
test('21 phase 9: "Cuộc trò chuyện mới" closes with DELETE; busy and failures keep the conversation; pending cancel card asks first',async({page})=>{
 const deletes:string[]=[];let deleteReply:Reply={status:204};let creates=0;
 const pendingWrite={confirmationType:'CANCEL_BOOKING',confirmationId:'cf_'+'d'.repeat(22),confirmable:true,outcome:'CANCELLABLE_NO_CHARGE',hotelName:'Khách sạn kiểm thử'};
 await setup(page,(path,_body,method)=>{
  if(method==='DELETE'){deletes.push(path);return deleteReply;}
  if(path==='/api/agent/conversations'){creates++;return {body:{...initial,conversationId:(creates===1?'a':'c').repeat(22)}};}
  return {body:{...initial,conversationId:(creates===1?'a':'c').repeat(22),revision:1,message:'Thẻ hủy đơn',requiredActions:['CONFIRM_CANCEL_BOOKING'],pendingWrite}};});
 await open(page);await send(page,'Hủy đơn');await expect(page.getByText('Thẻ hủy đơn',{exact:true})).toBeVisible();
 const button=page.getByRole('button',{name:'Cuộc trò chuyện mới',exact:true});
 // The pending cancellation card asks first; declining keeps everything.
 page.once('dialog',d=>{expect(d.message()).toBe('Thẻ hủy đơn đang chờ sẽ bị bỏ. Tiếp tục?');void d.dismiss();});
 await button.click();await page.waitForTimeout(300);expect(deletes).toHaveLength(0);
 deleteReply={status:409,body:{code:'SESSION_BUSY'}};page.once('dialog',d=>void d.accept());await button.click();
 await expect(page.getByRole('dialog').getByRole('alert')).toHaveText('Trợ lý đang xử lý yêu cầu trước, hãy thử lại sau giây lát.');
 await expect(page.getByText('Thẻ hủy đơn',{exact:true})).toBeVisible();
 deleteReply={status:503,body:{code:'DEPENDENCY_UNAVAILABLE'}};page.once('dialog',d=>void d.accept());await button.click();
 await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Chưa đóng được cuộc trò chuyện');
 expect(JSON.parse((await page.evaluate(()=>sessionStorage.getItem('checkinn.agent.conversation')))!).conversationId).toBe(id);
 deleteReply={status:204};page.once('dialog',d=>void d.accept());await button.click();
 await expect(page.getByText('Thẻ hủy đơn',{exact:true})).toHaveCount(0);await expect(page.getByText('Hủy đơn',{exact:true})).toHaveCount(0);
 await expect(button).toHaveCount(0);
 expect(await page.evaluate(()=>sessionStorage.getItem('checkinn.agent.conversation'))).toBeNull();
 expect(deletes).toEqual([`/api/agent/conversations/${id}`,`/api/agent/conversations/${id}`,`/api/agent/conversations/${id}`]);
 expect(creates).toBe(1);
 await send(page,'Tìm khách sạn ở Huế');await expect.poll(()=>creates).toBe(2); // the next message opens a new conversation
});
test('22 phase 9: CONVERSATION_LIMIT shows its own guidance on the first send and keeps the typed message',async({page})=>{
 const calls:string[]=[];
 await setup(page,(path,_body,method)=>{calls.push(`${method} ${path}`);return path==='/api/agent/conversations'?{status:429,body:{code:'CONVERSATION_LIMIT',message:'Too many active conversations'}}:{body:initial};});
 await page.getByRole('button',{name:'Mở trợ lý CheckInn'}).click();
 await page.waitForTimeout(300);expect(calls).toEqual([]);await expect(page.getByRole('dialog').getByRole('alert')).toHaveCount(0);
 await send(page,'Tìm khách sạn ở Huế cho 2 người');
 await expect(page.getByRole('dialog').getByRole('alert')).toHaveText('Bạn đang có quá nhiều cuộc trò chuyện mở. Hãy dùng "Cuộc trò chuyện mới" ở cuộc trò chuyện đang mở, hoặc chờ khoảng 30 phút để các cuộc cũ tự đóng.');
 await expect(page.getByText('Too many active conversations')).toHaveCount(0);
 await expect(page.getByLabel('Tin nhắn cho trợ lý')).toHaveValue('Tìm khách sạn ở Huế cho 2 người');
 await page.waitForTimeout(300);expect(calls).toEqual(['POST /api/agent/conversations']); // nothing sent, nothing retried
 await page.getByRole('button',{name:'Đóng thông báo',exact:true}).click();
 await expect(page.getByRole('dialog').getByRole('alert')).toHaveCount(0);expect(calls).toHaveLength(1);
 await expect(page.getByRole('button',{name:'Gửi tin nhắn',exact:true})).toBeEnabled();
});
test('23 phase 9B (intercept): opening the widget calls no API; the first message creates, then sends once',async({page})=>{
 const calls:string[]=[];
 await setup(page,(path,_body,method)=>{calls.push(`${method} ${path}`);return {body:path.endsWith('/messages')?{...initial,revision:1,message:'Bạn muốn đi ngày nào?'}:initial};});
 await open(page);await page.waitForTimeout(500);
 expect(calls).toEqual([]);
 await expect(page.getByRole('button',{name:'Tìm khách sạn ở Đà Nẵng',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Gửi tin nhắn',exact:true})).toBeDisabled(); // only because the draft is empty
 await page.getByLabel('Tin nhắn cho trợ lý').fill('Tìm khách sạn ở Huế');
 await page.getByRole('button',{name:'Gửi tin nhắn',exact:true}).dblclick();
 await expect(page.getByText('Bạn muốn đi ngày nào?',{exact:true})).toBeVisible();await page.waitForTimeout(300);
 expect(calls).toEqual(['POST /api/agent/conversations',`POST /api/agent/conversations/${id}/messages`]);
});
test('24 phase 9B (intercept): F5 shows the stored text history again, then the live state; nothing is resent',async({page})=>{
 const calls:string[]=[];
 const history=[{role:'USER',text:'Yêu cầu READ: SEARCH'},{role:'ASSISTANT',text:'Mình tìm thấy 1 khách sạn ở Đà Nẵng.'},
  {role:'USER',text:'Yêu cầu READ: REVIEWS'},{role:'ASSISTANT',text:'Gọi [SĐT] để biết thêm <b>chi tiết</b>.'}];
 await setup(page,(path,_body,method)=>{calls.push(`${method} ${path}`);
  if(method==='GET')return {body:{...initial,revision:2,status:'SNAPSHOT',criteria:{cityName:'Đà Nẵng'},history}};
  return {body:path.endsWith('/messages')?{...initial,revision:1,message:'Mình tìm thấy 1 khách sạn ở Đà Nẵng.',results:[hotel]}:initial};});
 await open(page);await send(page);await expect(page.getByText('Khách sạn kiểm thử',{exact:true})).toBeVisible();
 await page.reload();await open(page);
 const log=page.getByRole('log');
 await expect(log.getByText('Yêu cầu: Tìm khách sạn',{exact:true})).toBeVisible();
 await expect(log.getByText('Yêu cầu: Xem đánh giá',{exact:true})).toBeVisible();
 await expect(log.getByText('Gọi [SĐT] để biết thêm <b>chi tiết</b>.',{exact:true})).toBeVisible(); // plain text, never HTML
 await expect(log.locator('b')).toHaveCount(0);
 await expect(log.getByText('Khách sạn kiểm thử',{exact:true})).toHaveCount(0); // result cards are not replayed from history
 await expect(log.getByRole('note')).toHaveText('Đã mở lại cuộc trò chuyện đang dở. Thẻ kết quả cũ không hiển thị lại.');
 const texts=await log.locator('p.whitespace-pre-wrap').allTextContents();
 expect(texts.slice(0,4)).toEqual(['Yêu cầu: Tìm khách sạn','Mình tìm thấy 1 khách sạn ở Đà Nẵng.','Yêu cầu: Xem đánh giá','Gọi [SĐT] để biết thêm <b>chi tiết</b>.']);
 expect(calls.filter(c=>c.startsWith('POST'))).toHaveLength(2);expect(calls.filter(c=>c.startsWith('GET'))).toHaveLength(1);
 const stored=await page.evaluate(()=>JSON.stringify({session:{...sessionStorage},local:{...localStorage},cookie:document.cookie}));
 for(const forbidden of ['Yêu cầu','Đà Nẵng','SĐT','chi tiết','Mình tìm thấy'])expect(stored).not.toContain(forbidden);
});
test('guidance replaces the refusal line and links to its article; sources are plain text',async({page})=>{
 const reads=['CANCELLATION_POLICY','MY_BOOKINGS'],refusal='Trợ lý không đặt, hủy hay thanh toán theo tin nhắn.';let n=0;
 const replies=[
  {status:'UNSUPPORTED',message:'Hủy đặt phòng ở đâu?\nMở trang đơn.',suggestedReads:reads,sources:[{title:'Hủy đặt phòng ở đâu?',type:'HELP',articleId:'cach-huy-phong'}]},
  {status:'UNSUPPORTED',message:'Mình chưa có hướng dẫn cho câu này.',suggestedReads:reads},
  {status:'GROUNDED',message:'Khách sạn nhận thú cưng.',sources:[{title:'Chính sách',type:'POLICY',excerpt:'<b>Nhận</b> thú cưng.'}]},
  {status:'GROUNDED',message:'Vẫn trả lời.',sources:[{title:'',type:'POLICY'}]}];
 await setup(page,path=>({body:path.endsWith('/messages')?{...initial,revision:++n,...replies[n-1]}:initial}));await open(page);
 await send(page,'hủy phòng thế nào');
 await expect(page.getByText('Mở trang đơn.',{exact:false})).toBeVisible();
 await expect(page.getByText(refusal,{exact:false})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Xem chính sách hủy chung',exact:true})).toBeEnabled();
 await expect(page.getByRole('link',{name:'Mở bài trợ giúp'})).toHaveAttribute('href','/help-center#cach-huy-phong');
 await send(page,'thanh toán hộ tôi');await expect(page.getByText(refusal,{exact:false})).toBeVisible();
 await send(page,'có nhận thú cưng không');await page.getByText('Nguồn: Chính sách',{exact:true}).click();
 await expect(page.getByText('<b>Nhận</b> thú cưng.',{exact:true})).toBeVisible();
 await send(page,'câu nữa');await expect(page.getByText('Vẫn trả lời.',{exact:true})).toBeVisible();await expect(page.getByRole('list',{name:'Nguồn'})).toHaveCount(2);
});
// Booking from a card (intercepted backend, not full-stack).
const createCard=(confirmationId:string)=>({confirmationType:'CREATE_BOOKING',confirmationId,confirmable:true,hotelName:'Khách sạn tổng hợp',roomName:'Phòng tổng hợp',checkIn:'2026-12-25',checkOut:'2026-12-27',outcome:'READY',currency:'VND',expiresAt:'2026-12-20T05:10:00Z',
 booking:{adults:2,children:0,rooms:1,nights:2,unitPrice:800000,totalAmount:1600000,cancellationPolicyVersion:'STANDARD_24H_V1',checkInTime:'14:00',timeZone:'Asia/Ho_Chi_Minh',freeCancellationHours:24,existingBooking:'OVERLAP'}});
const offerCard=(chat:boolean)=>({type:'AVAILABILITY',source:'AVAILABILITY_CHECK',available:true,availableRooms:3,availabilityScope:'CHECKED_AT_READ_TIME_NOT_HELD',checkIn:'2026-12-25',checkOut:'2026-12-27',
 bookingLink:{path:'/booking',params:{hotelId:'11111111-1111-4111-8111-111111111111',hotelName:'Khách sạn tổng hợp',roomId:'22222222-2222-4222-8222-222222222222',roomName:'Phòng tổng hợp',roomPrice:'800000.00',checkIn:'2026-12-25',checkOut:'2026-12-27',adults:'2',children:'0',rooms:'1',quantity:'1'}},...(chat?{previewReference:'ref_'+'p'.repeat(32)}:{})});
const need=(revision:number,confirmationId:string,more={})=>({...initial,revision,status:'NEED_CONFIRMATION',outcome:'CLARIFICATION',message:'Thẻ đặt phòng',pendingWrite:createCard(confirmationId),requiredActions:['CONFIRM_CREATE_BOOKING'],...more});
const cfOne='cf_'+'1'.repeat(22),cfTwo='cf_'+'2'.repeat(22),newBooking='0d0d0d0d-0000-4000-8000-000000000001';
async function profile(page:Page,reply:{status?:number;json:object}){await page.route('**/api/user/profile',route=>route.request().method()==='OPTIONS'?route.fulfill({status:204,headers:cors}):route.fulfill({headers:cors,...reply}));}
test('booking card: prefilled contact, refused while invalid, one POST, kept after UNKNOWN, then the payment page',async({page})=>{
 const sent:Record<string,unknown>[]=[];
 await setup(page,(path,body)=>{
  if(path.endsWith('/messages'))return {body:{...initial,revision:1,status:'GROUNDED',outcome:'ANSWER',message:'Còn phòng',results:[offerCard(true)]}};
  if(path.endsWith('/reads'))return {body:need(2,cfOne)};
  if(path.endsWith('/confirmations')){sent.push(body!);return sent.length===1
   ?{delay:400,body:need(3,cfTwo,{outcome:'COMPLETE',message:'Mình chưa biết đơn đã được tạo hay chưa.',suggestedReads:['MY_BOOKINGS'],writeResult:{confirmationType:'CREATE_BOOKING',confirmationId:cfOne,outcome:'UNKNOWN',refundRequested:false,replayed:false}})}
   :{body:{...initial,revision:4,status:'WRITE_RESULT',outcome:'COMPLETE',message:'Đã tạo đơn',writeResult:{confirmationType:'CREATE_BOOKING',confirmationId:cfTwo,outcome:'CREATED',refundRequested:false,replayed:false,holdExpiresAt:'2026-12-20T05:15:00Z',paymentLink:{path:'/booking/payment',params:{bookingId:newBooking}}}}};}
  return {body:initial};
 });
 await profile(page,{json:{fullName:'Đặng Thị Ánh',email:'sentinel@example.test',phone:'0912345678'}});
 await page.setViewportSize({width:375,height:740});
 await open(page);await send(page,'Còn phòng không?');
 await expect(page.getByRole('link',{name:'Đặt phòng này',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Đặt trong chat',exact:true}).click();
 const form=page.getByRole('form',{name:'Thông tin liên hệ đặt phòng'}),confirm=form.getByRole('button',{name:'Xác nhận đặt phòng',exact:true});
 const name=form.getByLabel('Họ tên (không dấu)'),phone=form.getByLabel('Điện thoại di động'),email=form.getByLabel('Email'),consent=form.getByRole('checkbox');
 await expect(name).toHaveValue('Dang Thi Anh');await expect(phone).toHaveValue('0912345678');await expect(email).toHaveValue('sentinel@example.test');await expect(consent).not.toBeChecked();
 const cardBox=page.getByTestId('agent-create-card').last();
 await expect(cardBox).toContainText('Tổng tiền: 1.600.000');await expect(cardBox).toContainText('Bạn đã có một đơn ở khách sạn này trong những ngày đó.');
 await expect(form).toContainText('Bấm xác nhận sẽ tạo đơn và giữ phòng. Bạn chọn cách thanh toán ở bước sau.');
 // No consent, then a wrong phone: nothing is sent, the field is focused and its error is announced.
 await confirm.click();await expect(consent).toBeFocused();await expect(form.getByRole('alert')).toHaveText('Vui lòng đọc và đồng ý chính sách hủy/hoàn tiền trước khi đặt phòng.');
 await consent.focus();await page.keyboard.press('Space');await expect(consent).toBeChecked();
 await phone.fill('123');await confirm.click();await expect(phone).toBeFocused();await expect(phone).toHaveAttribute('aria-invalid','true');
 await expect(form.getByRole('alert')).toContainText('Số điện thoại không hợp lệ');expect(sent).toHaveLength(0);
 await phone.fill('0987 654 321');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 await page.screenshot({path:'test-results/agent/create-card-375.png'});
 await confirm.dblclick();
 await expect(page.getByText('Mình chưa biết đơn đã được tạo hay chưa.',{exact:true})).toBeVisible();expect(sent).toHaveLength(1);
 // The card issued again keeps what was typed; the earlier card has no form left.
 await expect(page.getByRole('form',{name:'Thông tin liên hệ đặt phòng'})).toHaveCount(1);await expect(phone).toHaveValue('0987654321');await expect(consent).toBeChecked();
 await expect(page.getByRole('log').getByRole('button',{name:'Đơn của tôi',exact:true})).toBeVisible();
 await confirm.click();
 const pay=page.getByRole('link',{name:'Chọn cách thanh toán',exact:true});
 await expect(pay).toHaveAttribute('href',`/booking/payment?bookingId=${newBooking}`);
 expect(sent).toHaveLength(2);
 expect(sent[0]).toEqual({expectedRevision:2,confirmationType:'CREATE_BOOKING',confirmationId:cfOne,contact:{name:'Dang Thi Anh',email:'sentinel@example.test',phone:'+84987654321'},acceptedCancellationPolicyVersion:'STANDARD_24H_V1'});
 expect(sent[1].contact).toEqual(sent[0].contact);expect(sent[1].confirmationId).toBe(cfTwo);
 const stored=await page.evaluate(()=>JSON.stringify([{...localStorage},{...sessionStorage},location.href]));
 for(const secret of ['Dang Thi','sentinel@example.test','987654321'])expect(stored).not.toContain(secret);
 await expect(page.getByRole('log')).not.toContainText('987654321');
});
test('booking card: a lost answer reloads once and keeps the form; closing asks about this card and forgets the contact',async({page})=>{
 let posts=0,gets=0;
 await setup(page,(path,_body,method)=>{
  if(method==='DELETE')return {status:204};
  if(method==='GET'){gets++;return {body:{...need(3,cfTwo),status:'SNAPSHOT',message:null}};}
  if(path.endsWith('/confirmations')){posts++;return {status:504,body:{code:'DEPENDENCY_TIMEOUT'}};}
  return {body:path.endsWith('/messages')?need(1,cfOne):initial};
 });
 await profile(page,{status:503,json:{}});
 await open(page);await send(page,'x');
 const form=page.getByRole('form',{name:'Thông tin liên hệ đặt phòng'}),name=form.getByLabel('Họ tên (không dấu)');
 await expect(name).toHaveValue('');
 await name.fill('Tran Van Be');await form.getByLabel('Điện thoại di động').fill('912345678');await form.getByLabel('Email').fill('be@example.test');await form.getByRole('checkbox').check();
 // Minimizing keeps the form.
 await name.press('Escape');await expect(page.getByRole('dialog')).toHaveCount(0);await open(page);await expect(name).toHaveValue('Tran Van Be');
 await name.press('Enter');
 await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Mình chưa biết đơn đã được tạo hay chưa');
 await page.waitForTimeout(500);expect(posts).toBe(1);expect(gets).toBe(1);
 await expect(form).toHaveCount(1);await expect(name).toHaveValue('Tran Van Be');
 const fresh=page.getByRole('button',{name:'Cuộc trò chuyện mới',exact:true});
 page.once('dialog',d=>{expect(d.message()).toBe('Thẻ đặt phòng đang chờ sẽ bị bỏ. Tiếp tục?');void d.accept();});await fresh.click();
 await expect(form).toHaveCount(0);await send(page,'y');await expect(name).toHaveValue('');
});
test('booking card: without a preview reference there is no button, and the booking page link stays',async({page})=>{
 await setup(page,path=>({body:path.endsWith('/messages')?{...initial,revision:1,status:'GROUNDED',outcome:'ANSWER',message:'Còn phòng',results:[offerCard(false)]}:initial}));
 await open(page);await send(page);await expect(page.getByRole('link',{name:'Đặt phòng này',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Đặt trong chat'})).toHaveCount(0);
});

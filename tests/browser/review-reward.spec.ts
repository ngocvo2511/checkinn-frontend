import {test,expect,type Page} from '@playwright/test';
const guest='11111111-1111-4111-8111-111111111111',hotel='22222222-2222-4222-8222-222222222222',bookingId='33333333-3333-4333-8333-333333333333';
const origin='http://127.0.0.1:3314';
const cors={'access-control-allow-origin':origin,'access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,OPTIONS'};
const booking={id:bookingId,userId:guest,hotelId:hotel,hotelName:'Synthetic reward hotel',status:'CHECKED_OUT',
 checkInDate:'2026-11-01',checkOutDate:'2026-11-02',totalAmount:1000000,paidAmount:1000000,createdAt:'2026-11-01T00:00:00Z',items:[]};
const viewports=[{name:'mobile',width:390,height:844},{name:'desktop',width:1280,height:800}];
type Reward='on'|'off'|'failure';

async function prepare(page:Page,opts:{reward?:Reward;available?:number}) {
 const submitted:unknown[]=[];
 await page.addInitScript(({guest})=>{
  const token='synthetic.'+btoa(JSON.stringify({sub:guest,role:'CUSTOMER'}))+'.signature';
  localStorage.setItem('token',token);localStorage.setItem('user',JSON.stringify({userId:guest,fullName:'Synthetic guest',role:'CUSTOMER'}));
 },{guest});
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.port==='8080') {
   const method=route.request().method();
   if(method==='OPTIONS')return route.fulfill({status:204,headers:cors});
   if(url.pathname==='/api/regulations/typed/review-reward') {
    if(opts.reward==='failure')return route.fulfill({status:503,headers:cors,json:{message:'synthetic'}});
    return route.fulfill({headers:cors,json:{points:opts.reward==='on'?20:0}});
   }
   if(url.pathname==='/api/v1/reviews'&&method==='POST'){submitted.push(route.request().postDataJSON());return route.fulfill({status:201,headers:cors,json:{id:'review-1'}});}
   if(url.pathname===`/api/bookings/${bookingId}`)return route.fulfill({headers:cors,json:booking});
   if(url.pathname==='/api/user/profile')return route.fulfill({headers:cors,json:{id:guest,fullName:'Synthetic guest',email:'guest@example.test'}});
   if(url.pathname===`/api/loyalty-points/${guest}`)
    return route.fulfill({headers:cors,json:{totalPoints:50,usedPoints:70,availablePoints:opts.available??0}});
   if(url.pathname===`/api/v1/hotels/${hotel}`||url.pathname===`/api/hotel/hotels/${hotel}`)return route.fulfill({headers:cors,json:{id:hotel,name:'Synthetic reward hotel',mediaAssets:[]}});
   return route.fulfill({status:404,headers:cors,json:{}});
  }
  if(url.origin!==origin)return route.abort();
  if(url.pathname==='/api/auth/session')return route.fulfill({json:null});
  return route.continue();
 });
 return submitted;
}
const reviewUrl=`/reviews/new?bookingId=${bookingId}&hotelId=${hotel}`;

for(const viewport of viewports) {
 test.describe(viewport.name,()=>{
  test.use({viewport:{width:viewport.width,height:viewport.height}});
  test('reward on shows the hint and the review payload is unchanged',async({page},info)=>{
   const submitted=await prepare(page,{reward:'on'});await page.goto(reviewUrl);
   await expect(page.getByTestId('review-reward-hint')).toHaveText('Đánh giá này nhận được 20 điểm');
   await page.screenshot({path:info.outputPath(`reward-on-${viewport.name}.png`),fullPage:true});
   await page.locator('#title').fill('Synthetic title');await page.locator('#content').fill('Synthetic review content');
   await page.getByRole('button',{name:'Gửi đánh giá'}).click();
   await expect(page.getByText('Đánh giá thành công!')).toBeVisible();
   expect(Object.keys(submitted[0] as object).sort()).toEqual(['amenitiesRating','bookingId','cleanlinessRating','comfortRating','content','hotelId','locationRating','rating','staffRating','title','valueForMoneyRating']);
  });
  test('reward off shows no hint',async({page})=>{
   await prepare(page,{reward:'off'});await page.goto(reviewUrl);
   await expect(page.getByRole('button',{name:'Gửi đánh giá'})).toBeVisible();
   await expect(page.getByTestId('review-reward-hint')).toHaveCount(0);
   await expect(page.getByText(/nhận được .* điểm/)).toHaveCount(0);
  });
  test('endpoint failure shows no hint and submit still works',async({page})=>{
   const submitted=await prepare(page,{reward:'failure'});await page.goto(reviewUrl);
   await expect(page.getByRole('button',{name:'Gửi đánh giá'})).toBeVisible();
   await expect(page.getByTestId('review-reward-hint')).toHaveCount(0);
   await page.locator('#title').fill('Synthetic title');await page.locator('#content').fill('Synthetic review content');
   await page.getByRole('button',{name:'Gửi đánh giá'}).click();
   await expect(page.getByText('Đánh giá thành công!')).toBeVisible();
   expect(submitted).toHaveLength(1);
  });
  test('guest in debt sees the debt and explanation',async({page},info)=>{
   await prepare(page,{available:-20});await page.goto('/personal-data');
   await expect(page.getByText('Điểm đang nợ',{exact:true})).toBeVisible();
   await expect(page.getByTestId('available-points')).toHaveText('20');
   await expect(page.getByTestId('points-debt-explanation')).toContainText('trừ vào khoản nợ trước');
   await page.screenshot({path:info.outputPath(`debt-${viewport.name}.png`),fullPage:true});
  });
  test('non-negative balance renders as before',async({page})=>{
   await prepare(page,{available:30});await page.goto('/personal-data');
   await expect(page.getByText('Điểm tích luỹ',{exact:true})).toBeVisible();
   await expect(page.getByTestId('available-points')).toHaveText('30');
   await expect(page.getByTestId('points-debt-explanation')).toHaveCount(0);
  });
 });
}

import {test,expect,type Page} from '@playwright/test';
const origin='http://127.0.0.1:3311';
const cors={'access-control-allow-origin':origin,'access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,OPTIONS'};
const listing=(n:number)=>({listingId:`l${n}`,title:`Synthetic listing ${n}`,revenue:900000*n,commission:90000*n,netRevenue:810000*n,soldUnits:3*n,guestCancellations:n,providerCancellations:0});
const report=(vertical:string)=>({vertical,operatorId:'op',from:'2026-11-01',to:'2026-11-30',groupBy:'DAY',totalRevenue:1800000,totalCommission:180000,totalNetRevenue:1620000,commissionRate:0.1,soldUnits:9,guestCancellations:3,providerCancellations:1,
 series:[{periodStart:'2026-11-01',amount:900000},{periodStart:'2026-11-02',amount:0},{periodStart:'2026-11-03',amount:900000}],listings:[listing(1),listing(2)]});

async function mock(page:Page,role:string,opts:{status?:number;unavailable?:string}={}){
 const seen:URL[]=[];
 await page.clock.setFixedTime(new Date('2026-11-07T05:00:00Z'));
 await page.addInitScript(role=>{localStorage.setItem('token','synthetic-token');localStorage.setItem('user',JSON.stringify({userId:'op',fullName:'Synthetic operator',role}));},role);
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.port==='8080'){
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
   if(url.pathname.startsWith('/api/reports/')){
    seen.push(url);
    if(url.pathname==='/api/reports/admin/verticals')return route.fulfill({headers:cors,json:{from:'2026-11-01',to:'2026-11-30',commissionRate:0.1,verticals:['HOTEL','BUS','TOUR'].map(v=>v===opts.unavailable?{vertical:v,unavailable:true,revenue:null,commission:null,netRevenue:null}:{vertical:v,unavailable:false,revenue:5000000,commission:500000,netRevenue:4500000})}});
    if(url.pathname.startsWith('/api/reports/admin/'))return route.fulfill({headers:cors,json:url.pathname.endsWith('/summary')?{totalRevenue:1,totalCommission:0,totalBookings:1,systemCancellationRate:0,topHotels:[],regionalBreakdown:[]}:{totalRevenue:1,data:[]}});
    if(opts.status)return route.fulfill({status:opts.status,headers:cors,json:{message:'synthetic-private-backend-marker'}});
    return route.fulfill({headers:cors,json:report(role==='TOUR_OPERATOR'?'TOUR':'BUS')});
   }
   return route.fulfill({headers:cors,json:[]});
  }
  if(url.origin!==origin)return route.abort();
  if(url.pathname==='/api/auth/session')return route.fulfill({json:null});return route.continue();
 });
 return seen;
}

for(const [name,size] of [['mobile',{width:390,height:800}],['desktop',{width:1280,height:900}]] as const)test.describe(name,()=>{
 test.use({viewport:size});
 for(const [role,heading] of [['TRANSPORT_OPERATOR','Doanh thu xe khách'],['TOUR_OPERATOR','Doanh thu tour']])test(`${role} sees totals, chart and listings`,async({page})=>{
  const seen=await mock(page,role);await page.goto('/operator/revenue');
  await expect(page.getByRole('heading',{name:heading})).toBeVisible();
  await expect(page.getByTestId('revenue-bar')).toHaveCount(3);
  const call=seen.find(u=>u.pathname==='/api/reports/operator/revenue')!;
  expect(call.searchParams.get('from')).toBe('2026-11-01');expect(call.searchParams.get('to')).toBe('2026-11-30');expect(call.searchParams.get('groupBy')).toBe('DAY');
  await expect(page.getByText('1.800.000 ₫',{exact:true}).first()).toBeVisible();
  await expect(page.getByTestId('revenue-bar')).toHaveCount(3);
  await expect(page.getByText('Synthetic listing 2')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.getByLabel('Nhóm').selectOption('MONTH');await page.getByRole('button',{name:'Áp dụng',exact:true}).click();
  await expect.poll(()=>seen.filter(u=>u.pathname==='/api/reports/operator/revenue').at(-1)?.searchParams.get('groupBy')).toBe('MONTH');
 });
});

for(const [status,text] of [[400,'Khoảng ngày hoặc cách nhóm báo cáo không hợp lệ.'],[503,'Báo cáo tạm thời không khả dụng. Vui lòng thử lại sau.']] as const)test(`operator ${status} shows a safe message and keeps the form`,async({page})=>{
 await mock(page,'TRANSPORT_OPERATOR',{status});await page.goto('/operator/revenue');
 await expect(page.getByRole('alert').filter({hasText:text})).toBeVisible();
 await expect(page.getByText('synthetic-private-backend-marker')).toHaveCount(0);
 await expect(page.getByLabel('Từ ngày')).toBeVisible();await expect(page.getByRole('button',{name:'Áp dụng',exact:true})).toBeEnabled();
});

test('admin sees hotel, bus and tour lines',async({page})=>{
 await mock(page,'ADMIN');await page.goto('/admin/reports');
 const section=page.getByRole('region',{name:'Doanh thu theo lĩnh vực'});
 for(const v of ['HOTEL','BUS','TOUR'])await expect(section.locator(`[data-vertical=${v}]`).getByText('5.000.000 ₫')).toBeVisible();
 await expect(section.getByText('Tạm thời không khả dụng')).toHaveCount(0);
});
test('admin shows one unavailable vertical without hiding the others',async({page})=>{
 await mock(page,'ADMIN',{unavailable:'BUS'});await page.goto('/admin/reports');
 const section=page.getByRole('region',{name:'Doanh thu theo lĩnh vực'});
 await expect(section.locator('[data-vertical=BUS]').getByText('Tạm thời không khả dụng')).toBeVisible();
 await expect(section.locator('[data-vertical=BUS]').getByText('0 ₫')).toHaveCount(0);
 await expect(section.locator('[data-vertical=TOUR]').getByText('5.000.000 ₫')).toBeVisible();
 await expect(section.locator('[data-vertical=HOTEL]').getByText('5.000.000 ₫')).toBeVisible();
});

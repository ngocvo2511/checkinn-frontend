import {expect,test,type Page} from '@playwright/test';

const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*'};
const articles=[
 {id:'cach-huy-phong',group:'Hủy và hoàn tiền',title:'Hủy đặt phòng ở đâu?',body:'Mở trang đơn.\nBấm <b>Hủy</b>.'},
 {id:'tich-diem',group:'Điểm thưởng',title:'Tích điểm thế nào?',body:'Điểm được cộng sau khi trả phòng.'}];

async function setup(page:Page,failures=0){
 let calls=0;
 await page.route('http://localhost:8080/**',route=>{
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
  if(new URL(route.request().url()).pathname!=='/api/hotel/help-articles')return route.fulfill({headers:cors,json:[]});
  return ++calls<=failures?route.fulfill({status:503,headers:cors,json:{}}):route.fulfill({headers:cors,json:{version:1,articles}});
 });
}

test('articles by group, a filter without accents and plain text',async({page})=>{
 await setup(page);await page.goto('/help-center');
 await expect(page.getByRole('heading',{level:2})).toHaveText(['Hủy và hoàn tiền','Điểm thưởng']);
 await page.getByText('Hủy đặt phòng ở đâu?').click();
 await expect(page.getByText('Bấm <b>Hủy</b>.',{exact:false})).toBeVisible();
 await page.getByLabel('Lọc theo tiêu đề').fill('tich diem');
 await expect(page.getByRole('heading',{level:2})).toHaveText(['Điểm thưởng']);
 await page.getByLabel('Lọc theo tiêu đề').fill('visa');
 await expect(page.getByText('Không có bài nào có tiêu đề như vậy.')).toBeVisible();
});

test('a link opens its article',async({page})=>{
 await setup(page);await page.goto('/help-center#tich-diem');
 await expect(page.getByText('Điểm được cộng sau khi trả phòng.')).toBeVisible();
 await expect(page.getByText('Mở trang đơn.',{exact:false})).toBeHidden();
});

test('a failed load says so and can be repeated',async({page})=>{
 await setup(page,1);await page.goto('/help-center');
 await expect(page.getByRole('main').getByRole('alert')).toContainText('Chưa tải được bài trợ giúp');
 await page.getByRole('button',{name:'Tải lại'}).click();
 await expect(page.getByText('Tích điểm thế nào?')).toBeVisible();
});

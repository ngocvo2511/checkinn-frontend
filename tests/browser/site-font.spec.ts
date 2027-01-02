import {expect,test} from '@playwright/test';
const cors={'access-control-allow-origin':'http://127.0.0.1:3300','access-control-allow-credentials':'true','access-control-allow-headers':'*'};
test('the page font comes from this site and covers Vietnamese',async ({page}) => {
  const outside:string[]=[];
  await page.route('**/*',async route => {
    const url=new URL(route.request().url());
    if(url.origin==='http://127.0.0.1:3300')return url.pathname==='/api/auth/session'?route.fulfill({json:null}):route.continue();
    if(/font/i.test(url.href))outside.push(url.href);
    return url.port==='8080'?route.fulfill({headers:cors,json:[]}):route.abort();
  });
  await page.goto('/booking/payment/return');
  // Next adds "... Fallback" faces over a font of the machine (sizes only); they are no files of this site, and loading one fails where that font is missing.
  // Every weight draws both plain and Vietnamese letters: a family whose files do not hold a letter would load nothing for it.
  const loaded=await page.evaluate(async () => {
    const families=getComputedStyle(document.body).fontFamily.split(',').filter(f=>!/fallback/i.test(f)).join(',');
    for(const weight of [400,500,600])await document.fonts.load(`${weight} 16px ${families}`,'Đặt phòng ngay, ưu đãi lớn');
    return [...document.fonts].filter(f=>f.status==='loaded' && !/fallback/i.test(f.family)).map(f=>`${/vietnamese/i.test(f.family)?'vietnamese':'latin'} ${f.weight}`).sort();
  });
  expect(loaded).toEqual(['latin 400','latin 500','latin 600','vietnamese 400','vietnamese 500','vietnamese 600']);
  expect(outside).toEqual([]);
});

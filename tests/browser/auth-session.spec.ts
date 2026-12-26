import {test,expect} from '@playwright/test';

const gatewayCors={'access-control-allow-origin':'http://127.0.0.1:3300','access-control-allow-credentials':'true','access-control-allow-headers':'Authorization,Content-Type','access-control-allow-methods':'GET,POST,OPTIONS'};
const sessionBody=(token:string,role='CUSTOMER')=>({userId:'55555555-5555-4555-8555-555555555555',token,role,email:'guest@example.invalid',fullName:'Synthetic Guest',expiresIn:900});
async function mockGateway(page:import('@playwright/test').Page,calls:{path:string,auth?:string}[],handlers:Record<string,(body:Record<string,string>)=>{status?:number,json:unknown,headers?:Record<string,string>}>) {
  await page.route('**/*',async route => {
    const url=new URL(route.request().url());
    if(url.port==='8080') {
      const request=route.request();
      if(request.method()==='OPTIONS')return route.fulfill({status:204,headers:gatewayCors});
      calls.push({path:url.pathname,auth:request.headers()['authorization']});
      const handler=handlers[url.pathname];
      if(handler) {const result=handler(request.postData()?JSON.parse(request.postData()!):{});return route.fulfill({status:result.status??200,headers:{...gatewayCors,...result.headers},json:result.json});}
      return route.fulfill({headers:gatewayCors,json:[]});
    }
    if(url.origin!=='http://127.0.0.1:3300')return route.abort();
    if(url.pathname==='/api/auth/session')return route.fulfill({json:null});
    return route.continue();
  });
}
test('login from the home dialog rejects a wrong password and stores the token with its lifetime on success',async ({page}) => {
  const calls:{path:string,auth?:string}[]=[];
  await mockGateway(page,calls,{'/api/auth/login':body=>body.password==='right-password'?{json:sessionBody('synthetic-login-token')}:{status:401,json:{message:'Sai mật khẩu'}},'/api/auth/refresh':()=>({status:401,json:{}})});
  await page.goto('/?login=1');
  await page.getByPlaceholder('Enter your email address').fill('guest@example.invalid');
  await page.getByPlaceholder('Nhập mật khẩu').fill('wrong-password');
  await page.getByRole('button',{name:'Tiếp tục',exact:true}).click();
  await expect(page.getByText('Sai mật khẩu')).toBeVisible();
  expect(await page.evaluate(()=>localStorage.getItem('token'))).toBeNull();
  await page.getByPlaceholder('Nhập mật khẩu').fill('right-password');
  await page.getByRole('button',{name:'Tiếp tục',exact:true}).click();
  // The page reloads itself after login, so any single evaluate can lose its context; read everything inside the poll.
  await expect.poll(()=>page.evaluate(()=>({
    token:localStorage.getItem('token'),
    userId:JSON.parse(localStorage.getItem('user')||'{}').userId,
    keepsLifetime:Number(localStorage.getItem('token-expires-at'))>Date.now()+800_000,
  })).catch(()=>null)).toEqual({token:'synthetic-login-token',userId:'55555555-5555-4555-8555-555555555555',keepsLifetime:true});
});
test('owner registration completes OTP verification and then signs in',async ({page}) => {
  const calls:{path:string,auth?:string}[]=[];
  await mockGateway(page,calls,{'/api/auth/register-owner':()=>({json:{email:'guest@example.invalid',verificationRequired:true}}),'/api/auth/otp/verify':()=>({json:{verified:true,message:'ok',...sessionBody('synthetic-registered-token','OWNER')}}),'/api/auth/refresh':()=>({status:401,json:{}})});
  await page.goto('/?login=1');
  await page.getByRole('button',{name:'Bạn là chưa có tài khoản? Đăng ký ngay'}).click();
  await page.getByPlaceholder('Nhập họ và tên của bạn').fill('Synthetic Guest');
  await page.getByPlaceholder('Chọn tên đăng nhập').fill('syntheticguest');
  await page.getByPlaceholder('Nhập địa chỉ email của bạn').fill('guest@example.invalid');
  await page.getByPlaceholder('Nhập mật khẩu của bạn').fill('Synthetic-Passw0rd!');
  await page.getByPlaceholder('Nhập lại mật khẩu của bạn').fill('Synthetic-Passw0rd!');
  await page.getByRole('button',{name:'Tiếp tục',exact:true}).click();
  await expect(page.getByText('Mã OTP hết hạn trong')).toBeVisible();
  expect(await page.evaluate(()=>localStorage.getItem('token'))).toBeNull();
  const digits=page.locator('input[maxlength="1"]');
  for(let i=0;i<6;i++) await digits.nth(i).fill(String(i+1));
  await page.getByRole('button',{name:/Xác thực/}).click();
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem('token')).catch(()=>null)).toBe('synthetic-registered-token');
  expect(calls.some(call=>call.path==='/api/auth/otp/verify')).toBe(true);
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('user')||'{}').userId)).toBe('55555555-5555-4555-8555-555555555555');
});
test('logout calls the revocation endpoint and clears the stored session and expiry',async ({page}) => {
  const calls:{path:string,auth?:string}[]=[];
  await mockGateway(page,calls,{'/api/auth/logout':()=>({json:{success:true}})});
  await page.addInitScript(() => {
    if(localStorage.getItem('seeded')) return;
    localStorage.setItem('seeded','1');
    localStorage.setItem('token','synthetic-active-token');
    localStorage.setItem('token-expires-at',String(Date.now()+900_000));
    localStorage.setItem('user',JSON.stringify({userId:'55555555-5555-4555-8555-555555555555',token:'synthetic-active-token',role:'CUSTOMER',email:'guest@example.invalid',fullName:'Synthetic Guest',provider:'credentials',authSource:'custom'}));
  });
  await page.goto('/');
  await page.getByRole('button',{name:/Synthetic Guest/}).click();
  await page.getByRole('button',{name:'Đăng xuất',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem('token')).catch(()=>'pending')).toBeNull();
  expect(await page.evaluate(()=>[localStorage.getItem('user'),localStorage.getItem('token-expires-at')])).toEqual([null,null]);
  expect(calls.find(call=>call.path==='/api/auth/logout')?.auth).toBe('Bearer synthetic-active-token');
});

test('a browser holding only legacy keys ends signed out',async ({page}) => {
  const calls:{path:string,auth?:string}[]=[];
  await mockGateway(page,calls,{'/api/auth/refresh':()=>({status:401,json:{}})});
  await page.addInitScript(() => {
    localStorage.setItem('authToken','legacy-auth-token');
    localStorage.setItem('accessToken','legacy-access-token');
    localStorage.setItem('userId','legacy-user');
    localStorage.setItem('user',JSON.stringify({userId:'55555555-5555-4555-8555-555555555555',role:'CUSTOMER',email:'guest@example.invalid',fullName:'Legacy',provider:'google'}));
  });
  await page.goto('/');
  await expect.poll(()=>page.evaluate(()=>['authToken','accessToken','userId','user','token'].map(k=>localStorage.getItem(k)))).toEqual([null,null,null,null,null]);
  await expect(page.getByRole('button',{name:'Đăng nhập',exact:true}).first()).toBeVisible();
});
test('an expired access token is renewed through the refresh cookie and the call is retried',async ({page}) => {
  const calls:{path:string,auth?:string}[]=[];
  let renewed=false;
  await page.route('**/*',async route => {
    const url=new URL(route.request().url());
    if(url.port==='8080') {
      const request=route.request();
      if(request.method()==='OPTIONS')return route.fulfill({status:204,headers:gatewayCors});
      calls.push({path:url.pathname,auth:request.headers()['authorization']});
      if(url.pathname==='/api/auth/refresh'){renewed=true;return route.fulfill({headers:gatewayCors,json:sessionBody('synthetic-renewed-token')});}
      if(url.pathname==='/api/user/profile')return route.fulfill({status:request.headers()['authorization']==='Bearer synthetic-renewed-token'?200:401,headers:gatewayCors,json:{userId:'55555555-5555-4555-8555-555555555555',email:'guest@example.invalid',fullName:'Synthetic Guest'}});
      return route.fulfill({headers:gatewayCors,json:[]});
    }
    if(url.origin!=='http://127.0.0.1:3300')return route.abort();
    return route.continue();
  });
  await page.addInitScript(() => {
    if(localStorage.getItem('seeded')) return;
    localStorage.setItem('seeded','1');
    localStorage.setItem('token','synthetic-stale-token');
    localStorage.setItem('token-expires-at',String(Date.now()+900_000));
    localStorage.setItem('user',JSON.stringify({userId:'55555555-5555-4555-8555-555555555555',token:'synthetic-stale-token',role:'CUSTOMER',email:'guest@example.invalid',fullName:'Synthetic Guest',provider:'credentials'}));
  });
  await page.goto('/personal-data');
  await expect.poll(()=>renewed).toBe(true);
  expect(calls.filter(c=>c.path==='/api/user/profile').map(c=>c.auth)).toEqual(['Bearer synthetic-stale-token','Bearer synthetic-renewed-token']);
  expect(await page.evaluate(()=>localStorage.getItem('token'))).toBe('synthetic-renewed-token');
});

test('logging out from the account sidebar stops refreshing and stays signed out',async ({page}) => {
  const calls:{path:string,auth?:string}[]=[];
  await mockGateway(page,calls,{'/api/auth/logout':()=>({json:{success:true}}),'/api/auth/refresh':()=>({json:sessionBody('synthetic-resurrected-token')})});
  await page.addInitScript(() => {
    if(localStorage.getItem('seeded')) return;
    localStorage.setItem('seeded','1');
    localStorage.setItem('token','synthetic-active-token');
    localStorage.setItem('token-expires-at',String(Date.now()+900_000));
    localStorage.setItem('user',JSON.stringify({userId:'55555555-5555-4555-8555-555555555555',token:'synthetic-active-token',role:'CUSTOMER',email:'guest@example.invalid',fullName:'Synthetic Guest',provider:'credentials'}));
  });
  await page.goto('/personal-data');
  await page.getByRole('button',{name:/Đăng xuất/}).first().click();
  await expect(page).toHaveURL('http://127.0.0.1:3300/');
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem('token')).catch(()=>'pending')).toBeNull();
  await page.waitForTimeout(500);
  expect(calls.filter(c=>c.path==='/api/auth/refresh')).toHaveLength(0);
  expect(await page.evaluate(()=>localStorage.getItem('token'))).toBeNull();
});

const seedSession=async (page:import('@playwright/test').Page)=>page.addInitScript(() => {
  if(localStorage.getItem('seeded')) return;
  localStorage.setItem('seeded','1');
  localStorage.setItem('token','synthetic-active-token');
  localStorage.setItem('token-expires-at',String(Date.now()+900_000));
  localStorage.setItem('user',JSON.stringify({userId:'55555555-5555-4555-8555-555555555555',token:'synthetic-active-token',role:'CUSTOMER',email:'guest@example.invalid',fullName:'Synthetic Guest',provider:'credentials',authSource:'custom'}));
});
test('registering with an already verified email shows a login prompt instead of a session',async ({page}) => {
  const calls:{path:string,auth?:string}[]=[];
  await mockGateway(page,calls,{'/api/auth/register':()=>({json:{email:'guest@example.invalid',verificationRequired:true}}),'/api/auth/otp/verify':()=>({json:{verified:true,message:'ok',email:'guest@example.invalid'}}),'/api/auth/refresh':()=>({status:401,json:{}})});
  await page.goto('/?login=1');
  await page.getByRole('button',{name:'Bạn là chưa có tài khoản? Đăng ký ngay'}).click();
  await page.getByPlaceholder('Nhập họ và tên của bạn').fill('Synthetic Guest');
  await page.getByPlaceholder('Chọn tên đăng nhập').fill('syntheticguest');
  await page.getByPlaceholder('Nhập địa chỉ email của bạn').fill('guest@example.invalid');
  await page.getByPlaceholder('Nhập mật khẩu của bạn').fill('Synthetic-Passw0rd!');
  await page.getByPlaceholder('Nhập lại mật khẩu của bạn').fill('Synthetic-Passw0rd!');
  await page.getByRole('button',{name:'Tiếp tục',exact:true}).click();
  const digits=page.locator('input[maxlength="1"]');
  for(let i=0;i<6;i++) await digits.nth(i).fill(String(i+1));
  await page.getByRole('button',{name:/Xác thực/}).click();
  await expect(page.getByText('Vui lòng đăng nhập để tiếp tục.')).toBeVisible();
  expect(await page.evaluate(()=>localStorage.getItem('token'))).toBeNull();
  expect(calls.find(call=>call.path==='/api/auth/otp/verify')).toBeTruthy();
});
test('a password change clears the session and leads to the login prompt',async ({page}) => {
  const calls:{path:string,auth?:string}[]=[];
  await mockGateway(page,calls,{'/api/user/change-password':()=>({json:{}}),'/api/user/profile':()=>({json:{userId:'55555555-5555-4555-8555-555555555555',email:'guest@example.invalid',fullName:'Synthetic Guest'}}),'/api/auth/refresh':()=>({status:401,json:{}})});
  await seedSession(page);
  await page.goto('/personal-data');
  await page.getByRole('button',{name:/Bảo mật/}).click();
  const fields=page.locator('input[type="password"]');
  await fields.nth(0).fill('Old-Passw0rd!');
  await fields.nth(1).fill('New-Passw0rd!');
  await fields.nth(2).fill('New-Passw0rd!');
  await page.getByRole('button',{name:/Đổi mật khẩu|Cập nhật mật khẩu/}).last().click();
  await expect(page.getByText('Mật khẩu đã đổi, vui lòng đăng nhập lại')).toBeVisible();
  expect(await page.evaluate(()=>[localStorage.getItem('token'),localStorage.getItem('user')])).toEqual([null,null]);
});
test('logout with the network aborted keeps the session and offers a retry',async ({page}) => {
  const calls:{path:string,auth?:string}[]=[];
  await mockGateway(page,calls,{'/api/auth/refresh':()=>({status:401,json:{}})});
  let fail=true;
  await page.route('**/api/auth/logout',route => fail?route.abort('connectionrefused'):route.fulfill({headers:gatewayCors,json:{success:true}}));
  await seedSession(page);
  await page.goto('/');
  await page.getByRole('button',{name:/Synthetic Guest/}).click();
  await page.getByRole('button',{name:'Đăng xuất',exact:true}).click();
  await expect(page.getByRole('alert').getByText('Không thể đăng xuất, thử lại')).toBeVisible();
  expect(await page.evaluate(()=>localStorage.getItem('token'))).toBe('synthetic-active-token');
  fail=false;
  await page.getByRole('button',{name:'Thử lại'}).click();
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem('token'))).toBeNull();
});

const fillSignup=async (page:import('@playwright/test').Page)=>{
  await page.goto('/?login=1');
  await page.getByRole('button',{name:'Bạn là chưa có tài khoản? Đăng ký ngay'}).click();
  await page.getByPlaceholder('Nhập họ và tên của bạn').fill('Synthetic Guest');
  await page.getByPlaceholder('Chọn tên đăng nhập').fill('syntheticguest');
  await page.getByPlaceholder('Nhập địa chỉ email của bạn').fill('guest@example.invalid');
  await page.getByPlaceholder('Nhập mật khẩu của bạn').fill('Synthetic-Passw0rd!');
  await page.getByPlaceholder('Nhập lại mật khẩu của bạn').fill('Synthetic-Passw0rd!');
  await page.getByRole('button',{name:'Tiếp tục',exact:true}).click();
  const digits=page.locator('input[maxlength="1"]');
  for(let i=0;i<6;i++) await digits.nth(i).fill(String(i+1));
};
test('OTP verification is sent with credentials so the refresh cookie is kept',async ({page}) => {
  const calls:{path:string,auth?:string}[]=[];
  await mockGateway(page,calls,{'/api/auth/register':()=>({json:{email:'guest@example.invalid',verificationRequired:true}}),'/api/auth/otp/verify':()=>({json:{verified:true,message:'ok',...sessionBody('synthetic-registered-token')}}),'/api/auth/refresh':()=>({status:401,json:{}})});
  await page.addInitScript(() => {
    const original=window.fetch.bind(window);
    (window as unknown as {__verifyCredentials?:string}).__verifyCredentials='';
    window.fetch=(input,init)=>{
      if(String(input instanceof Request?input.url:input).includes('/api/auth/otp/verify'))(window as unknown as {__verifyCredentials?:string}).__verifyCredentials=String(init?.credentials);
      return original(input,init);
    };
  });
  await fillSignup(page);
  await page.getByRole('button',{name:/Xác thực/}).click();
  await expect.poll(()=>page.evaluate(()=>(window as unknown as {__verifyCredentials?:string}).__verifyCredentials)).toBe('include');
});
test('a rate-limited resend shows a Vietnamese wait message and disables resend',async ({page}) => {
  const calls:{path:string,auth?:string}[]=[];
  await mockGateway(page,calls,{'/api/auth/register':()=>({json:{email:'guest@example.invalid',verificationRequired:true}}),'/api/auth/otp/resend':()=>({status:429,headers:{'Retry-After':'30','access-control-expose-headers':'Retry-After'},json:{code:'OTP_RATE_LIMITED',message:'Too many OTP requests'}}),'/api/auth/refresh':()=>({status:401,json:{}})});
  await fillSignup(page);
  await page.getByRole('button',{name:'Gửi lại',exact:true}).click();
  await expect(page.getByText('Bạn thao tác quá nhanh. Vui lòng thử lại sau 30 giây.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Gửi lại',exact:true})).toBeDisabled();
  await expect(page.getByText('Too many OTP requests')).toHaveCount(0);
  await expect(page.getByRole('button',{name:/Xác thực/})).toBeEnabled();
});
test('a rate-limited verify disables verify and resend',async ({page}) => {
  const calls:{path:string,auth?:string}[]=[];
  await mockGateway(page,calls,{'/api/auth/register':()=>({json:{email:'guest@example.invalid',verificationRequired:true}}),'/api/auth/otp/verify':()=>({status:429,headers:{'Retry-After':'45','access-control-expose-headers':'Retry-After'},json:{code:'OTP_RATE_LIMITED',message:'Too many attempts'}}),'/api/auth/refresh':()=>({status:401,json:{}})});
  await fillSignup(page);
  await page.getByRole('button',{name:/Xác thực/}).click();
  await expect(page.getByText('Bạn thao tác quá nhanh. Vui lòng thử lại sau 45 giây.')).toBeVisible();
  await expect(page.getByRole('button',{name:/Xác thực/})).toBeDisabled();
  await expect(page.getByRole('button',{name:'Gửi lại',exact:true})).toBeDisabled();
});
test('a failed logout keeps refreshing the session and the banner goes away once signed out',async ({page}) => {
  const calls:{path:string,auth?:string}[]=[];
  await mockGateway(page,calls,{'/api/auth/refresh':()=>({json:sessionBody('synthetic-short-token')})});
  const refreshes=()=>calls.filter(c=>c.path==='/api/auth/refresh').length;
  await page.route('**/api/auth/logout',route => route.abort('connectionrefused'));
  await page.addInitScript(() => {
    if(localStorage.getItem('seeded')) return;
    localStorage.setItem('seeded','1');
    localStorage.setItem('token','synthetic-active-token');
    localStorage.setItem('token-expires-at',String(Date.now()+900_000));
    localStorage.setItem('user',JSON.stringify({userId:'55555555-5555-4555-8555-555555555555',token:'synthetic-active-token',role:'CUSTOMER',email:'guest@example.invalid',fullName:'Synthetic Guest',provider:'credentials',authSource:'custom'}));
  });
  await page.goto('/');
  await page.getByRole('button',{name:/Synthetic Guest/}).click();
  await page.getByRole('button',{name:'Đăng xuất',exact:true}).click();
  await expect(page.getByText('Không thể đăng xuất, thử lại')).toBeVisible();
  await page.evaluate(()=>localStorage.setItem('token-expires-at',String(Date.now()+3000)));
  const before=refreshes();
  await page.evaluate(()=>window.dispatchEvent(new Event('checkinn:logout-failed')));
  await page.getByRole('button',{name:'Thử lại'}).click();
  await expect.poll(refreshes,{timeout:20000}).toBeGreaterThan(before);
  await page.evaluate(()=>{localStorage.removeItem('token');localStorage.removeItem('user');localStorage.removeItem('token-expires-at');window.dispatchEvent(new Event('checkinn:auth-changed'));});
  await expect(page.getByText('Không thể đăng xuất, thử lại')).toHaveCount(0);
});
test('the gateway limiter 429 on verify is shown like an OTP rate limit',async ({page}) => {
  const calls:{path:string,auth?:string}[]=[];
  await mockGateway(page,calls,{'/api/auth/register':()=>({json:{email:'guest@example.invalid',verificationRequired:true}}),'/api/auth/otp/verify':()=>({status:429,headers:{'Retry-After':'20','access-control-expose-headers':'Retry-After'},json:{code:'RATE_LIMITED',message:'Too Many Requests'}}),'/api/auth/refresh':()=>({status:401,json:{}})});
  await fillSignup(page);
  await page.getByRole('button',{name:/Xác thực/}).click();
  await expect(page.getByText('Bạn thao tác quá nhanh. Vui lòng thử lại sau 20 giây.')).toBeVisible();
  await expect(page.getByRole('button',{name:/Xác thực/})).toBeDisabled();
});

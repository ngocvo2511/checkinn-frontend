import {test,expect} from '@playwright/test';

const roles=['CUSTOMER','OWNER','ADMIN'];
const ids=['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333'];
for (const [index,role] of roles.entries()) {
  test(`NextAuth credentials preserve internal ${role} identity and synchronize the client`,async ({page}) => {
    const csrf=await (await page.request.get('/api/auth/csrf')).json();
    const result=await page.request.post('/api/auth/callback/credentials',{form:{csrfToken:csrf.csrfToken,email:role.toLowerCase()+'@example.invalid',password:'synthetic-browser-password',callbackUrl:'http://127.0.0.1:3300/',json:'true'}});
    expect(result.status()).toBe(200);
    const session=await (await page.request.get('/api/auth/session')).json();
    expect(session.user.id).toBe(ids[index]); expect(session.user.role).toBe(role);
    expect(session.provider).toBe('credentials'); expect(session.accessToken).toBe('synthetic-internal-token-'+role);
    let logoutBearer='';
    await page.route('**/*',async route => {
      const url=new URL(route.request().url());
      if(url.port==='8080') {
        if(url.pathname==='/api/auth/logout' && route.request().method()==='POST') logoutBearer=route.request().headers()['authorization'];
        return route.fulfill({headers:{'access-control-allow-origin':'http://127.0.0.1:3300','access-control-allow-credentials':'true','access-control-allow-headers':'Authorization,Content-Type','access-control-allow-methods':'GET,POST,OPTIONS'},json:[]});
      }
      if(url.origin!=='http://127.0.0.1:3300') return route.abort();
      return route.continue();
    });
    await page.goto('/');
    await expect.poll(async () => page.evaluate(() => {const u=JSON.parse(localStorage.getItem('user')||'null');return u?{userId:u.userId,role:u.role,token:localStorage.getItem('token')}:null;})).toEqual({userId:ids[index],role,token:'synthetic-internal-token-'+role});
    await page.getByRole('button',{name:new RegExp('Synthetic '+role)}).click();
    const signedOut=page.waitForResponse(response=>response.url().endsWith('/api/auth/signout') && response.request().method()==='POST');
    await page.getByRole('button',{name:'Đăng xuất',exact:true}).click();
    await signedOut;
    await expect.poll(()=>page.evaluate(()=>localStorage.getItem('token'))).toBeNull();
    expect(logoutBearer).toBe('Bearer synthetic-internal-token-'+role);
    await expect.poll(async()=> (await page.request.get('/api/auth/session')).json()).toEqual({});
    expect(await page.evaluate(()=>localStorage.getItem('user'))).toBeNull();
  });
}
test('Google provider is unavailable until a verified internal token exchange exists',async ({request}) => {
  const providers=await (await request.get('/api/auth/providers')).json();
  expect(providers.credentials).toBeTruthy(); expect(providers.google).toBeUndefined();
});
test('invalid NextAuth credentials never produce an internal session',async ({request}) => {
  const csrf=await (await request.get('/api/auth/csrf')).json();
  await request.post('/api/auth/callback/credentials',{form:{csrfToken:csrf.csrfToken,email:'owner@example.invalid',password:'invalid',json:'true'}});
  expect(await (await request.get('/api/auth/session')).json()).toEqual({});
});

test('legacy Google cookie and stored external token cannot become an internal session',async ({page}) => {
  const {encode}=await import('next-auth/jwt');
  const cookie=await encode({secret:'synthetic-browser-session-signing-secret',token:{provider:'google',accessToken:'synthetic-external-google-token',id:'external-google-id',role:'ADMIN'}});
  await page.context().addCookies([{name:'next-auth.session-token',value:cookie,domain:'127.0.0.1',path:'/',httpOnly:true,sameSite:'Lax'}]);
  await page.addInitScript(() => {localStorage.setItem('token','synthetic-external-google-token');localStorage.setItem('user',JSON.stringify({email:'oauth@example.invalid',provider:'google',role:'customer',accessToken:'synthetic-external-google-token'}));});
  const session=await (await page.request.get('/api/auth/session')).json();
  expect(session.accessToken).toBeUndefined();expect(session.user?.role).toBeUndefined();
  await page.route('**/*',async route => {const url=new URL(route.request().url());if(url.port==='8080')return route.fulfill({headers:{'access-control-allow-origin':'*'},json:[]});if(url.origin!=='http://127.0.0.1:3300')return route.abort();return route.continue();});
  await page.goto('/');
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem('token'))).toBeNull();
  expect(await page.evaluate(()=>localStorage.getItem('user'))).toBeNull();
});

test('custom credentials replace an unavailable cookie session without the old account overwriting it',async ({page}) => {
  const csrf=await (await page.request.get('/api/auth/csrf')).json();
  await page.request.post('/api/auth/callback/credentials',{form:{csrfToken:csrf.csrfToken,email:'owner@example.invalid',password:'synthetic-browser-password',json:'true'}});
  const replacement='44444444-4444-4444-8444-444444444444';let canonicalBody=false;
  const cors={'access-control-allow-origin':'http://127.0.0.1:3300','access-control-allow-credentials':'true','access-control-allow-headers':'Authorization,Content-Type','access-control-allow-methods':'GET,POST,OPTIONS'};
  await page.route('**/*',async route => {
    const url=new URL(route.request().url());
    if(url.port==='8080') {
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
      if(url.pathname==='/api/auth/login') {
        canonicalBody=route.request().postDataJSON().usernameOrEmail==='replacement-owner';
        return route.fulfill({headers:cors,json:{userId:replacement,token:'synthetic-replacement-internal-token',role:'OWNER',email:'replacement@example.invalid',fullName:'Replacement Owner'}});
      }
      return route.fulfill({headers:cors,json:[]});
    }
    if(url.origin!=='http://127.0.0.1:3300')return route.abort();
    if(url.pathname==='/api/auth/session')return route.fulfill({json:null});
    return route.continue();
  });
  await page.goto('/host');
  expect((await (await page.request.get('/api/auth/session')).json()).user.id).toBe(ids[1]);
  await page.getByPlaceholder('Nhập email hoặc tên đăng nhập').fill('replacement-owner');
  await page.getByPlaceholder('Nhập mật khẩu').fill('synthetic-browser-password');
  await page.getByRole('main').getByRole('button',{name:'Đăng nhập',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('user')||'{}').userId)).toBe(replacement);
  expect(canonicalBody).toBe(true);
  expect(await (await page.request.get('/api/auth/session')).json()).toEqual({});
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem('token'))).toBe('synthetic-replacement-internal-token');
});

const gatewayCors={'access-control-allow-origin':'http://127.0.0.1:3300','access-control-allow-credentials':'true','access-control-allow-headers':'Authorization,Content-Type','access-control-allow-methods':'GET,POST,OPTIONS'};
const sessionBody=(token:string,role='CUSTOMER')=>({userId:'55555555-5555-4555-8555-555555555555',token,role,email:'guest@example.invalid',fullName:'Synthetic Guest',expiresIn:900});
async function mockGateway(page:import('@playwright/test').Page,calls:{path:string,auth?:string}[],handlers:Record<string,(body:Record<string,string>)=>{status?:number,json:unknown}>) {
  await page.route('**/*',async route => {
    const url=new URL(route.request().url());
    if(url.port==='8080') {
      const request=route.request();
      if(request.method()==='OPTIONS')return route.fulfill({status:204,headers:gatewayCors});
      calls.push({path:url.pathname,auth:request.headers()['authorization']});
      const handler=handlers[url.pathname];
      if(handler) {const result=handler(request.postData()?JSON.parse(request.postData()!):{});return route.fulfill({status:result.status??200,headers:gatewayCors,json:result.json});}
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
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem('token'))).toBe('synthetic-login-token');
  const stored=await page.evaluate(()=>({user:JSON.parse(localStorage.getItem('user')||'{}'),expires:Number(localStorage.getItem('token-expires-at'))}));
  expect(stored.user.userId).toBe('55555555-5555-4555-8555-555555555555');
  expect(stored.expires).toBeGreaterThan(Date.now()+800_000);
});
test('owner registration completes OTP verification and then signs in',async ({page}) => {
  const calls:{path:string,auth?:string}[]=[];
  await mockGateway(page,calls,{'/api/auth/register-owner':()=>({json:sessionBody('synthetic-registered-token','OWNER')}),'/api/auth/otp/verify':()=>({json:{verified:true,message:'ok',email:'guest@example.invalid'}}),'/api/auth/refresh':()=>({status:401,json:{}})});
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
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem('token'))).toBe('synthetic-registered-token');
  expect(calls.some(call=>call.path==='/api/auth/otp/verify')).toBe(true);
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
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem('token'))).toBeNull();
  expect(await page.evaluate(()=>[localStorage.getItem('user'),localStorage.getItem('token-expires-at')])).toEqual([null,null]);
  expect(calls.find(call=>call.path==='/api/auth/logout')?.auth).toBe('Bearer synthetic-active-token');
});

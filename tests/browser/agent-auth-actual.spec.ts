import {test,expect,type Page} from '@playwright/test';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
test.skip(process.env.CHECKINN_AGENT_LIVE_BROWSER!=='true','Requires owned production runtime');
test.use({viewport:{width:1280,height:900}});
const output=resolve('../checkinn/Docs/ai-agent/full-system-acceptance-v1/auth-browser-observations.json');
async function login(page:Page,account:string){
 const users=JSON.parse(readFileSync(resolve('../checkinn/.local/evidence/batch-10b6a/test-users.private.json'),'utf8'));
 await page.goto('/');await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
 await page.getByPlaceholder('Enter your email address').fill(users[account].username);
 await page.getByPlaceholder('Nhập mật khẩu của bạn',{exact:true}).fill(users[account].password);
 await page.getByRole('button',{name:'Tiếp tục',exact:true}).click();
 await expect(page.getByRole('button',{name:'Mở trợ lý CheckInn'})).toBeVisible();
 await page.getByRole('button',{name:'Mở trợ lý CheckInn'}).click();
}
test('actual UI logout revokes token and account B receives an empty owned conversation',async({page})=>{
 expect(existsSync(output)).toBe(false);
 await page.route('**/*',route=>['localhost','127.0.0.1'].includes(new URL(route.request().url()).hostname)?route.continue():route.abort());
 const a=page.waitForResponse(r=>r.url().endsWith('/api/agent/conversations') && r.request().method()==='POST');await login(page,'A');const original=await (await a).json();
 const turn=page.waitForResponse(r=>r.url().endsWith('/messages') && r.request().method()==='POST');
 const message='Đặt phòng và thanh toán giúp tôi';await page.getByLabel('Tin nhắn cho trợ lý').fill(message);await page.getByRole('button',{name:'Gửi tin nhắn',exact:true}).click();expect((await (await turn).json()).status).toBe('UNSUPPORTED');
 await expect(page.getByRole('status')).toHaveCount(0);
 const token=await page.evaluate(()=>localStorage.getItem('token'));expect(token===null).toBe(false);
 // Minimize before operating the page header behind the non-modal widget.
 await page.getByRole('button',{name:'Thu nhỏ chatbot',exact:true}).click();
 await page.getByText('B10B6B Synthetic A',{exact:true}).click();await page.getByRole('button',{name:'Đăng xuất',exact:true}).click();
 await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.getByRole('button',{name:'Mở trợ lý CheckInn'})).toHaveCount(0);
 const revoked=await page.request.get('http://127.0.0.1:8080/api/agent/conversations/'+original.conversationId,{headers:{Authorization:'Bearer '+token}});expect(revoked.status()).toBe(401);
 const b=page.waitForResponse(r=>r.url().endsWith('/api/agent/conversations') && r.request().method()==='POST');await login(page,'B');const next=await (await b).json();expect(next.conversationId).not.toBe(original.conversationId);
 await expect(page.getByRole('log')).not.toContainText(message);
 const btoken=await page.evaluate(()=>localStorage.getItem('token'));
 const foreign=await page.request.get('http://127.0.0.1:8080/api/agent/conversations/'+original.conversationId,{headers:{Authorization:'Bearer '+btoken}});expect(foreign.status()).toBe(404);
 writeFileSync(output,JSON.stringify({actualUI:true,unsupportedStatus:'UNSUPPORTED',logoutRevocation:401,foreignOwner:404,newConversation:true,oldHistoryVisible:false,expectedAdditionalModelCalls:0},null,2));
});

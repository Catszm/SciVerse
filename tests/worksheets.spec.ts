import {test,expect} from '@playwright/test';

test.beforeAll(async({request})=>{
 const setup=await(await request.get('/api/setup')).json();
 if(!setup.installed){const config=setup.config;delete config.smtp.hasPassword;delete config.sms.hasApiKey;config.smtp.password='';config.sms.apiKey='';const response=await request.post('/api/setup',{headers:{'X-Setup-Token':setup.setupToken},data:{setupToken:setup.setupToken,config,admin:{username:'worksheet_test',email:'worksheet-test@example.com',password:'WorksheetTest123!',confirmPassword:'WorksheetTest123!',grade:9,themeStyle:'tech',themeMode:'light'}}});expect(response.ok(),await response.text()).toBeTruthy();}
});

test('导入试题：原卷、访客作答、刷新恢复、批改及数学解析',async({page})=>{
 // Use a fresh anonymous browser context for a real guest flow.
 const bank=await(await page.request.get('/api/worksheets')).json();expect(bank).toHaveLength(14);expect(bank.reduce((n:number,p:{questionCount:number})=>n+p.questionCount,0)).toBe(301);
 const paper=await(await page.request.get('/api/worksheets/reading-1')).json();expect(paper.questions[0].answer).toBeUndefined();expect(paper.questions[0].explanation).toBeUndefined();
 await page.goto('/practice?paper=reading-1');
 await expect(page.getByRole('heading',{name:'课堂练习册'})).toBeVisible();
 const img=page.locator('.worksheet-image-scroll img');await expect(img).toBeVisible();await expect.poll(()=>img.evaluate((el:HTMLImageElement)=>el.naturalWidth)).toBeGreaterThan(500);
 await page.getByRole('radio').nth(3).check();await page.getByRole('button',{name:'下一题 →',exact:true}).click();
 await page.reload();await expect(page.getByText('已答 1 / 4',{exact:true})).toBeVisible();
 await page.getByRole('radio').nth(2).check();await page.getByRole('button',{name:'下一题 →',exact:true}).click();await page.getByRole('radio').nth(1).check();await page.getByRole('button',{name:'下一题 →',exact:true}).click();await page.getByRole('radio').nth(2).check();
 await page.getByRole('button',{name:'提交并查看解析',exact:true}).click();await expect(page.getByRole('region',{name:'批改结果'})).toContainText('4 / 4');await expect(page.locator('.worksheet-explanation')).toContainText('回答正确');
 await page.goto('/practice?paper=grammar-2');await page.getByText('题号导航',{exact:false}).click();await page.getByRole('button',{name:'跳转第 14 题',exact:true}).click();await page.getByLabel('本题答案',{exact:true}).fill('your; Mine');await page.getByRole('button',{name:'提交并查看解析',exact:true}).click();await expect(page.locator('.worksheet-explanation')).toContainText('your; Mine');await expect(page.locator('.worksheet-explanation')).toContainText('参考核对');
 await page.goto('/practice?paper=math-algebra');await page.getByText('题号导航',{exact:false}).click();await page.getByRole('button',{name:'跳转第 20 题',exact:true}).click();await page.getByLabel('本题答案',{exact:true}).fill('2a(a+3)');await expect(page.getByLabel('原卷页码')).toHaveValue('2');await page.getByRole('button',{name:'提交并查看解析',exact:true}).click();await expect(page.locator('.worksheet-explanation')).toContainText('2a(a+3)');await page.getByRole('button',{name:'原卷完整解析',exact:true}).click();await expect(page.getByLabel('原卷页码')).toHaveValue('0');await expect.poll(()=>img.evaluate((el:HTMLImageElement)=>el.naturalWidth)).toBeGreaterThan(500);
 await page.screenshot({path:'outputs/worksheet-math-desktop.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:'outputs/worksheet-mobile.png',fullPage:true});
});

test('登录后保存与恢复草稿、后台配置、非管理员权限',async({page,browser})=>{
 const login=await page.request.post('/api/auth/login',{data:{identifier:'worksheet_test',password:'WorksheetTest123!'}});expect(login.ok(),await login.text()).toBeTruthy();
 await page.goto('/practice?paper=grammar-1');await page.getByRole('radio').nth(2).check();await page.getByRole('button',{name:'保存草稿',exact:true}).click();await expect(page.getByRole('status')).toContainText('草稿已保存到账号');
 const hs=await(await page.request.get('/api/worksheets/history')).json();expect(hs[0].draft).toBe(true);expect(hs[0].results).toBeUndefined();
 await page.evaluate(()=>{for(const k of Object.keys(localStorage))if(k.startsWith('sciverse-worksheet'))localStorage.removeItem(k)});await page.reload();await page.getByRole('button',{name:'恢复账号记录',exact:true}).click();await expect(page.getByRole('radio').nth(2)).toBeChecked();
 await page.goto('/admin');await page.getByRole('button',{name:'课堂练习册',exact:true}).click();await page.getByLabel('选择导入题组').selectOption('reading-1');const editor=page.getByLabel('导入题组 JSON');const p=JSON.parse(await editor.inputValue());p.questions[0].explanation+='（后台保存验收）';await editor.fill(JSON.stringify(p));await page.getByRole('button',{name:'保存导入题组',exact:true}).click();await expect(page.getByRole('status')).toContainText('题组与参考答案已保存');
 const guest=await browser.newContext();expect((await guest.request.get('http://127.0.0.1:5173/api/admin/worksheets')).status()).toBe(401);await guest.close();
});

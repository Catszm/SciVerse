import {test, expect, type Page} from '@playwright/test';

async function register(page:Page) {
  const username=`sci_${Date.now()}_${Math.floor(Math.random()*1000)}`;
  const response=await page.request.post('/api/auth/register',{data:{username,email:`${username}@example.com`,password:'TestPassword123',confirmPassword:'TestPassword123',grade:8,themeStyle:'realistic',themeMode:'light'}});
  expect(response.ok()).toBeTruthy();
}

test('九个实验可操作、提交、恢复报告，积分不重复且另一用户隔离',async({page})=>{
  test.setTimeout(90000);
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await register(page);
  const cases=[
    {subject:'physics',id:'reflection',label:'入射角',range:true,value:'',answer:1},
    {subject:'physics',id:'motion',label:'运动时间',range:true,value:'',answer:2},
    {subject:'physics',id:'ohm',label:'电源电压',range:true,value:'',answer:0},
    {subject:'chemistry',id:'dissolving',label:'加入食盐',range:true,value:'',answer:1},
    {subject:'chemistry',id:'filtration',label:'待过滤的混合液',range:false,value:'1',answer:2},
    {subject:'chemistry',id:'indicator',label:'虚拟样品',range:false,value:'2',answer:0},
    {subject:'biology',id:'cells',label:'细胞类型',range:false,value:'1',answer:1},
    {subject:'biology',id:'microscope',label:'物镜',range:false,value:'40',answer:2},
    {subject:'biology',id:'energy',label:'假定传递效率',range:true,value:'',answer:0},
  ];
  for(const c of cases) {
    await page.goto(`/${c.subject}?lab=${c.id}`);
    const record=page.getByRole('button',{name:'记录这组观察',exact:true});
    await expect(record).toBeEnabled();await record.click();
    if(c.range) {await page.getByRole('slider',{name:new RegExp(c.label)}).focus();await page.keyboard.press('End');}
    else await page.getByLabel(c.label,{exact:true}).selectOption(c.value);
    if(c.id==='indicator') await page.getByLabel('加入石蕊',{exact:true}).selectOption('1');
    await expect(record).toBeEnabled();await record.click();
    await expect(page.locator('.science-notebook-heading')).toContainText('2 组观察');
    await page.getByRole('radio').nth(c.answer).check();
    await page.getByRole('button',{name:'提交结论并保存报告'}).click();
    await expect(page.locator('.science-result')).toContainText('结论正确');
    await expect(page.locator('.science-result')).toContainText('10 积分');
    await page.reload();
    await page.getByRole('button',{name:'恢复上次报告'}).click();
    await expect(page.locator('.science-notebook-heading')).toContainText('2 组观察');
    await page.getByRole('button',{name:'提交结论并保存报告'}).click();
    await expect(page.locator('.science-result')).toContainText('结论正确');
    await expect(page.locator('.science-result')).not.toContainText('本次获得');
  }
  const me=await (await page.request.get('/api/auth/me')).json();expect(me.account.points).toBe(105);
  await page.goto('/account');await expect(page.locator('.record-list')).toContainText('实验报告');
  await page.getByRole('button',{name:'退出登录'}).click();
  await register(page);await page.goto('/physics');
  await expect(page.locator('.science-progress')).toContainText('0 / 3');
  await expect(page.getByRole('button',{name:'恢复上次报告'})).toHaveCount(0);
  expect((await (await page.request.get('/api/science/state')).json()).reports).toEqual([]);
  expect(errors).toEqual([]);
});

test('游客实验、参数变化、手机布局与四主题',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setViewportSize({width:320,height:740});
  for(const subject of ['physics','chemistry','biology']) {
    await page.goto(`/${subject}`);
    await expect(page.getByRole('button',{name:'记录这组观察'})).toBeEnabled();
    await expect(page.getByRole('link',{name:'登录后保存实验报告'})).toBeVisible();
    for(const style of ['tech','realistic']) for(const mode of ['light','dark']) {
      await page.getByLabel('视觉风格',{exact:true}).selectOption(style);await page.getByLabel('明暗模式',{exact:true}).selectOption(mode);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth)).toBeTruthy();
    }
    await page.screenshot({path:`outputs/science-${subject}-320.png`,fullPage:true});
  }
  await page.setViewportSize({width:1440,height:1000});await page.goto('/physics');
  await expect(page.getByRole('button',{name:'记录这组观察'})).toBeEnabled();
  await page.screenshot({path:'outputs/science-physics-desktop.png',fullPage:true});
  await expect(page.getByRole('button',{name:/NOBOOK/})).toHaveCount(0);
  await expect(page.locator('iframe')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('旧在线链接不再加载原站，断网可重试计算',async({page})=>{
  for(const tab of ['online','resources']) {
    await page.goto(`/physics?tab=${tab}`);
    await expect(page.getByRole('button',{name:/NOBOOK/})).toHaveCount(0);
    await expect(page.locator('iframe')).toHaveCount(0);
    await expect(page.getByRole('button',{name:'记录这组观察'})).toBeEnabled();
  }
  await page.route('**/api/science/experiments/reflection/observe',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'测试服务不可用'})}));
  await page.goto('/physics');await expect(page.getByRole('button',{name:'重新计算'})).toBeVisible();
  await expect(page.getByRole('button',{name:'记录这组观察'})).toBeDisabled();
  await page.unroute('**/api/science/experiments/reflection/observe');await page.getByRole('button',{name:'重新计算'}).click();
  await expect(page.getByRole('button',{name:'记录这组观察'})).toBeEnabled();
});

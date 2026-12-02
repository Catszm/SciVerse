import {test,expect,type Page} from '@playwright/test';

async function register(page:Page){
 const name=`英语测试${Date.now()}${Math.floor(Math.random()*1000)}`;
 const response=await page.request.post('/api/auth/register',{data:{username:name,email:`en${Date.now()}${Math.floor(Math.random()*1000)}@example.com`,password:'TestPassword123',confirmPassword:'TestPassword123',grade:7,themeStyle:'tech',themeMode:'light'}});
 expect(response.ok()).toBe(true);return name;
}
async function next(page:Page,name:string){await page.getByRole('button',{name,exact:true}).click();}
async function begin(page:Page){await page.getByRole('button',{name:'新手村 · 初探，已解锁',exact:true}).click();await expect(page.getByRole('heading',{name:'apple',exact:true})).toBeVisible();}
async function dimensions(page:Page){expect(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth)).toBe(true);}

test('词库筛选、合理构词、完整学习、持久化与星级解锁',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>Object.defineProperty(window,'speechSynthesis',{value:undefined,configurable:true}));
 await register(page);await page.goto('/english?tab=map');
 await expect(page.getByRole('heading',{name:'英语冒险岛',exact:true})).toBeVisible();
 await next(page,'单词图鉴');
 await page.getByLabel('学习年级').selectOption('8');await page.getByLabel('学习单元').selectOption('sample-2');
 await expect(page.locator('.word-tile')).toHaveCount(2);
 await page.locator('.word-tile').filter({has:page.getByRole('heading',{name:'toothbrush',exact:true})}).getByRole('button',{name:'查看词卡'}).click();
 await expect(page.getByRole('dialog')).toContainText('tooth（牙齿）+ brush（刷子）');
 await expect(page.getByRole('dialog').locator('img')).toHaveAttribute('src','/images/words/toothbrush.svg');
 await next(page,'关闭词卡');await page.getByLabel('学习年级').selectOption('9');await page.getByLabel('学习单元').selectOption('sample-5');await expect(page.locator('.word-tile')).toHaveCount(2);
 await page.getByLabel('学习年级').selectOption('7');await next(page,'冒险地图');
 await begin(page);await next(page,'播放单词发音');await expect(page.locator('.speech-control')).toContainText('当前浏览器不支持语音发音');
 await expect(page.getByRole('button',{name:'开始词义辨认'})).toBeEnabled();await next(page,'开始词义辨认');await next(page,'苹果');await next(page,'继续图片提示回忆');
 await expect(page.locator('.learning-run').getByText('apple',{exact:true})).toHaveCount(0);
 await page.getByLabel('回忆出的英文').fill('Apple');await page.getByRole('radio',{name:'记住了',exact:true}).check();await next(page,'提交回忆');await next(page,'继续拼写挑战');
 await page.reload();await expect(page.getByLabel('英文拼写')).toBeVisible();
 await page.getByLabel('英文拼写').fill('  APPLE  ');await next(page,'检查拼写');await expect(page.getByRole('heading',{name:'这一步答对了'})).toBeVisible();await next(page,'继续例句应用');
 await page.getByLabel('例句中的单词').fill('apple');await next(page,'检查例句');await next(page,'查看本次结果');
 await expect(page.locator('.result-stars')).toHaveAttribute('aria-label','3 颗星，共 3 颗');
 await expect(page.locator('.run-result')).toContainText('巩固阶段');
 const before=await (await page.request.get('/api/auth/me')).json();expect(before.account.english.learned).toBe(1);expect(before.account.english.xp).toBe(15);
 await page.reload();await expect(page.locator('.run-result')).toBeVisible();
 const after=await (await page.request.get('/api/auth/me')).json();expect(after.account.points).toBe(before.account.points);expect(after.account.english.xp).toBe(15);
 await next(page,'查看地图与进度');await expect(page.getByRole('button',{name:'新手村 · 进阶，已解锁',exact:true})).toBeEnabled();
 await page.screenshot({path:'outputs/phase3-map-desktop.png',fullPage:true});
 await page.goto('/account');await expect(page.getByRole('region',{name:'英语学习进度'})).toContainText('已学习单词');await expect(page.locator('.account-english')).toContainText('1 / 30');expect(errors).toEqual([]);
});

for(const width of [320,390])test(`${width}px 完整练习、拼写错误、复习营地和四主题`,async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setViewportSize({width,height:844});
 await page.addInitScript(()=>{if(window.speechSynthesis)window.speechSynthesis.getVoices=()=>[];});
 await register(page);await page.goto('/english?tab=map');await expect(page.getByLabel('学习年级')).toBeVisible();
 for(const style of ['tech','realistic'])for(const mode of ['light','dark']){
  await page.getByLabel('视觉风格').selectOption(style);await page.getByLabel('明暗模式').selectOption(mode);await dimensions(page);
 }
 const map=page.getByRole('region',{name:'可左右滚动的冒险地图'});await map.focus();await page.keyboard.press('ArrowRight');
 await expect.poll(()=>map.evaluate(node=>node.scrollLeft)).toBeGreaterThan(0);
 await map.evaluate(node=>{node.scrollLeft=0;});await begin(page);
 await next(page,'播放单词发音');await expect(page.locator('.speech-control')).toContainText('没有可用的英语语音');
 await next(page,'开始词义辨认');await next(page,'苹果');await next(page,'继续图片提示回忆');
 await page.getByLabel('回忆出的英文').fill('apple');await page.getByRole('radio',{name:'模糊',exact:true}).check();await next(page,'提交回忆');await next(page,'继续拼写挑战');
 await page.getByLabel('英文拼写').focus();await page.setViewportSize({width,height:480});
 await page.getByLabel('英文拼写').fill('appel');await dimensions(page);await next(page,'检查拼写');await expect(page.getByRole('heading',{name:'这个词还需要巩固'})).toBeVisible();await expect(page.locator('.answer-feedback')).toContainText('apple');await next(page,'继续例句应用');
 await page.setViewportSize({width,height:844});await page.getByLabel('例句中的单词').fill('apple');await next(page,'检查例句');await next(page,'查看本次结果');await expect(page.locator('.result-stars')).toHaveAttribute('aria-label','2 颗星，共 3 颗');
 await dimensions(page);await page.screenshot({path:`outputs/phase3-result-${width}.png`,fullPage:true});
 await next(page,'查看地图与进度');await next(page,'复习营地');
 await expect(page.locator('.word-tile')).toHaveCount(1);await next(page,'容易遗忘');await expect(page.getByRole('heading',{name:'apple',exact:true})).toBeVisible();await page.reload();await next(page,'容易遗忘');await expect(page.locator('.word-tile')).toHaveCount(1);
 await next(page,'查看词卡');await expect(page.getByRole('dialog')).toContainText('拼写正确率 0%');await next(page,'关闭词卡');
 await page.getByLabel('明暗模式').selectOption('light');await dimensions(page);await page.screenshot({path:`outputs/phase3-review-${width}.png`,fullPage:true});
 await next(page,'复习这个词');await expect(page.getByRole('heading',{name:'apple',exact:true})).toBeVisible();
 await page.goto('/account');await next(page,'退出登录');await register(page);await page.goto('/english?tab=review');await expect(page.locator('.english-summary')).toContainText('已学习0');
 await expect(page.locator('.word-tile')).toHaveCount(0);expect(errors).toEqual([]);
});

test('发音成功事件、播放失败与图片缺失均有真实状态反馈',async({page})=>{
 await page.addInitScript(()=>{
  const fake={getVoices:()=>[{lang:'en-US',name:'测试英语语音'}],cancel:()=>{},speak:(u:SpeechSynthesisUtterance)=>{
   (window as unknown as {lastUtterance:string}).lastUtterance=u.text;
   setTimeout(()=>{u.onstart?.(new Event('start') as SpeechSynthesisEvent);u.onend?.(new Event('end') as SpeechSynthesisEvent);},10);
  }};
  Object.defineProperty(window,'speechSynthesis',{value:fake,configurable:true});
  Object.defineProperty(window,'SpeechSynthesisUtterance',{value:class {text:string;constructor(text:string){this.text=text;}},configurable:true});
 });
 await page.route('**/images/words/apple.svg',route=>route.abort());
 await page.goto('/english?tab=words');await page.locator('.word-tile').first().getByRole('button',{name:'查看词卡'}).click();await expect(page.getByRole('dialog')).toContainText('插图暂不可用');
 await next(page,'播放单词发音');await expect(page.getByRole('dialog')).toContainText('发音已结束');expect(await page.evaluate(()=>(window as unknown as {lastUtterance:string}).lastUtterance)).toBe('apple');
 await page.evaluate(()=>{window.speechSynthesis.speak=(u:SpeechSynthesisUtterance)=>{u.onerror?.(new Event('error') as SpeechSynthesisErrorEvent);};});
 await next(page,'播放单词发音');await expect(page.getByRole('dialog')).toContainText('发音未能完成');
 await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).toHaveCount(0);
});

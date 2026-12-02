import { test, expect } from '@playwright/test';

test('点击两端接线、去重取消、删除、拖动跟随与恢复', async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({width:1500,height:1000});
  const errors: string[] = []; page.on('pageerror', e=>errors.push(e.message)); page.on('dialog', d=>d.accept());
  await page.goto('/physics?tab=builder');
  await expect(page.getByRole('button',{name:'空白台面',exact:true})).toBeEnabled({timeout:30000});
  const frame=page.frames().find(f=>f.url().includes('/lab-engines/physics/'))!;
  const wireCount=()=>frame.evaluate(()=> (window as any).engine.getEquipmentArr(true).filter((e:any)=>e.definitionName==='ElecWire').length);
  const initial=await frame.evaluate(()=>{
    const m=(window as any).engine,w=m.getEquipmentArr(true).find((e:any)=>e.definitionName==='ElecWire');
    return {uid:w.UID,posts:[w.bposter0,w.bposter1].map(p=>String(w.elecUtil.getWireLinkBposter(p).UID)),count:m.getEquipmentArr(true).filter((e:any)=>e.definitionName==='ElecWire').length};
  });
  const wirePoint=async(uid:number)=>{
    await page.locator('.engine-stage iframe').scrollIntoViewIfNeeded();
    const box=(await page.locator('.engine-stage iframe').boundingBox())!;
    const pt=await frame.evaluate(uid=>{const m=(window as any).engine,w=m.getElementFromUID(uid),arr=w.getData().pArr,a=arr[0],b=arr[1],p=w.toGlobal({x:(a.x+b.x)/2,y:(a.y+b.y)/2});return {x:p.x*m.canvas.clientWidth/m.W,y:p.y*m.canvas.clientHeight/m.H};},uid);
    return {x:box.x+pt.x,y:box.y+pt.y};
  };
  let point=await wirePoint(initial.uid);await page.mouse.click(point.x,point.y);
  await expect(page.getByRole('button',{name:'删除所选导线',exact:true})).toBeEnabled();
  await page.getByRole('button',{name:'删除所选导线',exact:true}).click();
  await expect.poll(wireCount).toBe(initial.count-1);
  const first=frame.locator(`[data-terminal-id="${initial.posts[0]}"]`), second=frame.locator(`[data-terminal-id="${initial.posts[1]}"]`);
  await first.click(); await expect(first).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'取消接线',exact:true}).click();await expect(first).toHaveAttribute('aria-pressed','false');
  await first.click();await second.click();await expect.poll(wireCount).toBe(initial.count);
  await first.click();await second.click();await expect.poll(wireCount).toBe(initial.count);await expect(page.locator('.engine-connection-status')).toContainText('已经连接');
  const addedId=await frame.evaluate((oldId)=> (window as any).engine.getEquipmentArr(true).filter((e:any)=>e.definitionName==='ElecWire' && e.UID!==oldId).at(-1).UID,initial.uid);
  const switchPoint=await frame.evaluate(()=>{const m=(window as any).engine,e=m.getEquipmentArr(true).find((e:any)=>e.definitionName==='ElecSinglePloeSingleThrowSwitch'),r=e.dao.getBounds();return {x:(r.x+r.width/2)*m.canvas.clientWidth/m.W,y:(r.y+r.height/2)*m.canvas.clientHeight/m.H};});
  await page.locator('.engine-stage iframe').scrollIntoViewIfNeeded();let box=(await page.locator('.engine-stage iframe').boundingBox())!;await page.mouse.click(box.x+switchPoint.x,box.y+switchPoint.y);
  const current=()=>frame.evaluate(()=>Math.abs((window as any).engine.getEquipmentPropertyList().find((e:any)=>e.name.endsWith('A3')).realPropValue.electricity.A));
  await expect.poll(current).toBeGreaterThan(1);
  const before=await frame.evaluate(uid=>JSON.stringify((window as any).engine.getElementFromUID(uid).getData().pArr),addedId);
  const battery=await frame.evaluate(()=>{const m=(window as any).engine,e=m.getEquipmentArr(true).find((e:any)=>e.definitionName==='BatteryHolder'),r=e.getBounds();return {x:(r.x+r.width/2)*m.canvas.clientWidth/m.W,y:(r.y+r.height/2)*m.canvas.clientHeight/m.H};});
  await page.mouse.move(box.x+battery.x,box.y+battery.y);await page.mouse.down();await page.mouse.move(box.x+battery.x-65,box.y+battery.y-45,{steps:15});await page.mouse.up();
  await expect.poll(()=>frame.evaluate(uid=>JSON.stringify((window as any).engine.getElementFromUID(uid).getData().pArr),addedId)).not.toBe(before);
  await expect.poll(current).toBeGreaterThan(1);
  await page.locator('.engine-layout').screenshot({path:'outputs/physics-point-connection.png'});
  await page.getByRole('button',{name:'保存到本机',exact:true}).click();await expect(page.locator('.engine-notice')).toContainText('已保存');
  point=await wirePoint(addedId);await page.mouse.click(point.x,point.y);await page.getByRole('button',{name:'删除所选导线',exact:true}).click();await expect.poll(wireCount).toBe(initial.count-1);await expect.poll(current).toBeLessThan(.001);
  await page.getByRole('button',{name:'恢复本机方案',exact:true}).click();await page.getByRole('button',{name:'确认替换',exact:true}).click();
  await expect.poll(async()=>{const f=page.frames().find(f=>f.url().includes('/lab-engines/physics/'));return f?.evaluate(()=>(window as any).engine?.getEquipmentArr(true).filter((e:any)=>e.definitionName==='ElecWire').length).catch(()=>null);},{timeout:30000}).toBe(initial.count);
  expect(errors).toEqual([]);
});

test('化学全部基础器材添加后可见、火柴可取用，生物展示标识',async({page})=>{
  test.setTimeout(90000);page.on('dialog',d=>d.accept());
  await page.setViewportSize({width:1500,height:1000});await page.goto('/chemistry?tab=builder');await expect(page.getByRole('button',{name:'空白台面',exact:true})).toBeEnabled({timeout:30000});
  const frame=page.frames().find(f=>f.url().includes('/lab-engines/chemistry/'))!;
  await expect(page.getByRole('region',{name:'化学实验详细指导'})).toBeVisible();await page.getByRole('button',{name:'下一步',exact:true}).click();await expect(page.getByRole('heading',{name:'取用双氧水',exact:true})).toBeVisible();
  for(const [name,id] of [['药匙','LabSpoon'],['火柴','Match'],['木条','WoodenStick'],['酒精灯','AlcoholBurner'],['锥形瓶','ConicalFlask250ml']]){
    const count=()=>frame.evaluate(id=>(window as any).engine.viewStack.eqChildren.filter((e:any)=>e.name===id).length,id);const n=await count();
    await page.getByRole('button',{name:`＋ ${name}`,exact:true}).click();await expect.poll(count).toBe(n+1);await expect(page.locator('.engine-notice')).toContainText(`已添加${name}`);
    expect(await frame.evaluate(id=>{const m=(window as any).engine,e=m.viewStack.eqChildren.filter((e:any)=>e.name===id).at(-1),p=m.getEqPositionInDom(e);return e.eqId===id && p.x>0&&p.y>0&&p.x<m.canvas.clientWidth&&p.y<m.canvas.clientHeight;},id)).toBe(true);
  }
  await page.locator('.engine-stage iframe').scrollIntoViewIfNeeded();const box=(await page.locator('.engine-stage iframe').boundingBox())!;const match=await frame.evaluate(()=>{const m=(window as any).engine,e=m.viewStack.eqChildren.filter((e:any)=>e.name==='Match').at(-1);return m.getEqPositionInDom(e.bg);});await page.mouse.click(box.x+match.x,box.y+match.y);
  await expect.poll(()=>frame.evaluate(()=>(window as any).engine.viewStack.eqChildren.some((e:any)=>e.name==='MatchStick'&&e.particle?.loaded))).toBe(true);
  await page.locator('.engine-layout').screenshot({path:'outputs/chemistry-added-apparatus.png'});
  await page.goto('/biology?tab=builder');await expect(page.getByText('仅做展示',{exact:true})).toBeVisible();
});

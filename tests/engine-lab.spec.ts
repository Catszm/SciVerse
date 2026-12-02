import { test, expect, type Page, type Frame } from '@playwright/test';

async function lab(page: Page, subject = 'physics') {
  await page.goto(`/${subject}?tab=builder`);
  await expect(page.getByRole('button', { name: '空白台面', exact: true })).toBeEnabled({ timeout: 30000 });
  return page.frames().find(frame => frame.url().includes(`/lab-engines/${subject}/`))!;
}
async function position(page: Page, frame: Frame, definition: string, child?: string) {
  await page.locator('.engine-stage iframe').scrollIntoViewIfNeeded();
  const box = (await page.locator('.engine-stage iframe').boundingBox())!;
  const point = await frame.evaluate(({ definition, child }) => {
    const main = (window as any).engine;
    const eq = main.getEquipmentArr(true).find((item: any) => item.definitionName === definition);
    main.stage.updateTransform();
    const bounds = (child ? eq[child] : eq).getBounds();
    const rect = main.canvas.getBoundingClientRect();
    return { x: rect.x + (bounds.x + bounds.width / 2) * rect.width / main.W, y: rect.y + (bounds.y + bounds.height / 2) * rect.height / main.H };
  }, { definition, child });
  return { x: box.x + point.x, y: box.y + point.y };
}

test('化学火柴点灯、滴管滴液和回瓶吸液，实际液量守恒', async ({ page }) => {
  test.setTimeout(90000);
  const errors: string[] = [], invalidAssets: string[] = [], assetChecks: Promise<void>[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.url().includes('/lab-engines/chemistry/') && response.url().endsWith('.json')) {
      assetChecks.push(response.json().then(() => { if (!response.ok()) invalidAssets.push(response.url()); }, () => { invalidAssets.push(response.url()); }));
    }
  });
  page.on('dialog', dialog => dialog.accept());
  await page.setViewportSize({ width: 1500, height: 1000 });
  const frame = await lab(page, 'chemistry');
  await expect(page.locator('.engine-liquid-status')).toContainText('已满');
  await page.locator('.engine-stage iframe').scrollIntoViewIfNeeded();
  const box = (await page.locator('.engine-stage iframe').boundingBox())!;
  const point = async (name: string, child?: string) => frame.evaluate(({ name, child }) => {
    const main = (window as any).engine, items: any[] = [];
    const visit = (eq: any) => { items.push(eq); eq.children?.forEach(visit); };
    main.viewStack.eqChildren.forEach(visit);
    const eq = items.find(item => item.name === name);
    return main.getEqPositionInDom(child ? eq[child] : eq);
  }, { name, child });
  const drag = async (from: { x: number; y: number }, to: { x: number; y: number }) => {
    await page.mouse.move(box.x + from.x, box.y + from.y); await page.mouse.down();
    await page.mouse.move(box.x + to.x, box.y + to.y, { steps: 20 }); await page.mouse.up();
  };
  const volumes = () => frame.evaluate(() => {
    const main = (window as any).engine;
    const all = main.viewStack.eqChildren.flatMap((eq: any) => [eq, ...eq.children]);
    const drop = all.find((eq: any) => eq.name === 'AcidBrownDropper');
    return { drop: drop.getCurrentCapacity(), capacity: drop.getTotalCapacity(), inBottle: Boolean(drop.addedBottle), stock: all.find((eq: any) => eq.name === 'BaseLiquidBrownDropMedicine').getCurrentCapacity(), flask: all.find((eq: any) => eq.name === 'ConicalFlask250ml').getCurrentCapacity() };
  });
  const initial = await volumes();
  const cap = await point('AlcoholBurner', 'head');
  await drag(cap, { x: cap.x - 70, y: cap.y - 70 });
  const matchBox = await point('Match', 'bg');
  await page.mouse.click(box.x + matchBox.x, box.y + matchBox.y);
  await expect.poll(() => frame.evaluate(() => (window as any).engine.viewStack.eqChildren.find((eq: any) => eq.name === 'MatchStick')?.particle?.loaded)).toBe(true);
  const fire = await frame.evaluate(() => {
    const main = (window as any).engine;
    const css = (p: { x: number; y: number }) => ({ x: p.x * main.canvas.clientWidth / main.W, y: p.y * main.canvas.clientHeight / main.H });
    return { tip: css(main.viewStack.eqChildren.find((eq: any) => eq.name === 'MatchStick').getLightOnPoint()), wick: css(main.viewStack.eqChildren.find((eq: any) => eq.name === 'AlcoholBurner').getLightOnPoint()) };
  });
  await drag(fire.tip, fire.wick);
  await expect.poll(() => frame.evaluate(() => {
    const burner = (window as any).engine.viewStack.eqChildren.find((eq: any) => eq.name === 'AlcoholBurner');
    return Boolean(burner.isBurning && burner.particle?.loaded);
  })).toBe(true);
  // The same box must work again after its original match sprite is hidden.
  await page.mouse.click(box.x + matchBox.x, box.y + matchBox.y);
  await expect.poll(() => frame.evaluate(() => (window as any).engine.viewStack.eqChildren.filter((eq: any) => eq.name === 'MatchStick' && eq.fireStyle === 'onFire').length)).toBe(2);
  const body = await point('AcidBrownDropper'), mouth = await point('AcidBrownDropper', 'dripMouth'), flask = await point('ConicalFlask250ml');
  await drag(body, { x: body.x + flask.x - mouth.x, y: body.y + flask.y - mouth.y - 55 });
  const bulb = await point('AcidBrownDropper', 'dripArea');
  await page.mouse.move(box.x + bulb.x, box.y + bulb.y); await page.mouse.down();
  try { await expect.poll(async () => (await volumes()).drop).toBeLessThan(initial.drop - .3); } finally { await page.mouse.up(); }
  await expect.poll(async () => { const v = await volumes(); return Math.abs(v.drop + v.flask - initial.drop); }).toBeLessThan(.001);
  const dispensed = await volumes(); expect(dispensed.flask).toBeGreaterThan(.3); expect(dispensed.inBottle).toBe(false);
  const refill = await frame.evaluate(() => {
    const main = (window as any).engine, drop = main.viewStack.eqChildren.find((eq: any) => eq.name === 'AcidBrownDropper'), stock = drop.privateParent;
    const destination = stock.toGlobal({ x: stock.localBounds.width / 2, y: -110 }), current = drop.toGlobal({ x: 0, y: 0 });
    return { dx: (destination.x - current.x) * main.canvas.clientWidth / main.W, dy: (destination.y - current.y) * main.canvas.clientHeight / main.H };
  });
  const out = await point('AcidBrownDropper'); await drag(out, { x: out.x + refill.dx, y: out.y + refill.dy });
  await expect.poll(async () => { const v = await volumes(); return v.inBottle && Math.abs(v.drop - v.capacity) < .001; }).toBe(true);
  const filled = await volumes(); expect(filled.stock).toBeLessThan(initial.stock);
  expect(filled.stock + filled.drop + filled.flask).toBeCloseTo(initial.stock + initial.drop + initial.flask, 3);
  await expect(page.locator('.engine-liquid-status')).toContainText('已满');
  await page.locator('.engine-layout').screenshot({ path: 'outputs/chemistry-fire-dropper-working.png' });
  await page.getByRole('button', { name: '保存到本机', exact: true }).click();
  await expect(page.locator('.engine-notice')).toContainText('已保存到此浏览器');
  await page.getByRole('button', { name: '空白台面', exact: true }).click(); await page.getByRole('button', { name: '确认替换', exact: true }).click();
  await expect(page.locator('.engine-liquid-status')).toHaveCount(0);
  await page.getByRole('button', { name: '恢复本机方案', exact: true }).click(); await page.getByRole('button', { name: '确认替换', exact: true }).click();
  await expect(page.locator('.engine-liquid-status')).toContainText('已满');
  await expect(page.locator('.engine-error')).toHaveCount(0);
  await Promise.all(assetChecks); expect(invalidAssets).toEqual([]); expect(errors).toEqual([]);
});

// Point-to-point wiring, deletion and following are covered in lab-connections.spec.ts.

test('原引擎场景全部载入，物理开关改变电流，搭建与本机方案恢复', async ({ page }) => {
  test.setTimeout(180000);
  const errors: string[] = [], external: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (!request.url().startsWith('http://127.0.0.1:5173') && !request.url().startsWith('data:')) external.push(request.url()); });
  page.on('dialog', dialog => dialog.accept());
  await page.setViewportSize({ width: 1500, height: 1000 });
  let frame = await lab(page);
  const meter = () => frame.evaluate(() => {
    const item = (window as any).engine.getEquipmentPropertyList()?.find((item: any) => item.name.endsWith('A3'));
    return Math.abs(item?.realPropValue.electricity.A ?? 0);
  });
  await expect.poll(meter).toBeLessThan(.001);
  const point = await position(page, frame, 'ElecSinglePloeSingleThrowSwitch', 'dao');
  await page.mouse.click(point.x, point.y);
  await expect.poll(meter).toBeGreaterThan(1.3);
  await expect.poll(() => frame.evaluate(() => {
    const list = (window as any).engine.getEquipmentPropertyList();
    const current = (suffix: string) => Math.abs(list.find((item: any) => item.name.endsWith(suffix)).realPropValue.electricity.A);
    return Math.abs(current('A3') - current('A1') - current('A2'));
  })).toBeLessThan(.001);
  await page.getByRole('button', { name: '＋ 定值电阻', exact: true }).click();
  await expect.poll(() => frame.evaluate(() => (window as any).engine.getEquipmentArr(true).length)).toBe(18);
  const resistor = await position(page, frame, 'ElecResistance');
  await page.mouse.click(resistor.x, resistor.y);
  await page.mouse.move(resistor.x, resistor.y); await page.mouse.down(); await page.mouse.move(resistor.x + 70, resistor.y - 70, { steps: 10 }); await page.mouse.up();
  await expect(page.locator('.engine-inspector h3')).toContainText('定值电阻');
  await page.getByRole('spinbutton', { name: '电阻', exact: true }).fill('40');
  await page.getByRole('button', { name: '应用', exact: true }).click();
  await expect.poll(() => frame.evaluate(() => (window as any).engine.getEquipmentArr(true).find((item: any) => item.definitionName === 'ElecResistance').getData().Resistance)).toBe(40);
  await page.getByRole('button', { name: '保存到本机', exact: true }).click();
  await expect(page.locator('.engine-notice')).toContainText('已保存到此浏览器');
  await page.reload(); await expect(page.getByRole('button', { name: '恢复本机方案', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: '恢复本机方案', exact: true }).click(); await page.getByRole('button', { name: '确认替换', exact: true }).click();
  await expect(page.getByRole('button', { name: '空白台面', exact: true })).toBeEnabled();
  frame = page.frames().find(frame => frame.url().includes('/lab-engines/physics/'))!;
  await expect.poll(() => frame.evaluate(() => (window as any).engine.getEquipmentArr(true).length)).toBe(18);
  await expect.poll(meter).toBeGreaterThan(1.3);
  await page.locator('.engine-layout').screenshot({ path: 'outputs/real-physics-working.png' });
  const scenes = await (await page.request.get('/lab-engines/physics/catalog.json')).json();
  for (const scene of scenes) {
    if (scene.id === '333') continue;
    await page.getByRole('combobox', { name: '选择器材实验' }).selectOption(scene.id);
    await page.getByRole('button', { name: '载入实验', exact: true }).click();
    const confirm = page.getByRole('button', { name: '确认替换', exact: true });
    if (await confirm.isVisible()) await confirm.click();
    await expect(page.getByRole('button', { name: '空白台面', exact: true })).toBeEnabled({ timeout: 25000 });
    const current = page.frames().find(frame => frame.url().includes('/lab-engines/physics/'))!;
    expect(await current.evaluate(() => (window as any).engine.getEquipmentArr(true).length), scene.title).toBeGreaterThan(0);
    await expect(page.locator('.engine-error')).toHaveCount(0);
  }
  expect(errors).toEqual([]); expect(external).toEqual([]);
});

test('化学器材可拖动和取下灯帽，空白搭建、导出、故障重试与手机布局', async ({ page }) => {
  test.setTimeout(90000);
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message)); page.on('dialog', dialog => dialog.accept());
  await page.setViewportSize({ width: 1500, height: 1000 });
  const frame = await lab(page, 'chemistry');
  await page.locator('.engine-stage iframe').scrollIntoViewIfNeeded();
  const box = (await page.locator('.engine-stage iframe').boundingBox())!;
  const cap = await frame.evaluate(() => (window as any).engine.getEqPositionInDom('AlcoholBurner.head'));
  await page.mouse.move(box.x + cap.x, box.y + cap.y); await page.mouse.down(); await page.mouse.move(box.x + cap.x - 70, box.y + cap.y - 70, { steps: 15 }); await page.mouse.up();
  await expect.poll(() => frame.evaluate(() => (window as any).engine.execute((window as any).NBCommand.GET_DATA).children.find((item: any) => item.name === 'AlcoholBurner').cover.isCoverd)).toBe(false);
  const download = page.waitForEvent('download'); await page.getByRole('button', { name: '导出方案', exact: true }).click(); expect((await download).suggestedFilename()).toBe('chemistry-oxygen.json');
  await page.locator('.engine-layout').screenshot({ path: 'outputs/real-chemistry-working.png' });
  await page.getByRole('button', { name: '空白台面', exact: true }).click(); await page.getByRole('button', { name: '确认替换', exact: true }).click();
  await expect.poll(() => frame.evaluate(() => (window as any).engine.viewStack.eqChildren.length)).toBe(0);
  await page.getByRole('button', { name: '＋ 锥形瓶', exact: true }).click();
  await expect.poll(() => frame.evaluate(() => (window as any).engine.viewStack.eqChildren.length)).toBe(1);
  await page.getByRole('button', { name: '保存到本机', exact: true }).click(); await expect(page.locator('.engine-notice')).toContainText('已保存到此浏览器');
  for (const subject of ['physics', 'chemistry']) {
    await page.setViewportSize({ width: 320, height: 740 }); await lab(page, subject);
    for (const style of ['tech', 'realistic']) for (const mode of ['light', 'dark']) {
      await page.getByLabel('视觉风格', { exact: true }).selectOption(style); await page.getByLabel('明暗模式', { exact: true }).selectOption(mode);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    }
    await page.screenshot({ path: `outputs/real-${subject}-320.png`, fullPage: true });
  }
  await page.route('**/lab-engines/physics/physics-libs.min.js', route => route.abort()); await page.goto('/physics?tab=builder');
  await expect(page.locator('.engine-error')).toBeVisible({ timeout: 10000 }); await page.unroute('**/lab-engines/physics/physics-libs.min.js'); await page.getByRole('button', { name: '重新载入', exact: true }).click();
  await expect(page.getByRole('button', { name: '空白台面', exact: true })).toBeEnabled({ timeout: 25000 });
  expect(errors.filter(error => !error.includes('PhysicsCanvas is not defined'))).toEqual([]);
});

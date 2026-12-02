import { test, expect, type Page } from '@playwright/test';

async function register(page: Page) {
  const username = `free_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  expect((await page.request.post('/api/auth/register', { data: { username, email: `${username}@example.com`, password: 'TestPassword123', confirmPassword: 'TestPassword123', grade: 8, themeStyle: 'realistic', themeMode: 'light' } })).ok()).toBeTruthy();
}
async function save(page: Page) {
  await page.getByRole('button', { name: '保存实验方案', exact: true }).click();
  await expect(page.locator('.free-save')).toContainText('实验方案已保存到当前账号');
}
test('自由实验支持搭建连线、操作试剂、显微观察，并按账号保存恢复', async ({ page }) => {
  test.setTimeout(90000);
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await register(page);
  await page.goto('/physics?tab=principle');
  await expect(page.getByRole('heading', { name: '自由实验台' })).toBeVisible();
  await page.getByRole('button', { name: '开关与灯泡', exact: true }).click();
  await expect(page.locator('.free-readings')).toContainText('0.000 A');
  await page.getByRole('button', { name: '选择开关 switch', exact: true }).click();
  await page.getByRole('button', { name: '闭合开关', exact: true }).click();
  await expect(page.locator('.free-readings')).toContainText('0.300 A');
  await page.getByRole('button', { name: '选择小灯泡 load', exact: true }).click();
  await page.getByLabel('电阻值', { exact: true }).fill('40');
  await expect(page.locator('.free-readings')).toContainText('0.150 A');
  // Deleting and reconnecting a real wire must change the solved circuit.
  await page.getByRole('button', { name: '删除导线 1', exact: true }).focus(); await page.keyboard.press('Delete');
  await expect(page.locator('.free-readings')).toContainText('0.000 A');
  await page.getByRole('button', { name: '电源 power 接线柱 2', exact: true }).click();
  await page.getByRole('button', { name: '开关 switch 接线柱 1', exact: true }).click();
  await expect(page.locator('.free-readings')).toContainText('0.150 A');
  await page.getByLabel('方案名称', { exact: true }).fill('我的开关电路');
  await page.getByLabel('实验手记', { exact: true }).fill('电阻增大时电流减小');
  await save(page); await page.reload();
  await expect(page.getByLabel('方案名称', { exact: true })).toHaveValue('我的开关电路');
  await expect(page.locator('.free-readings')).toContainText('0.150 A');

  await page.goto('/chemistry?tab=principle');
  await page.getByRole('button', { name: '酸碱中和', exact: true }).click();
  await expect(page.locator('.free-beaker[aria-pressed=true]')).toContainText('pH 1.00');
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: '加碱液 10 mL', exact: true }).click();
  await expect(page.locator('.free-beaker[aria-pressed=true]')).toContainText('pH 7.00');
  await expect(page.locator('.free-log li')).toHaveCount(5);
  await save(page); await page.reload();
  await expect(page.locator('.free-beaker[aria-pressed=true]')).toContainText('pH 7.00');
  await expect(page.locator('.free-log li')).toHaveCount(5);

  await page.goto('/biology?tab=builder');
  await page.getByRole('button', { name: '植物细胞失水', exact: true }).click();
  await expect(page.getByLabel('外液食盐浓度', { exact: true })).toHaveValue('5');
  await expect(page.locator('.free-hint')).toContainText(['原生质体收缩']);
  await page.getByLabel('物镜', { exact: true }).selectOption('40');
  await expect(page.getByLabel('显微镜视野')).toContainText('400 ×');
  await save(page); await page.reload();
  await expect(page.getByLabel('物镜', { exact: true })).toHaveValue('40');
  await expect(page.getByLabel('外液食盐浓度', { exact: true })).toHaveValue('5');

  await page.goto('/account'); await page.getByRole('button', { name: '退出登录', exact: true }).click();
  await register(page); await page.goto('/physics?tab=principle');
  await expect(page.locator('.free-circuit .free-movable')).toHaveCount(0);
  await expect(page.getByLabel('实验手记', { exact: true })).toHaveValue('');
  expect((await (await page.request.get('/api/science/workspaces/physics')).json()).workspace).toBeNull();
  expect(errors).toEqual([]);
});

test('三科预设全部可载入，手机四主题可用且导出真实方案', async ({ page }) => {
  test.setTimeout(90000);
  page.on('dialog', dialog => dialog.accept());
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width: 320, height: 740 });
  for (const subject of ['physics', 'chemistry', 'biology']) {
    await page.goto(`/${subject}?tab=${subject === 'biology' ? 'builder' : 'principle'}`);
    const buttons = page.locator('.free-presets button');
    const count = await buttons.count(); expect(count).toBe(subject === 'physics' ? 5 : subject === 'chemistry' ? 7 : 6);
    for (let i = 0; i < count; i++) {
      await buttons.nth(i).click();
      const replace = page.getByRole('button', { name: '替换当前台面', exact: true });
      if (await replace.isVisible()) await replace.click();
      await expect(page.locator('.free-bench-body')).not.toBeEmpty();
    }
    for (const style of ['tech', 'realistic']) for (const mode of ['light', 'dark']) {
      await page.getByLabel('视觉风格', { exact: true }).selectOption(style);
      await page.getByLabel('明暗模式', { exact: true }).selectOption(mode);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBeTruthy();
    }
    await page.screenshot({ path: `outputs/free-${subject}-320.png`, fullPage: true });
  }
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出方案 JSON', exact: true }).click();
  expect((await download).suggestedFilename()).toBe('sciverse-biology-lab.json');
  await page.setViewportSize({ width: 1440, height: 1000 }); await page.goto('/physics?tab=principle');
  await page.getByRole('button', { name: '并联电路', exact: true }).click();
  await page.screenshot({ path: 'outputs/free-physics-desktop.png', fullPage: true });
  expect(errors).toEqual([]);
});

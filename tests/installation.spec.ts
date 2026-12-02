import {test, expect} from '@playwright/test';

const installedKey = 'sciverse:installed:v1';
const config = {databasePath: 'test.db', temporaryDatabasePath: 'temporary.db', smtp: {enabled: false, host: '', port: 465, security: 'tls', username: '', from: ''}, sms: {enabled: false, endpoint: '', sign: '', templateId: ''}};

test.beforeEach(async ({page}) => {
  await page.route('**/api/**', route => route.fulfill({status: 401, json: {error: '请先登录'}}));
});

test('慢网络首次访问不显示安装向导，刷新直接进入已安装网站', async ({page}) => {
  let release!: () => void;
  const delayed = new Promise<void>(resolve => {release = resolve;});
  let requests = 0;
  await page.route('**/api/setup', async route => {requests++; await delayed; await route.fulfill({json: {installed: true}});});
  await page.goto('/');
  await expect(page.getByRole('status')).toHaveText('正在加载学习空间…');
  await expect(page.getByText('首次使用', {exact: true})).toHaveCount(0);
  expect(requests).toBe(1);
  release();
  await expect(page.getByRole('heading', {name: '选择今天的目的地'})).toBeVisible();
  await page.unroute('**/api/setup');
  let releaseRefresh!: () => void;
  const refreshPending = new Promise<void>(resolve => {releaseRefresh = resolve;});
  await page.route('**/api/setup', async route => {await refreshPending; await route.fulfill({json: {installed: true}});});
  await page.reload();
  await expect(page.getByRole('heading', {name: '选择今天的目的地'})).toBeVisible();
  await expect(page.locator('.installation-screen')).toHaveCount(0);
  releaseRefresh();
});

test('已安装网站在后台状态请求失败时仍能进入', async ({page}) => {
  await page.addInitScript(key => localStorage.setItem(key, 'true'), installedKey);
  await page.route('**/api/setup', route => route.fulfill({status: 503, json: {error: '服务暂时不可用'}}));
  await page.goto('/');
  await expect(page.getByRole('heading', {name: '选择今天的目的地'})).toBeVisible();
  await expect(page.locator('.installation-screen')).toHaveCount(0);
});

test('服务器确实未安装时显示向导，并清除旧安装提示', async ({page}) => {
  await page.addInitScript(key => localStorage.setItem(key, 'true'), installedKey);
  await page.route('**/api/setup', route => route.fulfill({json: {installed: false, setupToken: 'test-only', config}}));
  await page.goto('/');
  await expect(page.getByRole('heading', {name: '配置你的学习空间'})).toBeVisible();
  await expect(page.getByLabel('管理员用户名')).toBeVisible();
  expect(await page.evaluate(key => localStorage.getItem(key), installedKey)).toBeNull();
});

test('未知安装状态遇到网络错误不会误入安装向导，支持重试', async ({page}) => {
  await page.route('**/api/setup', route => route.fulfill({status: 503, json: {error: '连接失败'}}));
  await page.goto('/');
  await expect(page.getByRole('heading', {name: '暂时无法连接网站'})).toBeVisible();
  await expect(page.getByLabel('管理员用户名')).toHaveCount(0);
  await page.route('**/api/setup', route => route.fulfill({json: {installed: true}}));
  await page.getByRole('button', {name: '重试连接'}).click();
  await expect(page.getByRole('heading', {name: '选择今天的目的地'})).toBeVisible();
});

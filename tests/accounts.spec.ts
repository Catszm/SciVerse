import { test, expect } from "@playwright/test";

test("注册、刷新、主题恢复、退出和另一用户隔离", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const name = `测试${Date.now()}`;
  await page.goto("/account");
  await page.getByRole("button", { name: "注册账号", exact: true }).click();
  await page.getByLabel("用户名", { exact: true }).fill(name);
  await page
    .getByLabel("邮箱", { exact: true })
    .fill(`student${Date.now()}@example.com`);
  await page.getByLabel("密码", { exact: true }).fill("TestPassword123");
  await page.getByLabel("确认密码", { exact: true }).fill("TestPassword123");
  await page.getByLabel("所在年级").selectOption("8");
  await page.getByRole("button", { name: "注册并登录" }).click();
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  await page.getByLabel("年级设置").selectOption("9");
  await expect(page.getByLabel("年级设置")).toHaveValue("9");
  await page.getByLabel("视觉风格").selectOption("realistic");
  await page.getByLabel("明暗模式").selectOption("dark");
  await expect
    .poll(async () => {
      const r = await page.request.get("/api/auth/me");
      return (await r.json()).account.settings.themeMode;
    })
    .toBe("dark");
  await page
    .getByRole("navigation", { name: "主导航", exact: true })
    .getByRole("link", { name: "数学挑战岛" })
    .click();
  await expect(
    page.getByRole("heading", { name: "数学挑战岛", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "个人中心", exact: true }).click();
  await expect(page.locator(".account-stats")).toContainText("1 / 5");
  await page.getByRole("button", { name: "退出登录" }).click();
  await expect(
    page.getByRole("button", { name: "登录", exact: true }).first(),
  ).toBeVisible();
  expect((await page.request.get("/api/auth/me")).status()).toBe(401);
  await page.getByLabel("用户名或邮箱").fill(name);
  await page.getByLabel("密码", { exact: true }).fill("TestPassword123");
  await page.locator("button[type=submit]").click();
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(page.getByLabel("视觉风格")).toHaveValue("realistic");
  await expect(page.getByLabel("明暗模式")).toHaveValue("dark");
  await expect(page.getByLabel("年级设置")).toHaveValue("9");
  await page.screenshot({
    path: "outputs/phase2-account-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("button", { name: "退出登录" })).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "outputs/phase2-account-mobile.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "退出登录" }).click();
  await page.getByRole("button", { name: "注册账号", exact: true }).click();
  await page.getByLabel("用户名", { exact: true }).fill(`${name}乙`);
  await page
    .getByLabel("邮箱", { exact: true })
    .fill(`studentb${Date.now()}@example.com`);
  await page.getByLabel("密码", { exact: true }).fill("TestPassword123");
  await page.getByLabel("确认密码", { exact: true }).fill("TestPassword123");
  await page.getByRole("button", { name: "注册并登录" }).click();
  await expect(page.locator(".account-stats")).toContainText("0 / 5");
  await expect(page.getByLabel("明暗模式")).toHaveValue("light");
  await page.getByRole("button", { name: "退出登录" }).click();
  expect(errors).toEqual([]);
});

test("注册校验、手机登录页及四种主题布局", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/account");
  await expect(page.getByLabel("用户名或邮箱")).toBeVisible();
  const initialBox = (await page.locator(".simple-panel").boundingBox())!;
  for (const style of ["tech", "realistic"])
    for (const mode of ["light", "dark"]) {
      await page.getByLabel("视觉风格").selectOption(style);
      await page.getByLabel("明暗模式").selectOption(mode);
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth,
        ),
      ).toBe(true);
      const box = (await page.locator(".simple-panel").boundingBox())!;
      for (const dimension of ["x", "y", "width", "height"] as const) {
        expect(box[dimension]).toBeCloseTo(initialBox[dimension], 2);
      }
    }
  await page.getByRole("button", { name: "注册账号", exact: true }).click();
  await page.getByLabel("用户名", { exact: true }).fill(`校验${Date.now()}`);
  await page.getByLabel("邮箱", { exact: true }).fill("validation@example.com");
  await page.getByLabel("密码", { exact: true }).fill("TestPassword123");
  await page.getByLabel("确认密码", { exact: true }).fill("TestPassword456");
  await page.getByRole("button", { name: "注册并登录" }).click();
  await expect(page.getByRole("status")).toContainText("两次输入的密码不一致");
});

import { test, expect } from "@playwright/test";

test("教材照片词表：整册、单元、短语词形、专名、分页、手机与四主题", async ({page}) => {
  const errors: string[] = []; page.on("pageerror", e => errors.push(e.message));
  await page.goto("/english?tab=textbooks");
  const library = page.getByRole("region", {name: "教材词表", exact: true});
  await expect(library).toContainText("555 个词目");
  await expect(library).toContainText("521 个单词及短语 · 34 个专名 · 8 个单元");
  await expect(library).toContainText("册次已由用户确认");
  await expect(page.locator(".textbook-entry")).toHaveCount(30);
  await library.getByRole("button", {name:"下一页", exact:true}).click();
  await expect(library.getByRole("navigation", {name:"教材词表分页"})).toContainText("第 2 / 19 页");
  await page.getByLabel("搜索教材词目").fill("mm");
  await page.getByLabel("教材单元").selectOption("2");
  await expect(page.locator(".textbook-entry")).toHaveCount(2); // mm and community both match
  const mm = page.locator(".textbook-entry").filter({has:page.getByRole("heading", {name:"mm",exact:true})});
  await expect(mm).toContainText("同意");
  await page.getByLabel("教材单元").selectOption("3");
  await expect(mm).toContainText("毫米");
  await page.getByLabel("教材单元").selectOption("5");
  await page.getByLabel("搜索教材词目").fill("wives");
  await expect(page.locator(".textbook-entry")).toHaveCount(1);
  await expect(page.locator(".textbook-entry")).toContainText("wife");
  await expect(page.locator(".textbook-entry")).toContainText("课文 p.49 · 词表 p.118");
  await page.getByLabel("搜索教材词目").fill("绝对没有这个词");
  await expect(library).toContainText("没有匹配词目");
  await page.getByLabel("搜索教材词目").fill("");
  await page.getByLabel("教材单元").selectOption("all");
  await page.getByLabel("词目类型").selectOption("proper");
  await expect(library).toContainText("找到 34 个词目");
  await page.getByLabel("词目类型").selectOption("vocabulary");
  await page.getByLabel("搜索教材词目").fill("ancient");
  await library.getByRole("button", {name:"朗读 ancient",exact:true}).click();
  await expect(library.getByRole("button",{name:"播放单词发音",exact:true})).toBeVisible();
  await page.setViewportSize({width:320,height:844});
  for (const style of ["tech","realistic"]) for (const mode of ["light","dark"]) {
    await page.getByLabel("视觉风格").selectOption(style); await page.getByLabel("明暗模式").selectOption(mode);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  }
  await page.getByLabel("视觉风格").selectOption("tech"); await page.getByLabel("明暗模式").selectOption("light");
  await page.screenshot({path:"outputs/phase3-textbook-320.png",fullPage:true});
  await page.setViewportSize({width:1440,height:1000});
  await page.getByLabel("搜索教材词目").fill(""); await page.getByLabel("教材单元").selectOption("8");
  await page.screenshot({path:"outputs/phase3-textbook-desktop.png",fullPage:true});
  await page.screenshot({path:"outputs/phase3-textbook-desktop-viewport.png"});
  await page.reload(); await expect(library).toContainText("555 个词目");
  await library.getByText("七至九年级收录进度", {exact:true}).click();
  await expect(library).toContainText("九年级下册：待取得并核对原书词表");
  expect(errors).toEqual([]);
});

import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { Book } from "../src/english/TextbookLibrary";
import { isQuizAnswerCorrect, makeQuestions } from "../src/english/quiz";
const book = (JSON.parse(readFileSync("server/data/pep-2024-g8-upper.json", "utf8")) as {books: Book[]}).books[0];
test("相同释义接受教材中的另一正确英文，不把 scenery 误判为错词", () => {
  const entry = book.entries.find(e => e.spelling === "landscape")!;
  const [question] = makeQuestions([entry], book.entries, "spelling", 1);
  expect(isQuizAnswerCorrect(question, "  SCENERY  ", book.entries)).toBe(true);
  expect(isQuizAnswerCorrect(question, "landscape", book.entries)).toBe(true);
  expect(isQuizAnswerCorrect(question, "apple", book.entries)).toBe(false);
});
async function expectedAnswer(page: Page) {
  const prompt = await page.locator(".quiz-prompt").innerText();
  const isMeaning = await page.getByRole("heading", {name:"选出正确的中文释义", exact:true}).isVisible();
  const entry = book.entries.find(e => e.kind === "vocabulary" && (isMeaning ? e.spelling === prompt : e.meaningZh === prompt));
  expect(entry).toBeTruthy();
  return isMeaning ? entry!.meaningZh : entry!.spelling;
}
async function fillCorrect(page: Page) {
  const expected = await expectedAnswer(page);
  if (await page.getByLabel("英文答案", {exact:true}).isVisible()) await page.getByLabel("英文答案", {exact:true}).fill(`  ${expected.toUpperCase()}  `);
  else {
    const radios = page.getByRole("radio");
    const values = await radios.evaluateAll(nodes => nodes.map(n => (n as HTMLInputElement).value));
    await radios.nth(values.indexOf(expected)).check();
  }
}
test("教材答题：三种题型、判分、重复提交保护、错词持久化与重练", async ({page}) => {
  const errors: string[] = []; page.on("pageerror", e => errors.push(e.message));
  await page.goto("/english");
  await expect(page.getByRole("button", {name:"答题练习",exact:true})).toHaveAttribute("aria-pressed","true");
  await expect(page.locator(".quiz-stats")).toContainText("521");
  await page.getByLabel("练习单元").selectOption("1");
  await page.getByLabel("每次题数").selectOption("5");
  await page.getByRole("button", {name:"开始答题",exact:true}).click();
  const seen = new Set<string>();
  for (let i=0; i<5; i++) {
    const prompt = await page.locator(".quiz-prompt").innerText(); expect(seen.has(prompt)).toBe(false); seen.add(prompt);
    if (i===0) {
      const correct = await expectedAnswer(page);
      const radios=page.getByRole("radio"); const values=await radios.evaluateAll(nodes=>nodes.map(n=>(n as HTMLInputElement).value));
      await radios.nth(values.findIndex(v=>v!==correct)).check();
    } else await fillCorrect(page);
    await page.getByRole("button", {name:"提交答案",exact:true}).click();
    await expect(page.locator(".quiz-feedback")).toContainText("课文 p.");
    await expect(page.getByRole("button",{name:"提交答案",exact:true})).toHaveCount(0);
    if (i<4) await page.getByRole("button",{name:"下一题",exact:true}).click();
    else await page.getByRole("button",{name:"查看本轮结果",exact:true}).click();
  }
  await expect(page.locator(".quiz-score")).toContainText("4 / 5");
  await expect(page.locator(".quiz-result")).toContainText("正确率 80%");
  await page.reload();
  await expect(page.getByRole("button",{name:"错题重练（1）",exact:true})).toBeEnabled();
  await expect(page.locator(".quiz-stats")).toContainText("80%");
  await page.getByLabel("练习题型").selectOption("spelling");
  await page.getByRole("button",{name:"错题重练（1）",exact:true}).click();
  await expect(page.locator(".quiz-question-top")).toContainText("第 1 / 1 题");
  await fillCorrect(page); await page.getByRole("button",{name:"提交答案",exact:true}).click();
  await expect(page.locator(".quiz-feedback")).toContainText("答对了");
  await page.getByRole("button",{name:"查看本轮结果",exact:true}).click();
  await expect(page.getByRole("button",{name:"错题重练（0）",exact:true})).toBeDisabled();
  await page.getByRole("button",{name:"再练一轮",exact:true}).click();
  await expect(page.locator(".quiz-question")).toBeVisible();
  expect(errors).toEqual([]);
});
test("答题可用性：手机四主题、键盘、题库失败重试和全单元范围", async ({page}) => {
  await page.route("**/api/english/textbooks", route => route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({error:"题库暂不可用"})}));
  await page.goto("/english?tab=quiz");
  await expect(page.getByRole("alert")).toContainText("题库暂不可用");
  await page.unroute("**/api/english/textbooks");
  await page.getByRole("button",{name:"重试题库",exact:true}).click();
  await page.getByLabel("练习单元").selectOption("8");
  await page.getByLabel("练习题型").selectOption("reverse");
  await page.getByLabel("每次题数").selectOption("all");
  await page.getByRole("button",{name:"开始答题",exact:true}).click();
  const total=book.entries.filter(e=>e.unit===8&&e.kind==="vocabulary").length;
  await expect(page.locator(".quiz-question-top")).toContainText(`第 1 / ${total} 题`);
  await page.setViewportSize({width:320,height:844});
  for(const style of ["tech","realistic"]) for(const mode of ["light","dark"]) {
    await page.getByLabel("视觉风格").selectOption(style); await page.getByLabel("明暗模式").selectOption(mode);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth)).toBe(true);
  }
  await fillCorrect(page);
  await page.getByRole("button",{name:"提交答案",exact:true}).focus(); await page.keyboard.press("Enter");
  await expect(page.locator(".quiz-feedback")).toContainText("答对了");
  await page.screenshot({path:"outputs/english-quiz-mobile.png",fullPage:true});
  await page.setViewportSize({width:1440,height:1000});
  await page.getByRole("button",{name:"结束本轮",exact:true}).click();
  await page.getByLabel("明暗模式").selectOption("light");
  await page.screenshot({path:"outputs/english-quiz-desktop.png",fullPage:true});
});

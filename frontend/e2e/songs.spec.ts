import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { signIn, signOut, signUp, uniqueName } from "./auth";

const source = readFileSync("../docs/c-am.atex", "utf8");
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function compose(
  page: Page,
  modules = ["动态指板", "六线谱", "和弦跟练", "节拍器"],
) {
  for (const name of modules) {
    await page
      .getByRole("button", {
        name: /^(添加第一个练习组件|在第 \d+ 个位置添加组件)$/,
      })
      .last()
      .click();
    await page
      .getByRole("dialog")
      .locator("button")
      .filter({ has: page.locator("strong", { hasText: name }) })
      .click();
  }
}
test("paste, reject invalid shapes and bars, import, persist, reopen and switch", async ({
  page,
}) => {
  await signUp(page);
  await expect(page.locator(".board")).toHaveCount(0);
  await expect(page.getByText("今天想弹哪首歌？")).toBeVisible();
  await button(page, "导入编曲").click();
  const edit = page.getByLabel("alphaTex 乐谱");
  const validate = button(page, "校验并预览");
  for (const [text, message] of [
    [source.replace("3.5", "3.7"), "语法"],
    [source.replace("3.5", "1.5"), "5 弦 1 品"],
    [source.replace("0.1 |", "|"), "实际为 3.5 拍"],
    [source.replace('ch "C"', 'ch "F"'), "定义 F"],
  ]) {
    await edit.fill(text);
    await validate.click();
    await expect(page.getByRole("alert")).toContainText(message);
  }
  await edit.fill(source);
  await validate.click();
  await expect(page.locator(".preview")).toContainText("2 小节");
  await expect(page.locator(".preview")).toContainText("无歌词");
  await button(page, "保存并选用").click();
  await expect(page.locator("h1")).toHaveText("C 转 Am");
  await expect(page.locator(".quick-list .picker-lyrics")).toHaveCount(0);
  await expect(page.locator("[data-block]")).toHaveCount(0);
  await compose(page, ["六线谱", "练习手记"]);
  await page.getByLabel("练习手记", { exact: true }).fill("这首歌的记录");
  await page.reload();
  await button(page, "继续练习 · C 转 Am").click();
  await expect(page.locator(".measure")).toHaveCount(2);
  await expect(page.locator(".is-note button.tab-hit")).toHaveAttribute(
    "aria-label",
    /5 弦 3 品/,
  );
  await button(page, "下一小节").click();
  await expect(page.locator(".is-note button.tab-hit")).toHaveAttribute(
    "aria-label",
    /5 弦 0 品/,
  );
  await button(page, "换歌").click();
  await page.locator(".entry button").first().click();
  await expect(page.locator("h1")).toHaveText("晴空漫步");
  await expect(page.locator("[data-block]")).toHaveCount(0);
  await compose(page, ["六线谱"]);
  await expect(page.locator(".measure")).toHaveCount(8);
  await button(page, "换歌").click();
  await page.locator(".entry button").filter({ hasText: "C 转 Am" }).click();
  await expect(page.getByLabel("练习手记", { exact: true })).toHaveValue(
    "这首歌的记录",
  );
  await expect(page.locator(".measure")).toHaveCount(2);
});
test("audio, tab, practice and section loop stay together", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    const orig = AudioBufferSourceNode.prototype.start;
    (window as any).plucks = 0;
    AudioBufferSourceNode.prototype.start = function (...args) {
      (window as any).plucks++;
      return orig.apply(this, args);
    };
  });
  await page.goto("/");
  await button(page, "选择示例曲").click();
  await compose(page);
  await button(page, "换歌").click();
  await page.locator(".entry button").first().click();
  await button(page, "跟练 C").click();
  await expect(page.locator(".measure")).toHaveCount(1);
  await button(page, "回到歌曲").click();
  await page.getByLabel("节拍速度").fill("200");
  await button(page, "选段循环").click();
  await page.locator(".measure").nth(1).locator(".tab-hit").first().click();
  await page.locator(".measure").nth(1).locator(".tab-hit").last().click();
  await button(page, "播放跟练").click();
  await expect
    .poll(() => page.evaluate(() => (window as any).plucks))
    .toBeGreaterThan(9);
  await button(page, "暂停跟练").click();
  await expect(page.locator(".measure.now .bar-no")).toHaveText("02");
  await expect(page.locator(".neck-top b")).toHaveText("Am");
  await page.locator(".measure").nth(2).locator(".tab-hit").nth(2).click();
  await expect(page.locator(".is-note .tab-hit")).toHaveAttribute(
    "aria-label",
    /第 3 小节第 3 组/,
  );
  await page.locator(".measure").nth(2).locator(".tab-chord").click();
  await expect(page.locator(".modes")).toHaveCount(0);
  await expect(page.locator(".mode-how")).toHaveCount(0);
  await expect(page.locator(".mode-preview")).toHaveCount(0);
  await expect(page.locator(".finger-tip")).toHaveCount(0);
  await expect(page.locator(".block-drill .switch")).toHaveCount(0);
  await expect(page.locator(".block-drill").getByRole("button", { name: "试听" })).toHaveCount(0);
  await expect(page.locator(".block-drill .shape-list")).toBeVisible();
  const drillLayout = await page.locator(".block-drill .lesson").evaluate((el) => {
    const diagram = el.querySelector(".diagram")!.getBoundingClientRect();
    const shapes = el.querySelector(".shape-list")!.getBoundingClientRect();
    return { diagramRight: diagram.right, shapesLeft: shapes.left };
  });
  expect(drillLayout.shapesLeft).toBeGreaterThan(drillLayout.diagramRight);
  await button(page, "跟练 Em").click();
  await expect(page.locator(".measure")).toHaveCount(1);
  await expect(button(page, "暂停跟练")).toBeVisible();
  await button(page, "回到歌曲").click();
  await expect(page.locator(".measure.now .bar-no")).toHaveText("03");
  await page.getByLabel("独立拍号").selectOption("3");
  await button(page, "单练").click();
  await expect(page.locator(".pulses .lit")).toHaveCount(1);
  await button(page, "停止").click();
  await expect(page.locator(".measure.now .bar-no")).toHaveText("03");
  expect(errors).toEqual([]);
});
test("mobile practice, count-in and layout", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await button(page, "选择示例曲").click();
  await compose(page, ["动态指板", "六线谱", "节拍器"]);
  await expect(page.locator(".neck-row")).toHaveCount(6);
  await button(page, "下一小节").click();
  await expect
    .poll(() => page.locator(".measures").evaluate((el) => el.scrollTop))
    .toBeGreaterThan(160);
  await button(page, "上一小节").click();
  await page.getByLabel("预备四拍").check();
  await page.getByLabel("播放倍速").selectOption("108");
  await button(page, "播放跟练").click();
  await expect(page.locator(".pre")).toHaveText("4");
  await expect(page.locator(".pre")).toHaveCount(0);
  await expect
    .poll(() => page.locator(".is-note .tab-hit").getAttribute("aria-label"), {
      intervals: [40],
    })
    .toMatch(/第 1 小节第 2 组/);
  await button(page, "暂停跟练").click();
  await button(page, "删除动态指板").click();
  await page.reload();
  await button(page, "选择示例曲").click();
  await expect(button(page, "播放跟练")).toBeVisible();
  await expect(page.locator(".neck")).toHaveCount(0);
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
});

test("local audio follows the player, mute, seek and speed", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const Original = window.Audio;
    window.Audio = class extends Original {
      constructor(url?: string) {
        super(url);
        (window as any).voice = this;
      }
    };
  });
  const wav = Buffer.alloc(44 + 8000 * 15, 128);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(8000, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(wav.length - 44, 40);
  await page.goto("/");
  await button(page, "选择示例曲").click();
  await compose(page, ["动态指板"]);
  await button(page, "人声").click();
  await page
    .getByLabel("人声音轨")
    .setInputFiles({ name: "test.wav", mimeType: "audio/wav", buffer: wav });
  await page.keyboard.press("Escape");
  await page.getByLabel("播放倍速").selectOption("54");
  await button(page, "播放跟练").click();
  await expect
    .poll(() => page.evaluate(() => (window as any).voice.currentTime))
    .toBeGreaterThan(0.1);
  expect(await page.evaluate(() => (window as any).voice.playbackRate)).toBe(
    0.75,
  );
  await button(page, "下一小节").click();
  await expect
    .poll(() => page.evaluate(() => (window as any).voice.currentTime))
    .toBeGreaterThan(3);
  await button(page, "人声").click();
  await expect
    .poll(() => page.evaluate(() => (window as any).voice.paused))
    .toBe(true);
  await button(page, "人声").click();
  await expect
    .poll(() => page.evaluate(() => (window as any).voice.paused))
    .toBe(false);
  await button(page, "暂停跟练").click();
  await expect
    .poll(() => page.evaluate(() => (window as any).voice.paused))
    .toBe(true);
});

test("file import, 6/8, lyrics, down and up strokes and one-shot ending", async ({
  page,
}) => {
  await signUp(page);
  await button(page, "导入编曲").click();
  const score = String.raw`\title "六八拍测试"
\tempo 100
\chord "C" 0 1 0 2 3 x
.
\ts 6 8
:8 (3.5 2.4 0.3 1.2 0.1){ch "C" bd txt "阳光"} 0.3 1.2 (1.2 0.1){bu} 1.2 0.3`;
  await page.locator('[type="file"]').setInputFiles({
    name: "test.atex",
    mimeType: "text/plain",
    buffer: Buffer.from(score),
  });
  await button(page, "校验并预览").click();
  await button(page, "保存并选用").click();
  await expect(page.locator("h1")).toHaveText("六八拍测试");
  await compose(page, ["动态指板", "六线谱", "歌词跟练"]);
  await expect(page.getByLabel("播放倍速")).toHaveValue("200");
  await expect(page.locator(".lyric")).toHaveText("阳光");
  await expect(page.locator(".sing-cue span")).toHaveText("阳光");
  await expect(page.locator(".sweep")).toHaveText("↓");
  await page.locator(".tab-hit").nth(3).click();
  await expect(page.locator(".sweep")).toHaveText("↑");
  await button(page, "播放跟练").click();
  await expect(button(page, "暂停跟练")).toBeVisible();
  await expect(button(page, "播放跟练")).toBeVisible();
  await expect(page.getByLabel("播放位置")).toHaveValue("6");
});

test("one song-first board even on the old link, mixed modules, recovery and removal", async ({
  page,
}) => {
  await page.goto("/?free");
  await page.evaluate(() => localStorage.setItem("yixian.layout", "[0,1,2,3]"));
  await expect(page.locator(".board")).toHaveCount(0);
  await expect(button(page, "添加组件")).toHaveCount(0);
  await page.getByRole("button", { name: /晴空漫步/ }).click();
  await expect(page.locator(".board")).toHaveCount(1);
  await expect(page.locator("[data-block]")).toHaveCount(0);
  await page.locator(".quick-list").getByText("动态指板").click();
  await compose(page, ["练习手记", "动态指板"]);
  await expect(button(page, "播放跟练")).toHaveCount(1);
  await expect(page.locator(".neck")).toHaveCount(2);
  await button(page, "在第 2 个位置添加组件").click();
  await page.getByRole("dialog").getByText("六线谱", { exact: true }).click();
  const kinds = () =>
    page
      .locator("[data-block]")
      .evaluateAll((els) => els.map((e) => e.getAttribute("data-block")));
  expect(await kinds()).toEqual(["neck", "tab", "notes", "neck"]);
  await page.locator(".block-tab .drag-handle").focus();
  for (const k of ["Space", "ArrowUp", "Space"]) {
    await page.keyboard.press(k);
    await page.waitForTimeout(400);
  }
  expect(await kinds()).toEqual(["tab", "neck", "notes", "neck"]);
  await page.reload();
  await expect(page.locator(".board")).toHaveCount(0);
  await button(page, "选择示例曲").click();
  await expect(page.locator("[data-block]")).toHaveCount(4);
  expect(await kinds()).toEqual(["tab", "neck", "notes", "neck"]);
  for (const label of ["六线谱", "动态指板", "练习手记", "动态指板"])
    await button(page, "删除" + label)
      .first()
      .click();
  await expect(button(page, "添加第一个练习组件")).toBeVisible();
  await expect(button(page, "播放跟练")).toHaveCount(0);
});
test("starting chord practice keeps the current view", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await button(page, "选择示例曲").click();
  await compose(page);
  const train = button(page, "跟练 C");
  await train.scrollIntoViewIfNeeded();
  const view = () =>
    train.evaluate((el) => {
      const block = el.closest("[data-block=drill]")!;
      return {
        y: window.scrollY,
        top: block.getBoundingClientRect().top,
        btn: el.getBoundingClientRect().top,
      };
    });
  const before = await view();
  expect(before.y).toBeGreaterThan(200);
  await train.click();
  await expect(button(page, "回到歌曲")).toBeVisible();
  await expect(button(page, "暂停跟练")).toBeVisible();
  await expect(page.locator("[data-block=drill]")).toBeInViewport();
  const after = await view();
  expect(Math.abs(after.top - before.top)).toBeLessThan(8);
  expect(Math.abs(after.btn - before.btn)).toBeLessThan(8);
  await button(page, "回到歌曲").evaluate((el: HTMLButtonElement) => el.click());
  await expect(button(page, "播放跟练")).toBeVisible();
  const back = await view();
  expect(Math.abs(back.top - after.top)).toBeLessThan(8);
  expect(Math.abs(back.btn - after.btn)).toBeLessThan(8);
});
test("guest import asks for login and uploaded songs stay isolated", async ({
  page,
}) => {
  await page.goto("/");
  await button(page, "导入编曲").click();
  await expect(page.getByRole("dialog")).toContainText("登录后可以保存");
  await page.keyboard.press("Escape");
  const first = await signUp(page);
  await button(page, "导入编曲").click();
  await page.getByLabel("alphaTex 乐谱").fill(source);
  await button(page, "校验并预览").click();
  await button(page, "保存并选用").click();
  await expect(page.locator("h1")).toHaveText("C 转 Am");
  await signOut(page);
  await expect(page.getByRole("button", { name: /C 转 Am/ })).toHaveCount(0);
  await expect(page.getByText("今天想弹哪首歌？")).toBeVisible();
  const second = uniqueName("v");
  await page.getByRole("button", { name: "登录", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "注册账号" }).click();
  await dialog.getByLabel("用户名").fill(second);
  await dialog.getByLabel("密码").fill("secret1");
  await dialog.getByRole("button", { name: "注册并登录" }).click();
  await expect(page.getByRole("button", {name: "用户菜单 · " + second})).toBeVisible();
  await expect(page.getByRole("button", { name: /C 转 Am/ })).toHaveCount(0);
  await signOut(page);
  await signIn(page, first);
  await expect(
    page.getByRole("button", { name: "C 转 Am", exact: true }),
  ).toBeVisible();
});

test("embedded lyrics can drive the song, follow TAB, loop and restore after drills", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/");
  await button(page, "选择示例曲").click();
  await button(page, "歌词跟练").click();
  const current = page.locator('.sing-cue[aria-current="time"] span');
  await expect(current).toHaveText("风");
  await expect(button(page, "播放跟练")).toBeVisible();
  await page.locator(".sing-cue").getByText("脚").click();
  await expect(page.getByLabel("播放位置")).toHaveValue("9.5");
  await expect(current).toHaveText("脚");
  await expect(page.locator(".sing-line[aria-current] b").first()).toHaveText(
    "Em",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.reload();
  await button(page, "选择示例曲").click();
  await expect(current).toHaveText("风");
  await page.setViewportSize({ width: 1100, height: 850 });
  await compose(page, ["六线谱", "和弦跟练", "动态指板"]);
  const measure = (i: number) =>
    page.locator(".measure").nth(i).locator(".tab-hit");
  await measure(3).first().click();
  await expect(page.locator(".lyric")).toBeEmpty();
  await expect(page.locator(".sing-line[aria-current]")).toContainText(
    "间奏 · 还有 4 拍开唱",
  );
  await button(page, "选段循环").click();
  await measure(1).first().click();
  await measure(1).last().click();
  await expect(current).toHaveText("树");
  await page.getByLabel("播放倍速").selectOption("108");
  await expect(page.locator(".lyric [aria-current]")).toHaveText("树");
  await button(page, "播放跟练").click();
  await expect(current).toHaveText("跑");
  await expect(current).toHaveText("树");
  await button(page, "暂停跟练").click();
  await page.locator(".sing-cue").getByText("路").click();
  await expect(page.getByLabel("播放位置")).toHaveValue("21");
  await expect(button(page, "整曲循环")).toBeEnabled();
  await expect(page.locator(".is-note .tab-hit")).toHaveAttribute(
    "aria-label",
    /第 6 小节第 2 组/,
  );
  await button(page, "跟练 C").click();
  await expect(page.locator(".lyrics-paused")).toBeVisible();
  await button(page, "回到歌曲").click();
  await expect(current).toHaveText("路");
});

test("alphaTex lyrics take precedence over annotations and follow chord changes", async ({
  page,
}) => {
  await signUp(page);
  await button(page, "导入编曲").click();
  const text = source
    .replace('ch "C"', 'ch "C" txt "前奏"')
    .replace('ch "Am"', 'ch "Am" lyrics "夜色"')
    .replace(
      "1.2 2.3 1.2 0.1",
      '1.2{lyrics "渐"} 2.3 1.2{ch "C" lyrics "深"} 0.1',
    );
  await page.getByLabel("alphaTex 乐谱").fill(text);
  await button(page, "校验并预览").click();
  await expect(page.locator(".preview")).toContainText("含同步歌词");
  await button(page, "保存并选用").click();
  await compose(page, ["歌词跟练"]);
  await expect(page.locator(".sing-rest")).toContainText(
    "前奏 · 还有 4 拍开唱",
  );
  await expect(page.locator(".sing-cue span")).toHaveText(["夜色", "渐", "深"]);
  await expect(page.locator(".sing-cue b")).toHaveText(["Am", "", "C"]);
  await page.locator(".sing-cue").getByText("深").click();
  await expect(page.getByLabel("播放位置")).toHaveValue("7");
});

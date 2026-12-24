import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { signUp } from "./auth";

test("AI Agent copies, imports, persists and resets the upload code", async ({
  page,
}) => {
  await page.addInitScript(() => {
    let copied = "";
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text: string) => {
          copied = text;
        },
        readText: async () => copied,
      },
    });
  });
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const open = async () => {
    await page.locator(".avatar").click();
    await button("AI Agent").click();
    await expect(page.getByRole("dialog")).toHaveAccessibleName("AI Agent");
  };
  await signUp(page);
  await open();
  await button("一键复制").click();
  const prompt = await clipboard();
  const token = prompt.match(/验证码 (kama_\w+)/)![1];
  const url = new URL("/api/mcp", page.url()).href;
  expect(prompt).toContain(".atex");
  for (const part of [
    url,
    "validate_arrangement",
    "import_arrangement",
    "source",
    "lyrics",
  ])
    expect(prompt).toContain(part);
  const call = (source: string) =>
    page.request.post(url, {
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/json, text/event-stream",
      },
      data: {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "import_arrangement", arguments: { source } },
      },
    });
  const source = readFileSync("../docs/c-am.atex", "utf8")
    .replace("C 转 Am", "AI 小夜曲")
    .replace('ch "C"', 'ch "C" lyrics "风"');
  const result = await call(source);
  expect(result.status()).toBe(200);
  expect((await result.json()).result.structuredContent.status).toBe(
    "imported",
  );
  await button("关闭").click();
  await button("AI 小夜曲").click();
  await expect(page.locator("h1")).toHaveText("AI 小夜曲");
  await button("歌词跟练").click();
  await expect(page.locator(".sing-cue span").first()).toHaveText("风");
  await page.setViewportSize({ width: 320, height: 720 });
  await open();
  await button("一键复制").click();
  expect(await clipboard()).toBe(prompt);
  expect(
    await page
      .getByRole("dialog")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  page.once("dialog", (d) => d.accept());
  await button("重置验证码").click();
  await button("一键复制").click();
  expect(await clipboard()).not.toContain(token);
  expect((await call(source)).status()).toBe(401);
});

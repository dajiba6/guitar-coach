import { expect, test } from "@playwright/test";
import { signUp, signOut, signIn } from "./auth";

test("signed-in library recovers from a transient 401 without a login prompt", async ({
  page,
}) => {
  await page.route(
    "**/api/songs",
    (route) =>
      route.fulfill({
        status: 401,
        json: { error: "请先登录" },
      }),
    { times: 1 },
  );
  await signUp(page);
  await expect(page.locator(".song-picker [role=alert]")).toHaveCount(0, {
    timeout: 1200,
  });
  await expect(page.getByText("请先登录")).toHaveCount(0);
  await page.getByRole("button", { name: "选择示例曲" }).click();
  await expect(page.locator(".board")).toBeVisible();
});

test("login still works when localhost already has unrelated cookies", async ({
  page,
  context,
}) => {
  await context.addCookies([
    {
      name: "synthetic_unrelated_cookie",
      value: "synthetic-test-only",
      url: "http://127.0.0.1:5176/",
    },
  ]);
  const username = await signUp(page);
  await expect(
    page.getByRole("button", { name: "用户菜单 · " + username }),
  ).toBeVisible();
  await signOut(page);
  await signIn(page, username);
});

test("expired session returns to guest instead of showing a stale account", async ({
  page,
  context,
}) => {
  await signUp(page);
  await expect(page.getByRole("button", { name: "选择示例曲" })).toBeEnabled();
  await context.clearCookies();
  await page.getByRole("button", { name: "选择示例曲" }).click();
  await expect(
    page.getByRole("button", { name: "登录", exact: true }),
  ).toBeVisible({ timeout: 1300 });
  await expect(page.getByText("请先登录")).toHaveCount(0);
});

test("avatar, visible song time, profile and account isolation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  const username = await signUp(page);
  const menu = page.getByRole("button", { name: /用户菜单/ });
  const view = page.getByRole("button", { name: "个人信息" });
  await expect(page.getByRole("button", { name: "退出" })).toHaveCount(0);
  await menu.click();
  await expect(page.locator(".account-name")).toHaveText(username);
  await page.keyboard.press("Escape");
  await expect(view).toHaveCount(0);
  await menu.click();
  await view.click();
  await expect(page.locator(".profile-stats strong")).toHaveText([
    "0 秒",
    "0 秒",
  ]);
  await page.getByRole("button", { name: "关闭" }).click();
  await page.getByRole("button", { name: "选择示例曲" }).click();
  await expect(page.locator(".board")).toBeVisible();
  await page.waitForTimeout(1200);
  const saved = page.waitForResponse(
    (r) => r.url().endsWith("/api/practice") && r.request().method() === "POST",
  );
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      value: true,
      configurable: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect((await saved).ok()).toBeTruthy();
  const before = await (await page.request.get("/api/practice")).json();
  await page.getByRole("button", { name: "排行榜" }).click();
  await expect(page.locator(".ranking [aria-current=true]")).toContainText(
    username,
  );
  await page.keyboard.press("Escape");
  expect(before.longest).toBeGreaterThanOrEqual(1);
  await page.waitForTimeout(1100);
  await menu.click();
  await view.click();
  await expect(page.locator(".heat-key span")).toHaveText(
    "今天 · " + before.longest + " 秒",
  );
  await expect(page.locator(".heatmap h3")).toContainText("练习了 1 天");
  await expect(page.locator(".heat-grid button[data-level='1']")).toHaveCount(
    1,
  );
  await page.locator(".heat-grid button").first().click();
  await expect(page.locator(".heat-key span")).toContainText("0 秒");
  expect(
    await page
      .getByRole("dialog")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await signOut(page);
  await signUp(page);
  await menu.click();
  await view.click();
  await expect(page.locator(".profile-stats strong")).toHaveText([
    "0 秒",
    "0 秒",
  ]);
  await page.keyboard.press("Escape");
  await signOut(page);
  await signIn(page, username);
  await menu.click();
  await view.click();
  await expect(page.locator(".profile-stats strong").last()).toHaveText(
    before.longest + " 秒",
  );
});

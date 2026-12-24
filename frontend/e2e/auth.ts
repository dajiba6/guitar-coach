import { expect, type Page } from "@playwright/test";

export function uniqueName(prefix = "u") {
  return (
    prefix +
    Date.now().toString(36) +
    Math.random().toString(36).slice(2, 6)
  ).slice(0, 24);
}

export async function signUp(page: Page, name = uniqueName()) {
  await page.goto("/");
  await page.getByRole("button", { name: "登录", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "注册账号" }).click();
  await dialog.getByLabel("用户名").fill(name);
  await dialog.getByLabel("密码").fill("secret1");
  await dialog.getByRole("button", { name: "注册并登录" }).click();
  await expect(
    page.getByRole("button", { name: "用户菜单 · " + name }),
  ).toBeVisible();
  return name;
}

export async function signIn(page: Page, name: string, password = "secret1") {
  await page.getByRole("button", { name: "登录", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "登录", exact: true }).click();
  await dialog.getByLabel("用户名").fill(name);
  await dialog.getByLabel("密码").fill(password);
  await dialog.getByRole("button", { name: "确认登录" }).click();
  await expect(
    page.getByRole("button", { name: "用户菜单 · " + name }),
  ).toBeVisible();
}

export async function signOut(page: Page) {
  await page.getByRole("button", { name: /用户菜单/ }).click();
  await page.getByRole("button", { name: "退出", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "登录", exact: true }),
  ).toBeVisible();
}

import { defineConfig } from "@playwright/test";
import { existsSync, readdirSync } from "node:fs";
const mac = process.platform === "darwin";
const root =
  process.env.HOME +
  (mac ? "/Library/Caches/ms-playwright" : "/.cache/ms-playwright");
const prefix = mac ? "chromium_headless_shell-" : "chromium-";
const binary = mac
  ? `chrome-headless-shell-mac-${process.arch === "arm64" ? "arm64" : "x64"}/chrome-headless-shell`
  : "chrome-linux64/chrome";
const cached = existsSync(root)
  ? readdirSync(root)
      .filter((n) => n.startsWith(prefix))
      .reverse()
      .map((n) => `${root}/${n}/${binary}`)
      .find(existsSync)
  : undefined;
export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 40000,
  use: {
    baseURL: "http://127.0.0.1:5176",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || cached },
    screenshot: "only-on-failure",
  },
  reporter: [["list"], ["html", { open: "never" }]],
  webServer: [
    {
      command: "uv run python app.py",
      cwd: "..",
      url: "http://127.0.0.1:8095/api/health",
      reuseExistingServer: true,
    },
    {
      command: "npm run dev",
      url: "http://127.0.0.1:5176",
      reuseExistingServer: true,
    },
  ],
});

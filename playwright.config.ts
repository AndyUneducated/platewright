import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const PORT = 4173;
// The address is numeric on both sides: "localhost" can mean ::1 to the server and 127.0.0.1 to Firefox, which then finds nobody listening.
const computer = { width: 1440, height: 900 };

/**
 * On a Mac, Firefox wants to create a folder in ~/Library/Application Support even though the tests
 * give it a profile of its own, and does not start where that is not allowed. It gets another home.
 */
function firefoxEnv(): Record<string, string> | undefined {
  if (process.platform !== "darwin") return undefined;
  const home = path.join(tmpdir(), "platewright-firefox-home");
  mkdirSync(home, { recursive: true });
  return { ...(process.env as Record<string, string>), CFFIXED_USER_HOME: home };
}

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: `http://127.0.0.1:${PORT}/platewright/`, locale: "en-US", colorScheme: "light", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: computer } },
    { name: "phone", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } },
    { name: "firefox", use: { ...devices["Desktop Firefox"], viewport: computer, launchOptions: { env: firefoxEnv() } } },
    { name: "webkit", use: { ...devices["Desktop Safari"], viewport: computer } },
    { name: "iphone", use: { ...devices["iPhone 15"] } },
  ],
  webServer: {
    // CI builds once and gives every browser job the same dist/.
    command: `${process.env.E2E_PREBUILT ? "" : "npm run build && "}npm run preview -- --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}/platewright/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});

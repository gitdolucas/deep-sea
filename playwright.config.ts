import { defineConfig, devices } from "@playwright/test";
import { LORE_INTRO_SEEN_KEY } from "./src/render/lore-intro-progress.js";

const baseURL = "http://127.0.0.1:3000";

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL,
    // Gameplay specs start on the menu. The lore spec opts into a fresh browser.
    storageState: {
      cookies: [],
      origins: [{ origin: baseURL, localStorage: [{ name: LORE_INTRO_SEEN_KEY, value: "1" }] }],
    },
    trace: "on-first-retry",
  },
  webServer: {
    command: "npm run dev",
    url: "http://127.0.0.1:3000/",
    stdout: "pipe",
    stderr: "pipe",
    // Reusing a random local dev server often causes flaky/hung readiness; opt-in only.
    reuseExistingServer: process.env.PW_REUSE_SERVER === "1",
    timeout: 60_000,
  },
});

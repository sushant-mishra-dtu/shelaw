import { defineConfig, devices } from "@playwright/test";

/** Real-browser checks. First time: npx playwright install chromium. Then: npm run e2e */
export default defineConfig({
  testDir: "./e2e",
  use: { ...devices["Pixel 7"], baseURL: "http://localhost:3100" },
  webServer: { command: "npm run build && npx next start -p 3100", url: "http://localhost:3100/emergency", timeout: 180_000, reuseExistingServer: true },
});

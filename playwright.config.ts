import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import { defineConfig, devices } from "@playwright/test";

const __dirname = dirname(fileURLToPath(import.meta.url));

config({
  path: `${__dirname}/.env.local`,
  override: true,
});

const configuredBaseURL: string = process.env.PLAYWRIGHT_BASE_URL || "http://localhost:5174";
const isRemoteMode: boolean = process.env.PLAYWRIGHT_REMOTE_MODE === "1";
const isCI: boolean = !!process.env.CI;

/**
 * Playwright configuration for end-to-end testing
 * See https://playwright.dev/docs/test-configuration
 */
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: !isRemoteMode,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  workers: isCI ? 1 : isRemoteMode ? 1 : undefined,

  reporter: [["html"], ["list"]],

  use: {
    baseURL: configuredBaseURL,
    trace: "on-first-retry",
    screenshot: "on",
  },

  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],

  webServer: isRemoteMode
    ? undefined
    : {
      command: isCI ? "npm run preview -- --port 5174 --strictPort" : "npm run dev",
      url: "http://localhost:5174",
      reuseExistingServer: !isCI,
    },
});

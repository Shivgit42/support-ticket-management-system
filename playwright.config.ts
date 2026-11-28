import { randomBytes, randomUUID } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";

const database = process.env.TEST_DATABASE_URL;
if (!database || !new URL(database).pathname.endsWith("_test")) {
  throw new Error(
    "Set TEST_DATABASE_URL to a migrated, isolated PostgreSQL database ending in _test.",
  );
}
const apiPort = 4100;
const webPort = 3100;
const origin = `http://localhost:${webPort}`;
const apiOrigin = `http://127.0.0.1:${apiPort}`;
const secret = randomBytes(48).toString("base64url");
process.env.PW_ADMIN_EMAIL ??= `admin-${randomUUID()}@example.test`;
process.env.PW_ADMIN_PASSWORD ??= randomBytes(24).toString("base64url");
const channel = process.env.PLAYWRIGHT_CHANNEL;

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/setup.ts",
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  use: { baseURL: origin, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    {
      name: "desktop",
      testMatch: "workflow.spec.ts",
      use: { ...devices["Desktop Chrome"], channel },
    },
    { name: "mobile", testMatch: "mobile.spec.ts", use: { ...devices["Pixel 7"], channel } },
  ],
  webServer: [
    {
      command: "npm run dev -w @relay/api",
      url: `${apiOrigin}/api/health`,
      timeout: 60_000,
      env: {
        NODE_ENV: "test",
        DATABASE_URL: database,
        JWT_SECRET: secret,
        APP_ORIGIN: origin,
        HOST: "127.0.0.1",
        PORT: String(apiPort),
        TRUST_PROXY: "0",
        RESEND_API_KEY: "",
        EMAIL_FROM: "",
        SUPPORT_NOTIFICATION_EMAIL: "",
      },
    },
    {
      command: `npm run dev -w @relay/web -- --port ${webPort} --hostname localhost`,
      url: `${origin}/login`,
      timeout: 120_000,
      env: { API_ORIGIN: apiOrigin, NEXT_TELEMETRY_DISABLED: "1" },
    },
  ],
});

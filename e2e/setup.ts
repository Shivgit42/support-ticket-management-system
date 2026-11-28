import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";

export default function setup() {
  execFileSync(
    process.execPath,
    [resolve("node_modules/tsx/dist/cli.mjs"), "src/seed.ts", "admin"],
    {
      cwd: resolve("apps/api"),
      stdio: "inherit",
      env: {
        ...process.env,
        NODE_ENV: "test",
        DATABASE_URL: process.env.TEST_DATABASE_URL,
        JWT_SECRET: randomBytes(48).toString("base64url"),
        ADMIN_NAME: "Avery Admin",
        ADMIN_EMAIL: process.env.PW_ADMIN_EMAIL,
        ADMIN_PASSWORD: process.env.PW_ADMIN_PASSWORD,
        RESEND_API_KEY: "",
        EMAIL_FROM: "",
        SUPPORT_NOTIFICATION_EMAIL: "",
      },
    },
  );
}

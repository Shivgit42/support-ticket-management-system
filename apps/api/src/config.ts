import { config } from "dotenv";
import { z } from "zod";

config({ path: ["../../.env", ".env"], quiet: true });

function blankToUndefined(value: unknown) {
  return typeof value === "string" && value.trim() === "" ? undefined : value;
}

const optionalEmail = z.preprocess(blankToUndefined, z.email().max(254).optional());

const environment = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    JWT_SECRET: z.string().min(32),
    APP_ORIGIN: z
      .url({ protocol: /^https?$/ })
      .default("http://localhost:3000")
      .transform((value) => new URL(value).origin),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    TRUST_PROXY: z.coerce.number().int().min(0).max(2).default(0),
    ALLOW_INSECURE_HTTP: z.enum(["true", "false"]).default("false"),
    RESEND_API_KEY: z.preprocess(blankToUndefined, z.string().trim().min(1).optional()),
    EMAIL_FROM: optionalEmail,
    SUPPORT_NOTIFICATION_EMAIL: optionalEmail,
  })
  .refine(
    (value) =>
      value.NODE_ENV !== "production" ||
      value.APP_ORIGIN.startsWith("https://") ||
      (value.ALLOW_INSECURE_HTTP === "true" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(new URL(value.APP_ORIGIN).hostname)),
    { path: ["APP_ORIGIN"], message: "Production requires an HTTPS origin." },
  )
  .superRefine((value, context) => {
    if (!value.RESEND_API_KEY && !value.EMAIL_FROM && !value.SUPPORT_NOTIFICATION_EMAIL) return;
    if (!value.RESEND_API_KEY)
      context.addIssue({ code: "custom", path: ["RESEND_API_KEY"], message: "Set a sending key." });
    if (!value.EMAIL_FROM)
      context.addIssue({ code: "custom", path: ["EMAIL_FROM"], message: "Set a verified sender." });
  })
  .transform(({ RESEND_API_KEY, EMAIL_FROM, SUPPORT_NOTIFICATION_EMAIL, ...settings }) => ({
    ...settings,
    email:
      RESEND_API_KEY && EMAIL_FROM
        ? { apiKey: RESEND_API_KEY, from: EMAIL_FROM, supportEmail: SUPPORT_NOTIFICATION_EMAIL }
        : undefined,
  }));

export type Environment = z.infer<typeof environment>;

export function readEnvironment(source: NodeJS.ProcessEnv = process.env): Environment {
  const result = environment.safeParse(source);
  if (!result.success) {
    const fields = result.error.issues.map(({ path }) => path.join(".")).join(", ");
    throw new Error(`Invalid or missing environment configuration for ${fields}.`);
  }
  return result.data;
}

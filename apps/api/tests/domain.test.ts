import { describe, expect, it } from "vitest";
import {
  listInput,
  registration,
  statuses,
  ticketEdit,
  ticketInput,
  ticketTriage,
  transitions,
} from "@relay/contracts";
import { readEnvironment } from "../src/config";

describe("shared validation", () => {
  it("normalizes account identity and rejects role injection and bcrypt truncation", () => {
    const input = {
      name: "  Robin Lane ",
      email: " ROBIN@example.test ",
      password: "a long password",
    };
    expect(registration.parse(input)).toMatchObject({
      name: "Robin Lane",
      email: "robin@example.test",
    });
    expect(registration.safeParse({ ...input, role: "ADMIN" }).success).toBe(false);
    expect(registration.safeParse({ ...input, password: "😀".repeat(19) }).success).toBe(false);
  });
  it("rejects unexpected fields, empty patches, and invalid pagination", () => {
    expect(ticketInput.safeParse({ status: "OPEN", ownerId: "something" }).success).toBe(false);
    expect(ticketEdit.safeParse({}).success).toBe(false);
    expect(ticketTriage.safeParse({ status: "DONE" }).success).toBe(false);
    expect(listInput.safeParse({ page: "1e2" }).success).toBe(false);
    expect(listInput.safeParse({ pageSize: "51" }).success).toBe(false);
    expect(listInput.parse({ page: "2" })).toEqual({ page: 2, pageSize: 10, sort: "newest" });
  });
  it("defines valid, explicit transitions for each status", () => {
    expect(Object.keys(transitions)).toEqual(statuses);
    expect(transitions.OPEN).toEqual(["IN_PROGRESS", "RESOLVED"]);
    expect(transitions.CLOSED).toEqual(["OPEN"]);
    expect(transitions.RESOLVED).toEqual(["OPEN", "CLOSED"]);
  });
  it("requires HTTPS in production except for an explicitly configured loopback preview", () => {
    const env = {
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://localhost/relay",
      JWT_SECRET: "a".repeat(48),
      ALLOW_INSECURE_HTTP: "true",
    };
    expect(() => readEnvironment({ ...env, APP_ORIGIN: "http://example.test" })).toThrow(
      "APP_ORIGIN",
    );
    expect(() => readEnvironment({ ...env, ALLOW_INSECURE_HTTP: "false" })).toThrow("APP_ORIGIN");
    expect(readEnvironment(env).APP_ORIGIN).toBe("http://localhost:3000");
    expect(readEnvironment({ ...env, APP_ORIGIN: "https://example.test" }).APP_ORIGIN).toBe(
      "https://example.test",
    );
  });

  it("enables email only with a sending key and a verified sender configuration", () => {
    const env = { DATABASE_URL: "postgresql://localhost/relay", JWT_SECRET: "a".repeat(48) };
    expect(readEnvironment({ ...env, RESEND_API_KEY: "", EMAIL_FROM: "" }).email).toBeUndefined();
    expect(() => readEnvironment({ ...env, EMAIL_FROM: "support@example.test" })).toThrow(
      "RESEND_API_KEY",
    );
    expect(() => readEnvironment({ ...env, RESEND_API_KEY: "test-key" })).toThrow("EMAIL_FROM");
    expect(
      readEnvironment({ ...env, RESEND_API_KEY: "test-key", EMAIL_FROM: "support@example.test" })
        .email,
    ).toMatchObject({ from: "support@example.test", apiKey: "test-key" });
  });
});

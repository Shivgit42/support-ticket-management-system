import { randomBytes, randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";

export async function registerRequester(page: Page, name: string) {
  const email = `requester-${randomUUID()}@example.test`;
  const password = randomBytes(24).toString("base64url");
  await page.goto("/register");
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your support overview" })).toBeVisible();
  return { email, password };
}

export async function submitTicket(page: Page, title: string) {
  await page.goto("/tickets/new");
  await expect(page.getByRole("heading", { name: "Create a ticket" })).toBeVisible();
  await page.getByLabel("Subject").fill(title);
  await page
    .getByLabel("Description")
    .fill("Logging in to the reporting dashboard returns an error for new members.");
  await page.getByRole("button", { name: "Submit ticket" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
}

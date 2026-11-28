import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { registerRequester, submitTicket } from "./helpers";

test("mobile navigation and ticket deletion are usable on a narrow screen", async ({
  page,
}, testInfo) => {
  await registerRequester(page, "Casey Mobile");
  await page.getByRole("button", { name: "Open workspace menu" }).click();
  const drawer = page.getByRole("dialog", { name: "Workspace menu" });
  await expect(drawer).toBeVisible();
  await drawer.getByRole("link", { name: "My tickets" }).click();
  await expect(page.getByRole("heading", { name: "My tickets", exact: true })).toBeVisible();
  await expect(drawer).toHaveCount(0);
  const title = `Draft support request ${randomUUID().slice(0, 8)}`;
  await submitTicket(page, title);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    .toBe(true);
  if (process.env.PW_SCREENSHOTS)
    await page.screenshot({ path: testInfo.outputPath("mobile-ticket.png"), fullPage: true });
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  const confirmation = page.getByRole("dialog", { name: "Delete this ticket?" });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await confirmation.getByRole("button", { name: "Delete ticket" }).click();
  await expect(page.getByText("Ticket deleted.", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(title) })).toHaveCount(0);
});

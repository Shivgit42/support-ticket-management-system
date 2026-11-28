import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { registerRequester, submitTicket } from "./helpers";

test("the homepage shows sign-in while the session check is pending", async ({ page }) => {
  const session = Promise.withResolvers<void>();
  await page.route("**/api/auth/me", async (route) => {
    await session.promise;
    await route.fulfill({ status: 401, json: { error: { code: "UNAUTHENTICATED" } } });
  });

  try {
    const sessionRequested = page.waitForRequest("**/api/auth/me");
    const response = await page.goto("/");
    expect(response?.status()).toBe(200);
    await sessionRequested;
    await expect(page.getByRole("heading", { name: "Sign in to Relay" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeEnabled();
    expect(new URL(page.url()).pathname).toBe("/");
    await expect(page.getByText(/Opening your workspace|Opening sign in/)).toHaveCount(0);
  } finally {
    session.resolve();
  }
});

test("requester submits and edits, admin replies and resolves, requester sees the history", async ({
  page,
  browser,
  baseURL,
}, testInfo) => {
  const title = `Reporting access for new members ${randomUUID().slice(0, 8)}`;
  const requester = await registerRequester(page, "Morgan Requester");
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Your support overview" })).toBeVisible();
  await submitTicket(page, title);
  const edited = `${title} updated`;
  await page.getByRole("link", { name: "Edit ticket" }).click();
  await page.getByLabel("Subject").fill(edited);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("heading", { name: edited })).toBeVisible();
  await page.getByLabel("Add a reply").fill("This also happens after refreshing the page.");
  await page.getByRole("button", { name: "Post reply" }).click();
  await expect(page.getByText("This also happens after refreshing the page.")).toBeVisible();
  const detail = new URL(page.url()).pathname;

  const adminContext = await browser.newContext({ baseURL });
  try {
    const staff = await adminContext.newPage();
    await staff.goto("/login");
    await staff.getByLabel("Email address").fill(process.env.PW_ADMIN_EMAIL!);
    await staff.getByLabel("Password", { exact: true }).fill(process.env.PW_ADMIN_PASSWORD!);
    await staff.getByRole("button", { name: "Sign in" }).click();
    await expect(
      staff.getByRole("heading", { name: "Support overview", exact: true }),
    ).toBeVisible();
    await staff.getByRole("link", { name: "View all tickets" }).click();
    await expect(staff.getByRole("heading", { name: "Ticket queue", exact: true })).toBeVisible();
    await staff.getByRole("searchbox", { name: "Search tickets" }).fill(title);
    await staff.getByLabel("Filter by category").selectOption("TECHNICAL");
    await staff.getByLabel("Filter by priority").selectOption("MEDIUM");
    await staff.getByRole("button", { name: "Open", exact: true }).click();
    await expect(staff.getByRole("link", { name: new RegExp(edited) })).toBeVisible();
    if (process.env.PW_SCREENSHOTS)
      await staff.screenshot({ path: testInfo.outputPath("admin-queue.png"), fullPage: true });
    await staff.getByRole("link", { name: new RegExp(edited) }).click();
    await expect(staff.getByText("This also happens after refreshing the page.")).toBeVisible();
    await staff
      .getByLabel("Add a reply")
      .fill("We fixed the permission mapping. Please try again.");
    await staff.getByRole("button", { name: "Post reply" }).click();
    await expect(
      staff.getByText("We fixed the permission mapping. Please try again."),
    ).toBeVisible();
    await staff.getByLabel("Status", { exact: true }).selectOption("RESOLVED");
    await staff.getByLabel("Priority", { exact: true }).selectOption("HIGH");
    await staff.getByRole("button", { name: "Save changes" }).click();
    await expect(staff.getByRole("status").filter({ hasText: "Ticket updated." })).toBeVisible();
  } finally {
    await adminContext.close();
  }

  await page.goto(detail);
  await expect(page.getByText("We fixed the permission mapping. Please try again.")).toBeVisible();
  await expect(page.getByText("Avery Admin", { exact: true })).toBeVisible();
  await expect(page.getByText("Resolved", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Edit ticket" })).toHaveCount(0);
  await page.getByRole("button", { name: "Activity", exact: true }).click();
  await expect(page.getByText("Ticket resolved", { exact: true })).toBeVisible();
  await expect(page.getByText("Open to Resolved")).toBeVisible();
  if (process.env.PW_SCREENSHOTS)
    await page.screenshot({ path: testInfo.outputPath("ticket-activity.png"), fullPage: true });
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in to Relay" })).toBeVisible();
  await page.goto(detail);
  await expect(page.getByRole("heading", { name: "Sign in to Relay" })).toBeVisible();
  await page.getByLabel("Email address").fill(requester.email);
  await page.getByLabel("Password", { exact: true }).fill(requester.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: edited })).toBeVisible();
});

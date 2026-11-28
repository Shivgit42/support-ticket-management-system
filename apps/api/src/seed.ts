import { registration, type Account } from "@relay/contracts";
import { z } from "zod";
import { accountFields, hashPassword } from "./auth/session";
import { readEnvironment } from "./config";
import { createDatabase } from "./db";
import { ticketService } from "./tickets/service";

const env = readEnvironment();
const db = createDatabase(env.DATABASE_URL);

async function provision(input: z.infer<typeof registration>, role: Account["role"]) {
  const existing = await db.user.findUnique({
    where: { email: input.email },
    select: accountFields,
  });
  if (existing) {
    if (existing.role !== role) throw new Error("That email is registered to a different role.");
    return existing;
  }
  return db.user.create({
    data: {
      name: input.name,
      email: input.email,
      passwordHash: await hashPassword(input.password),
      role,
    },
    select: accountFields,
  });
}

async function seed() {
  const operation = process.argv[2];
  if (operation === "admin") {
    const input = registration.safeParse({
      name: process.env.ADMIN_NAME,
      email: process.env.ADMIN_EMAIL,
      password: process.env.ADMIN_PASSWORD,
    });
    if (!input.success) throw new Error("Set a valid ADMIN_NAME, ADMIN_EMAIL, and ADMIN_PASSWORD.");
    await provision(input.data, "ADMIN");
    console.info("Administrator account is ready.");
    return;
  }
  if (operation !== "demo" || env.NODE_ENV === "production") {
    throw new Error("The demo seed is available only in development or test.");
  }
  const adminEmail = z.email().parse(process.env.ADMIN_EMAIL?.trim().toLowerCase());
  const admin = await db.user.findUnique({ where: { email: adminEmail }, select: accountFields });
  if (admin?.role !== "ADMIN")
    throw new Error("Provision the administrator before seeding demo tickets.");
  const input = registration.safeParse({
    name: "Morgan Chen",
    email: process.env.DEMO_EMAIL,
    password: process.env.DEMO_PASSWORD,
  });
  if (!input.success) throw new Error("Set a valid DEMO_EMAIL and DEMO_PASSWORD.");
  const requester = await provision(input.data, "USER");
  if (await db.ticket.count({ where: { ownerId: requester.id } })) {
    console.info("The demo requester already has tickets.");
    return;
  }

  const tickets = ticketService(db);
  const invoice = await tickets.create(requester, {
    title: "Unable to download the November invoice",
    description:
      "The download button on the billing page shows a loading spinner and then resets. Could you send me a copy of the invoice?",
    category: "BILLING",
    priority: "HIGH",
  });
  await tickets.triage(invoice.id, admin, { status: "IN_PROGRESS" });
  await tickets.addComment(
    invoice.id,
    admin,
    "Thanks for reporting this, Morgan. I’m checking the invoice export and will share an update here.",
  );
  const access = await tickets.create(requester, {
    title: "Update the billing contact on our account",
    description:
      "We need to change the billing contact for upcoming invoices. Where can a workspace owner make that update?",
    category: "ACCOUNT",
    priority: "MEDIUM",
  });
  await tickets.addComment(
    access.id,
    admin,
    "Workspace owners can update the contact in Settings under Billing. Please let us know if you have trouble saving it.",
  );
  await tickets.triage(access.id, admin, { status: "RESOLVED" });
  await tickets.create(requester, {
    title: "Add CSV export for monthly reports",
    description:
      "Our team copies monthly reports into a spreadsheet. A CSV export would save time and reduce manual errors.",
    category: "FEATURE_REQUEST",
    priority: "LOW",
  });
  await tickets.create(requester, {
    title: "Dashboard loads slowly on the first visit",
    description:
      "The dashboard takes about fifteen seconds after sign-in. It loads faster after a refresh.",
    category: "TECHNICAL",
    priority: "MEDIUM",
  });
  console.info("Demo requester and four sample tickets are ready.");
}

try {
  await seed();
} catch (error) {
  console.error(
    error instanceof Error && !(error instanceof z.ZodError) && error.name === "Error"
      ? error.message
      : "Unable to provision seed data. Check the database and configuration.",
  );
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}

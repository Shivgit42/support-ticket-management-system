import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import supertest from "supertest";
import jwt from "jsonwebtoken";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { hashPassword } from "../src/auth/session";
import { readEnvironment } from "../src/config";
import { createDatabase } from "../src/db";
import { EmailDeliveryError, resendDelivery } from "../src/email/delivery";
import { createEmailWorker, dispatchNextEmail } from "../src/email/worker";
import type { PrismaClient } from "../src/generated/prisma/client";

const url = process.env.TEST_DATABASE_URL;
const origin = "http://localhost:3000";
const suffix = randomUUID();
const password = randomBytes(24).toString("base64url");
const email = (name: string) => `${name}-${suffix}@example.test`;
const input = {
  title: `Export stalls at 100% ${suffix}`,
  description: "The export stops after the report has reached one hundred percent.",
  category: "TECHNICAL",
  priority: "MEDIUM",
};

if (url && !new URL(url).pathname.endsWith("_test")) {
  throw new Error("TEST_DATABASE_URL must point to an isolated database ending in _test.");
}

describe.skipIf(!url)("Express API with PostgreSQL", () => {
  let db: PrismaClient;
  let settings: ReturnType<typeof readEnvironment>;
  let app: ReturnType<typeof createApp>;
  let alice: ReturnType<typeof supertest.agent>;
  let bob: ReturnType<typeof supertest.agent>;
  let admin: ReturnType<typeof supertest.agent>;
  let aliceId: string;
  let adminId: string;
  let ticket: string;
  let reference: number;

  beforeAll(async () => {
    if (!url) throw new Error("Missing TEST_DATABASE_URL.");
    db = createDatabase(url);
    settings = readEnvironment({
      NODE_ENV: "test",
      APP_ORIGIN: origin,
      JWT_SECRET: randomBytes(48).toString("base64url"),
      DATABASE_URL: url,
    });
    app = createApp(db, settings);
    alice = supertest.agent(app);
    bob = supertest.agent(app);
    admin = supertest.agent(app);
    const user = await db.user.create({
      data: {
        name: "Avery Admin",
        email: email("admin"),
        passwordHash: await hashPassword(password),
        role: "ADMIN",
      },
    });
    adminId = user.id;
    const [first, second, staff] = await Promise.all([
      alice
        .post("/api/auth/register")
        .set("Origin", origin)
        .send({ name: "Alice Requester", email: email("alice"), password }),
      bob
        .post("/api/auth/register")
        .set("Origin", origin)
        .send({ name: "Bob Requester", email: email("bob"), password }),
      admin
        .post("/api/auth/login")
        .set("Origin", origin)
        .send({ email: email("admin"), password }),
    ]);
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(staff.status).toBe(200);
    aliceId = first.body.data.id;
    const created = await alice.post("/api/tickets").set("Origin", origin).send(input);
    expect(created.status).toBe(201);
    ticket = created.body.data.id;
    reference = created.body.data.number;
  }, 20_000);

  afterAll(async () => {
    if (!db) return;
    try {
      const accounts = await db.user.findMany({
        where: { email: { in: [email("alice"), email("bob"), email("admin")] } },
        select: { id: true },
      });
      const ids = accounts.map(({ id }) => id);
      const where = { ticket: { ownerId: { in: ids } } };
      await db.$transaction(async (tx) => {
        await tx.activity.deleteMany({ where });
        await tx.comment.deleteMany({ where });
        await tx.ticket.deleteMany({ where: { ownerId: { in: ids } } });
        await tx.user.deleteMany({ where: { id: { in: ids } } });
      });
    } finally {
      await db.$disconnect();
    }
  });

  it("protects auth, requires same-origin mutations, and rejects public admin registration", async () => {
    const publicApi = supertest(app);
    await publicApi.get("/api/health").expect(200);
    await publicApi.get("/api/tickets").expect(401);
    await publicApi
      .post("/api/auth/login")
      .send({ email: email("alice"), password })
      .expect(403);
    await alice
      .delete(`/api/tickets/${ticket}`)
      .set("Origin", "https://another.example")
      .expect(403);
    await publicApi
      .post("/api/auth/register")
      .set("Origin", origin)
      .send({
        name: "Unexpected Admin",
        email: email("alice"),
        password,
        role: "ADMIN",
      })
      .expect(400);
    await publicApi
      .post("/api/auth/register")
      .set("Origin", origin)
      .send({
        name: "Alice Requester",
        email: email("alice"),
        password,
      })
      .expect(409);
    await publicApi
      .post("/api/auth/login")
      .set("Origin", origin)
      .send({
        email: email("admin"),
        password: "an incorrect password",
      })
      .expect(401);
    const result = await alice.get("/api/auth/me").expect(200);
    expect(result.body.data).toEqual({
      id: aliceId,
      role: "USER",
      name: "Alice Requester",
      email: email("alice"),
    });
    const adminResult = await admin.get("/api/auth/me").expect(200);
    expect(adminResult.body.data).toMatchObject({ id: adminId, role: "ADMIN" });
    const saved = await db.user.findUniqueOrThrow({ where: { id: aliceId } });
    expect(saved.passwordHash).toMatch(/^\$2[aby]\$12\$/);
    expect(saved.passwordHash).not.toContain(password);
  });

  it("uses hardened cookies and invalidates signed tokens after log out or expiry", async () => {
    const secureApp = createApp(db, { ...settings, APP_ORIGIN: "https://relay.example.test" });
    const result = await supertest(secureApp)
      .post("/api/auth/login")
      .set("Origin", "https://relay.example.test")
      .send({ email: email("alice"), password })
      .expect(200);
    const header = Array.from(result.headers["set-cookie"] ?? [])[0] as string;
    expect(header).toContain("__Host-relay_session=");
    expect(header).toContain("HttpOnly");
    expect(header).toContain("Secure");
    expect(header).toContain("SameSite=Lax");
    expect(header).not.toContain("Domain=");
    expect(result.body.data).not.toHaveProperty("token");
    const cookie = header.split(";")[0]!;
    await supertest(secureApp).get("/api/auth/me").set("Cookie", cookie).expect(200);
    await supertest(secureApp)
      .post("/api/auth/logout")
      .set("Origin", "https://relay.example.test")
      .set("Cookie", cookie)
      .expect(204);
    await supertest(secureApp).get("/api/auth/me").set("Cookie", cookie).expect(401);

    const forged = jwt.sign({ sub: aliceId, jti: randomUUID() }, "x".repeat(48), {
      issuer: "relay-support",
      audience: "relay-web",
      expiresIn: 3600,
    });
    await supertest(app).get("/api/auth/me").set("Cookie", `relay_session=${forged}`).expect(401);
    const expired = jwt.sign({ sub: aliceId, jti: randomUUID() }, settings.JWT_SECRET, {
      issuer: "relay-support",
      audience: "relay-web",
      expiresIn: -1,
    });
    await supertest(app).get("/api/auth/me").set("Cookie", `relay_session=${expired}`).expect(401);
  });

  it("returns a structured 429 for excessive authentication attempts", async () => {
    const client = supertest(createApp(db, settings));
    for (let attempt = 0; attempt < 15; attempt++) {
      await client.post("/api/auth/login").set("Origin", origin).send({}).expect(400);
    }
    const limited = await client.post("/api/auth/login").set("Origin", origin).send({}).expect(429);
    expect(limited.body.error.code).toBe("RATE_LIMITED");
    expect(Number(limited.headers["retry-after"])).toBeGreaterThan(0);
  });

  it("enforces ownership and role authorization on every ticket operation", async () => {
    await bob.get(`/api/tickets/${ticket}`).expect(404);
    await bob
      .patch(`/api/tickets/${ticket}`)
      .set("Origin", origin)
      .send({ title: "Another title" })
      .expect(404);
    await bob.delete(`/api/tickets/${ticket}`).set("Origin", origin).expect(404);
    await bob
      .post(`/api/tickets/${ticket}/comments`)
      .set("Origin", origin)
      .send({ body: "Private" })
      .expect(404);
    await alice
      .patch(`/api/admin/tickets/${ticket}`)
      .set("Origin", origin)
      .send({ status: "RESOLVED" })
      .expect(403);
    await admin
      .patch(`/api/tickets/${ticket}`)
      .set("Origin", origin)
      .send({ title: "Admin edit" })
      .expect(403);
    await admin.delete(`/api/tickets/${ticket}`).set("Origin", origin).expect(403);
    await admin.post("/api/tickets").set("Origin", origin).send(input).expect(403);
    const result = await bob.get("/api/tickets").expect(200);
    expect(result.body.meta.total).toBe(0);
    expect((await bob.get("/api/tickets/stats").expect(200)).body.data.total).toBe(0);
    expect((await admin.get(`/api/tickets/${ticket}`).expect(200)).body.data.owner.id).toBe(
      aliceId,
    );
  });

  it("validates and combines search, filters, sorting, pagination, and requester statistics", async () => {
    const second = await alice
      .post("/api/tickets")
      .set("Origin", origin)
      .send({
        ...input,
        title: `Billing question ${suffix}`,
        category: "BILLING",
        priority: "URGENT",
      })
      .expect(201);
    expect(second.headers.location).toBe(`/api/tickets/${second.body.data.id}`);
    const query = await admin
      .get("/api/tickets")
      .query({
        q: suffix,
        status: "OPEN",
        category: "BILLING",
        priority: "URGENT",
        sort: "priority",
        pageSize: 1,
      })
      .expect(200);
    expect(query.body.meta).toEqual({ page: 1, pageSize: 1, totalPages: 1, total: 1 });
    expect(query.body.data[0].id).toBe(second.body.data.id);
    const pages = await alice
      .get("/api/tickets")
      .query({ q: suffix, sort: "priority", page: 2, pageSize: 1 })
      .expect(200);
    expect(pages.body.data[0].id).toBe(ticket);
    const literal = await alice.get("/api/tickets").query({ q: "%" }).expect(200);
    expect(literal.body.meta.total).toBe(1);
    const byNumber = await admin
      .get("/api/tickets")
      .query({ q: `RLY-${reference}` })
      .expect(200);
    expect(byNumber.body.data[0].id).toBe(ticket);
    await admin.get("/api/tickets").query({ pageSize: 51 }).expect(400);
    await admin.get("/api/tickets").query({ status: "UNKNOWN" }).expect(400);
    const stats = await alice.get("/api/tickets/stats").expect(200);
    expect(stats.body.data).toMatchObject({
      total: 2,
      byStatus: { OPEN: 2 },
      byPriority: { URGENT: 1, MEDIUM: 1 },
    });
  });

  it("validates payloads, records edits, and hides deleted tickets without erasing history", async () => {
    await alice
      .post("/api/tickets")
      .set("Origin", origin)
      .send({ ...input, status: "CLOSED" })
      .expect(400);
    await alice.post("/api/tickets").set("Origin", origin).type("json").send("{broken").expect(400);
    const created = await alice
      .post("/api/tickets")
      .set("Origin", origin)
      .send({ ...input, title: "Draft to remove" })
      .expect(201);
    const id = created.body.data.id;
    await alice.patch(`/api/tickets/${id}`).set("Origin", origin).send({}).expect(400);
    await alice
      .patch(`/api/tickets/${id}`)
      .set("Origin", origin)
      .send({ title: "Edited draft to remove" })
      .expect(200);
    await alice.delete(`/api/tickets/${id}`).set("Origin", origin).expect(204);
    await admin.get(`/api/tickets/${id}`).expect(404);
    expect(
      await db.activity.findMany({
        where: { ticketId: id },
        orderBy: { sequence: "asc" },
        select: { type: true },
      }),
    ).toEqual([{ type: "TICKET_CREATED" }, { type: "TICKET_UPDATED" }, { type: "TICKET_DELETED" }]);
  });

  it("preserves ordered, attributed replies and status history and blocks invalid transitions", async () => {
    await admin
      .patch(`/api/admin/tickets/${ticket}`)
      .set("Origin", origin)
      .send({ status: "CLOSED" })
      .expect(409);
    await admin
      .patch(`/api/admin/tickets/${ticket}`)
      .set("Origin", origin)
      .send({ status: "IN_PROGRESS", priority: "HIGH" })
      .expect(200);
    await alice
      .patch(`/api/tickets/${ticket}`)
      .set("Origin", origin)
      .send({ title: "Edit while locked" })
      .expect(409);
    await alice.delete(`/api/tickets/${ticket}`).set("Origin", origin).expect(409);
    await alice
      .post(`/api/tickets/${ticket}/comments`)
      .set("Origin", origin)
      .send({ body: "The error is still happening." })
      .expect(201);
    await admin
      .post(`/api/tickets/${ticket}/comments`)
      .set("Origin", origin)
      .send({ body: "We have restored the export." })
      .expect(201);
    await admin
      .patch(`/api/admin/tickets/${ticket}`)
      .set("Origin", origin)
      .send({ status: "RESOLVED" })
      .expect(200);
    await admin
      .patch(`/api/admin/tickets/${ticket}`)
      .set("Origin", origin)
      .send({ status: "RESOLVED" })
      .expect(200);
    const { body } = await alice.get(`/api/tickets/${ticket}`).expect(200);
    expect(
      body.data.comments.map((comment: { author: { id: string; role: string } }) => comment.author),
    ).toMatchObject([
      { id: aliceId, role: "USER" },
      { id: adminId, role: "ADMIN" },
    ]);
    expect(body.data.activity.map((event: { type: string }) => event.type)).toEqual([
      "TICKET_CREATED",
      "TICKET_UPDATED",
      "STATUS_CHANGED",
      "COMMENT_ADDED",
      "COMMENT_ADDED",
      "STATUS_CHANGED",
      "TICKET_RESOLVED",
    ]);
    expect(body.data.activity[5].details).toEqual({ from: "IN_PROGRESS", to: "RESOLVED" });
  });

  it("serializes competing updates without recording duplicate resolution events", async () => {
    const created = await alice
      .post("/api/tickets")
      .set("Origin", origin)
      .send({ ...input, title: "Concurrent resolution" })
      .expect(201);
    const id = created.body.data.id;
    const updates = await Promise.all([
      admin.patch(`/api/admin/tickets/${id}`).set("Origin", origin).send({ status: "RESOLVED" }),
      admin.patch(`/api/admin/tickets/${id}`).set("Origin", origin).send({ status: "RESOLVED" }),
    ]);
    expect(updates.every((request) => request.status === 200)).toBe(true);
    expect(await db.activity.count({ where: { ticketId: id, type: "TICKET_RESOLVED" } })).toBe(1);
    expect(await db.activity.count({ where: { ticketId: id, type: "STATUS_CHANGED" } })).toBe(1);
  });

  it("rolls back comment and ticket updates when the activity handler fails", async () => {
    const before = await db.ticket.findUniqueOrThrow({ where: { id: ticket } });
    const count = await db.comment.count({ where: { ticketId: ticket } });
    await db.$executeRaw`ALTER TABLE "Activity" ADD CONSTRAINT "test_reject_activity" CHECK ("type" <> 'COMMENT_ADDED') NOT VALID`;
    try {
      await alice
        .post(`/api/tickets/${ticket}/comments`)
        .set("Origin", origin)
        .send({ body: "This reply must roll back." })
        .expect(500);
      expect(await db.comment.count({ where: { ticketId: ticket } })).toBe(count);
      expect((await db.ticket.findUniqueOrThrow({ where: { id: ticket } })).updatedAt).toEqual(
        before.updatedAt,
      );
    } finally {
      await db.$executeRaw`ALTER TABLE "Activity" DROP CONSTRAINT "test_reject_activity"`;
    }
  });

  it("queues private email alerts for the right recipients and rolls back a failed enqueue", async () => {
    const wake = vi.fn();
    const sender = email("sender");
    const support = email("support");
    const notifyApp = createApp(
      db,
      { ...settings, email: { apiKey: randomUUID(), from: sender, supportEmail: support } },
      wake,
    );
    const requester = supertest.agent(notifyApp);
    const staff = supertest.agent(notifyApp);
    await requester
      .post("/api/auth/login")
      .set("Origin", origin)
      .send({ email: email("alice"), password })
      .expect(200);
    await staff
      .post("/api/auth/login")
      .set("Origin", origin)
      .send({ email: email("admin"), password })
      .expect(200);
    const created = await requester
      .post("/api/tickets")
      .set("Origin", origin)
      .send(input)
      .expect(201);
    const id = created.body.data.id as string;
    const route = `/api/tickets/${id}/comments`;
    const triageRoute = `/api/admin/tickets/${id}`;
    const privateReply = "This conversation belongs in Relay.";

    await requester.post(route).set("Origin", origin).send({ body: privateReply }).expect(201);
    await staff.post(route).set("Origin", origin).send({ body: privateReply }).expect(201);
    await staff.patch(triageRoute).set("Origin", origin).send({ status: "RESOLVED" }).expect(200);
    await staff
      .patch(triageRoute)
      .set("Origin", origin)
      .send({ status: "RESOLVED", priority: "HIGH" })
      .expect(200);

    const where = { activity: { ticketId: id } };
    const queued = await db.emailNotification.findMany({
      where,
      include: { activity: { select: { type: true } } },
      orderBy: { activity: { sequence: "asc" } },
    });
    expect(queued.map(({ recipient, activity }) => [recipient, activity.type])).toEqual([
      [support, "TICKET_CREATED"],
      [support, "COMMENT_ADDED"],
      [email("alice"), "COMMENT_ADDED"],
      [email("alice"), "STATUS_CHANGED"],
    ]);
    expect(queued[3]?.body).toContain("status to resolved");
    for (const job of queued) {
      expect(job.sender).toBe(sender);
      expect(job.body).toContain(`${origin}/tickets/${id}`);
      expect(job.body).not.toContain(privateReply);
      expect(job.subject).not.toContain(input.title);
    }
    expect(await db.emailNotification.count({ where: { activity: { ticketId: ticket } } })).toBe(0);
    expect(wake).toHaveBeenCalledTimes(5);

    await db.$executeRaw`ALTER TABLE "EmailNotification" ADD CONSTRAINT "test_reject_email" CHECK (false) NOT VALID`;
    try {
      await staff.patch(triageRoute).set("Origin", origin).send({ status: "CLOSED" }).expect(500);
      expect(await db.activity.count({ where: { ticketId: id, type: "STATUS_CHANGED" } })).toBe(1);
      expect((await db.ticket.findUniqueOrThrow({ where: { id } })).status).toBe("RESOLVED");
      expect(wake).toHaveBeenCalledTimes(5);
    } finally {
      await db.$executeRaw`ALTER TABLE "EmailNotification" DROP CONSTRAINT "test_reject_email"`;
      await db.emailNotification.deleteMany({ where });
    }
  });

  async function queueExistingActivity(type: "TICKET_CREATED" | "TICKET_RESOLVED", attempts = 0) {
    const activity = await db.activity.findFirstOrThrow({ where: { ticketId: ticket, type } });
    return db.emailNotification.create({
      data: {
        activityId: activity.id,
        sender: email("sender"),
        recipient: email("alice"),
        subject: "Relay test alert",
        body: "Sign in to review the update.",
        attempts,
      },
    });
  }

  it("claims jobs once across workers and retries real HTTP delivery with the same provider key", async () => {
    const job = await queueExistingActivity("TICKET_CREATED");
    const providerId = randomUUID();
    const apiKey = randomUUID();
    const requests: { key: string | undefined; token: string | undefined; content: unknown }[] = [];
    const provider = createServer(async (request, response) => {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(chunk);
      requests.push({
        key: request.headers["idempotency-key"] as string | undefined,
        token: request.headers.authorization,
        content: JSON.parse(Buffer.concat(chunks).toString("utf8")),
      });
      response.setHeader("Content-Type", "application/json");
      if (requests.length === 1) {
        response.writeHead(429, { "Retry-After": "120" });
        response.end("{}");
      } else {
        response.end(JSON.stringify({ id: providerId }));
      }
    });
    await new Promise<void>((resolve) => provider.listen(0, "127.0.0.1", resolve));
    const address = provider.address();
    if (!address || typeof address === "string") throw new Error("Missing test provider address.");
    const deliver = resendDelivery(apiKey, (url, init) => {
      expect(url).toBe("https://api.resend.com/emails");
      return fetch(`http://127.0.0.1:${address.port}/emails`, init);
    });
    const worker = createEmailWorker(db, deliver);
    try {
      const results = await Promise.all([
        dispatchNextEmail(db, deliver),
        dispatchNextEmail(db, deliver),
      ]);
      expect(results.filter(Boolean)).toHaveLength(1);
      expect(requests).toHaveLength(1);
      const deferred = await db.emailNotification.findUniqueOrThrow({ where: { id: job.id } });
      expect(deferred).toMatchObject({ attempts: 1, sentAt: null, lastError: "PROVIDER_HTTP_429" });
      expect(deferred.availableAt.getTime() - Date.now()).toBeGreaterThan(110_000);
      expect(await dispatchNextEmail(db, deliver)).toBe(false);

      // Recover a lease left behind by another worker.
      await db.emailNotification.update({
        where: { id: job.id },
        data: { availableAt: new Date(0), leaseToken: randomUUID() },
      });
      worker.wake();
      await vi.waitFor(async () => {
        const sent = await db.emailNotification.findUniqueOrThrow({ where: { id: job.id } });
        expect(sent).toMatchObject({ providerMessageId: providerId, attempts: 2, lastError: null });
        expect(sent.sentAt).toBeInstanceOf(Date);
      });
      expect(requests).toHaveLength(2);
      expect(requests[1]).toEqual(requests[0]);
      expect(requests[0]).toMatchObject({
        key: `relay-ticket-email/${job.id}`,
        token: `Bearer ${apiKey}`,
        content: { from: job.sender, to: [job.recipient], subject: job.subject, text: job.body },
      });
    } finally {
      await worker.stop();
      await new Promise<void>((resolve) => provider.close(() => resolve()));
    }
  });

  it("retains an exhausted job without making it eligible for more automatic retries", async () => {
    const job = await queueExistingActivity("TICKET_RESOLVED", 4);
    const deliver = vi.fn(async () => {
      throw new EmailDeliveryError("PROVIDER_HTTP_503");
    });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await dispatchNextEmail(db, deliver)).toBe(true);
      const failed = await db.emailNotification.findUniqueOrThrow({ where: { id: job.id } });
      expect(failed).toMatchObject({ attempts: 5, sentAt: null, lastError: "PROVIDER_HTTP_503" });
      expect(failed.failedAt).toBeInstanceOf(Date);
      expect(await dispatchNextEmail(db, deliver)).toBe(false);
      expect(deliver).toHaveBeenCalledTimes(1);
      expect(log).toHaveBeenCalledWith("Email delivery exhausted retries.", {
        id: job.id,
        code: "PROVIDER_HTTP_503",
      });
    } finally {
      log.mockRestore();
    }
  });
});

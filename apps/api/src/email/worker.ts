import { randomUUID } from "node:crypto";
import type { PrismaClient } from "../generated/prisma/client";
import { EmailDeliveryError, type EmailDelivery, type EmailMessage } from "./delivery";

const MAX_ATTEMPTS = 5;
const MINUTE = 60_000;

export async function dispatchNextEmail(db: PrismaClient, deliver: EmailDelivery) {
  const leaseToken = randomUUID();
  // A single statement claims the row, then releases the DB connection before provider I/O.
  const [job] = await db.$queryRaw<(EmailMessage & { attempts: number })[]>`
    UPDATE "EmailNotification"
    SET "availableAt" = CURRENT_TIMESTAMP + INTERVAL '1 minute', "leaseToken" = ${leaseToken}::uuid
    WHERE "id" = (
      SELECT "id"
      FROM "EmailNotification"
      WHERE "sentAt" IS NULL AND "failedAt" IS NULL AND "availableAt" <= CURRENT_TIMESTAMP
      ORDER BY "availableAt", "id"
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    RETURNING "id", "sender", "recipient", "subject", "body", "attempts"
  `;
  if (!job) return false;

  const where = { id: job.id, leaseToken };
  const attempts = job.attempts + 1;
  let providerMessageId: string;
  try {
    providerMessageId = await deliver(job);
  } catch (error) {
    const code = error instanceof EmailDeliveryError ? error.code : "PROVIDER_REQUEST_FAILED";
    const retryAfter = error instanceof EmailDeliveryError ? error.retryAfterMs : 0;
    const failed = attempts >= MAX_ATTEMPTS;
    const wait = Math.max(MINUTE * 2 ** (attempts - 1), retryAfter);
    const result = await db.emailNotification.updateMany({
      where,
      data: {
        attempts,
        availableAt: new Date(Date.now() + wait),
        failedAt: failed ? new Date() : null,
        lastError: code,
        leaseToken: null,
      },
    });
    if (failed && result.count)
      console.error("Email delivery exhausted retries.", { id: job.id, code });
    return true;
  }

  await db.emailNotification.updateMany({
    where,
    data: { attempts, providerMessageId, sentAt: new Date(), lastError: null, leaseToken: null },
  });
  return true;
}

export function createEmailWorker(db: PrismaClient, deliver: EmailDelivery) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> | undefined;
  let pendingWake = false;
  let stopping = false;

  function schedule(delay: number) {
    if (!stopping) timer = setTimeout(wake, Math.max(25, delay)).unref();
  }

  async function drain() {
    try {
      while (!stopping) {
        if (!(await dispatchNextEmail(db, deliver))) break;
      }
      if (stopping) return;
      const next = await db.emailNotification.findFirst({
        where: { sentAt: null, failedAt: null },
        orderBy: [{ availableAt: "asc" }, { id: "asc" }],
        select: { availableAt: true },
      });
      if (next) schedule(next.availableAt.getTime() - Date.now());
    } catch {
      console.error("Email outbox temporarily unavailable. Retrying.");
      schedule(MINUTE);
    }
  }

  function wake() {
    if (stopping) return;
    clearTimeout(timer);
    if (running) {
      pendingWake = true;
      return;
    }
    running = drain().finally(() => {
      running = undefined;
      if (pendingWake) {
        pendingWake = false;
        wake();
      }
    });
  }

  return {
    wake,
    async stop() {
      stopping = true;
      clearTimeout(timer);
      await running;
    },
  };
}

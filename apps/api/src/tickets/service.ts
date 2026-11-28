import {
  priorities,
  statuses,
  transitions,
  type Account,
  type listInput,
  type ticketEdit,
  type ticketInput,
  type ticketTriage,
} from "@relay/contracts";
import type { z } from "zod";
import { Prisma, type PrismaClient } from "../generated/prisma/client";
import { HttpError } from "../http";
import { createTicketEventPublisher, type EmailRouting } from "./events";

const actorFields = { id: true, name: true, role: true } as const;
const ticketFields = {
  id: true,
  number: true,
  title: true,
  description: true,
  category: true,
  priority: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  owner: { select: actorFields },
} as const;
const commentFields = {
  id: true,
  body: true,
  createdAt: true,
  author: { select: actorFields },
} as const;

const ordering: Record<z.infer<typeof listInput>["sort"], Prisma.TicketOrderByWithRelationInput> = {
  newest: { createdAt: "desc" },
  oldest: { createdAt: "asc" },
  updated: { updatedAt: "desc" },
  priority: { priority: "desc" },
};

function visibleTickets(actor: Account): Prisma.TicketWhereInput {
  return { deletedAt: null, ...(actor.role === "USER" ? { ownerId: actor.id } : {}) };
}

function missingTicket() {
  return new HttpError(404, "TICKET_NOT_FOUND", "This ticket could not be found.");
}

async function lockTicket(tx: Prisma.TransactionClient, id: string, actor: Account) {
  const ownership =
    actor.role === "USER" ? Prisma.sql`AND "ownerId" = ${actor.id}::uuid` : Prisma.empty;
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Ticket"
    WHERE "id" = ${id}::uuid AND "deletedAt" IS NULL ${ownership}
    FOR UPDATE
  `;
  if (rows.length === 0) throw missingTicket();
  return tx.ticket.findUniqueOrThrow({ where: { id }, select: ticketFields });
}

function requireOpen(status: string) {
  if (status !== "OPEN") {
    throw new HttpError(409, "TICKET_LOCKED", "Only open tickets can be edited or deleted.");
  }
}

export function ticketService(db: PrismaClient, email?: EmailRouting) {
  const publishTicketEvent = createTicketEventPublisher(email);
  return {
    async create(actor: Account, input: z.infer<typeof ticketInput>) {
      return db.$transaction(async (tx) => {
        const ticket = await tx.ticket.create({
          data: { ...input, ownerId: actor.id },
          select: ticketFields,
        });
        await publishTicketEvent(tx, {
          type: "TICKET_CREATED",
          ticketId: ticket.id,
          actorId: actor.id,
          details: { category: ticket.category, priority: ticket.priority },
        });
        return ticket;
      });
    },
    async list(actor: Account, input: z.infer<typeof listInput>) {
      const { q, status, priority, category, page, pageSize, sort } = input;
      const where: Prisma.TicketWhereInput = {
        ...visibleTickets(actor),
        status,
        priority,
        category,
      };
      if (q) {
        // PostgreSQL LIKE treats these characters as wildcards unless escaped.
        const term = q.replace(/[\\%_]/g, "\\$&");
        const contains = { contains: term, mode: "insensitive" } as const;
        where.OR = [{ title: contains }, { description: contains }];
        if (actor.role === "ADMIN") where.OR.push({ owner: { name: contains } });
        const reference = /^(?:RLY-)?#?0*(\d{1,10})$/i.exec(q);
        const number = Number(reference?.[1]);
        if (number > 0 && number <= 2147483647) where.OR.push({ number });
      }
      return db.$transaction(
        async (tx) => {
          const total = await tx.ticket.count({ where });
          const data = await tx.ticket.findMany({
            where,
            orderBy: [ordering[sort], { number: "desc" }],
            skip: (page - 1) * pageSize,
            take: pageSize,
            select: ticketFields,
          });
          return { data, meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } };
        },
        { isolationLevel: "RepeatableRead" },
      );
    },
    async detail(id: string, actor: Account) {
      return db.$transaction(
        async (tx) => {
          const ticket = await tx.ticket.findFirst({
            where: { id, ...visibleTickets(actor) },
            select: ticketFields,
          });
          if (!ticket) throw missingTicket();
          const comments = await tx.comment.findMany({
            where: { ticketId: id },
            orderBy: [{ createdAt: "asc" }, { sequence: "asc" }],
            select: commentFields,
          });
          const activity = await tx.activity.findMany({
            where: { ticketId: id },
            orderBy: { sequence: "asc" },
            select: {
              id: true,
              type: true,
              details: true,
              createdAt: true,
              actor: { select: actorFields },
            },
          });
          return { ...ticket, comments, activity };
        },
        { isolationLevel: "RepeatableRead" },
      );
    },
    async edit(id: string, actor: Account, input: z.infer<typeof ticketEdit>) {
      return db.$transaction(async (tx) => {
        const ticket = await lockTicket(tx, id, actor);
        requireOpen(ticket.status);
        const keys = ["title", "description", "category", "priority"] as const;
        const fields = keys.filter((key) => input[key] !== undefined && input[key] !== ticket[key]);
        if (!fields.length) return ticket;
        const updated = await tx.ticket.update({
          where: { id },
          data: input,
          select: ticketFields,
        });
        await publishTicketEvent(tx, {
          type: "TICKET_UPDATED",
          ticketId: id,
          actorId: actor.id,
          details: { fields },
        });
        return updated;
      });
    },
    async remove(id: string, actor: Account) {
      await db.$transaction(async (tx) => {
        const ticket = await lockTicket(tx, id, actor);
        requireOpen(ticket.status);
        await tx.ticket.update({ where: { id }, data: { deletedAt: new Date() } });
        await publishTicketEvent(tx, { type: "TICKET_DELETED", ticketId: id, actorId: actor.id });
      });
    },
    async triage(id: string, actor: Account, input: z.infer<typeof ticketTriage>) {
      return db.$transaction(async (tx) => {
        const ticket = await lockTicket(tx, id, actor);
        const statusChanged = input.status !== undefined && ticket.status !== input.status;
        const priorityChanged = input.priority !== undefined && ticket.priority !== input.priority;
        if (!statusChanged && !priorityChanged) return ticket;
        if (input.status && statusChanged && !transitions[ticket.status].includes(input.status)) {
          throw new HttpError(409, "INVALID_TRANSITION", "That status change is not allowed.");
        }
        const updated = await tx.ticket.update({
          where: { id },
          data: input,
          select: ticketFields,
        });
        const event = { ticketId: id, actorId: actor.id };
        if (priorityChanged) {
          await publishTicketEvent(tx, {
            ...event,
            type: "TICKET_UPDATED",
            details: { fields: ["priority"], from: ticket.priority, to: updated.priority },
          });
        }
        if (statusChanged) {
          await publishTicketEvent(tx, {
            ...event,
            type: "STATUS_CHANGED",
            details: { from: ticket.status, to: updated.status },
          });
          if (updated.status === "RESOLVED") {
            await publishTicketEvent(tx, { ...event, type: "TICKET_RESOLVED" });
          }
        }
        return updated;
      });
    },
    async addComment(id: string, actor: Account, body: string) {
      return db.$transaction(async (tx) => {
        await lockTicket(tx, id, actor);
        const createdAt = new Date();
        const comment = await tx.comment.create({
          data: { ticketId: id, authorId: actor.id, body, createdAt },
          select: commentFields,
        });
        await tx.ticket.update({ where: { id }, data: { updatedAt: createdAt } });
        await publishTicketEvent(tx, {
          type: "COMMENT_ADDED",
          ticketId: id,
          actorId: actor.id,
          details: { commentId: comment.id },
        });
        return comment;
      });
    },
    async stats(actor: Account) {
      const groups = await db.ticket.groupBy({
        by: ["status", "priority"],
        where: visibleTickets(actor),
        _count: { _all: true },
      });
      const byStatus = { OPEN: 0, IN_PROGRESS: 0, RESOLVED: 0, CLOSED: 0 } satisfies Record<
        (typeof statuses)[number],
        number
      >;
      const byPriority = { LOW: 0, MEDIUM: 0, HIGH: 0, URGENT: 0 } satisfies Record<
        (typeof priorities)[number],
        number
      >;
      let total = 0;
      for (const { status, priority, _count } of groups) {
        byStatus[status] += _count._all;
        byPriority[priority] += _count._all;
        total += _count._all;
      }
      return { total, byStatus, byPriority };
    },
  };
}

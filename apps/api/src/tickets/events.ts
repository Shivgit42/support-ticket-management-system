import { ticketReference } from "@relay/contracts";
import type { EventType, Prisma } from "../generated/prisma/client";

export type TicketEvent = {
  type: EventType;
  ticketId: string;
  actorId: string;
  details?: Prisma.InputJsonObject;
};

export type EmailRouting = {
  from: string;
  appOrigin: string;
  supportEmail?: string;
};

export function createTicketEventPublisher(email?: EmailRouting) {
  return async (tx: Prisma.TransactionClient, { details = {}, ...event }: TicketEvent) => {
    const activity = await tx.activity.create({
      data: { ...event, details },
      select: { id: true },
    });
    if (!email) return;

    let summary: string;
    let notifyRequester = false;
    switch (event.type) {
      case "TICKET_CREATED":
        summary = "A requester submitted a new support ticket.";
        break;
      case "STATUS_CHANGED": {
        const status = String(details.to).replaceAll("_", " ").toLowerCase();
        summary = `Support changed your ticket status to ${status}.`;
        notifyRequester = true;
        break;
      }
      case "COMMENT_ADDED": {
        const author = await tx.user.findUniqueOrThrow({
          where: { id: event.actorId },
          select: { role: true },
        });
        notifyRequester = author.role === "ADMIN";
        summary = notifyRequester
          ? "Support replied to your ticket."
          : "A requester replied to a support ticket.";
        break;
      }
      default:
        return;
    }
    if (!notifyRequester && !email.supportEmail) return;

    const ticket = await tx.ticket.findUniqueOrThrow({
      where: { id: event.ticketId },
      select: { number: true, owner: { select: { email: true } } },
    });
    const recipient = notifyRequester ? ticket.owner.email : email.supportEmail;
    if (!recipient) return;
    const reference = ticketReference(ticket.number);
    const url = new URL(`/tickets/${event.ticketId}`, email.appOrigin);
    await tx.emailNotification.create({
      data: {
        activityId: activity.id,
        sender: email.from,
        recipient,
        subject: `Relay Support · ${reference} · ${summary.replace(/\.$/, "")}`,
        body: `${summary}\n\nSign in to view ${reference}: ${url.href}`,
      },
    });
  };
}

import { Router } from "express";
import {
  commentInput,
  listInput,
  ticketEdit,
  ticketId,
  ticketInput,
  ticketTriage,
} from "@relay/contracts";
import { requireRole, viewer } from "../auth/session";
import { read, send } from "../http";
import type { ticketService } from "./service";

export function ticketRoutes(service: ReturnType<typeof ticketService>, wakeEmail?: () => void) {
  const router = Router();

  router.get("/tickets", async (request, response) => {
    response.json(await service.list(viewer(response), read(listInput, request.query)));
  });
  router.get("/tickets/stats", async (_request, response) => {
    send(response, await service.stats(viewer(response)));
  });
  router.post("/tickets", requireRole("USER"), async (request, response) => {
    const ticket = await service.create(viewer(response), read(ticketInput, request.body));
    wakeEmail?.();
    response.location(`/api/tickets/${ticket.id}`);
    send(response, ticket, 201);
  });
  router.get("/tickets/:id", async (request, response) => {
    send(response, await service.detail(read(ticketId, request.params.id), viewer(response)));
  });
  router.patch("/tickets/:id", requireRole("USER"), async (request, response) => {
    send(
      response,
      await service.edit(
        read(ticketId, request.params.id),
        viewer(response),
        read(ticketEdit, request.body),
      ),
    );
  });
  router.delete("/tickets/:id", requireRole("USER"), async (request, response) => {
    await service.remove(read(ticketId, request.params.id), viewer(response));
    response.status(204).end();
  });
  router.post("/tickets/:id/comments", async (request, response) => {
    const { body } = read(commentInput, request.body);
    const comment = await service.addComment(
      read(ticketId, request.params.id),
      viewer(response),
      body,
    );
    wakeEmail?.();
    send(response, comment, 201);
  });
  router.patch("/admin/tickets/:id", requireRole("ADMIN"), async (request, response) => {
    const ticket = await service.triage(
      read(ticketId, request.params.id),
      viewer(response),
      read(ticketTriage, request.body),
    );
    wakeEmail?.();
    send(response, ticket);
  });
  return router;
}

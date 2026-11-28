import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { login, registration } from "@relay/contracts";
import { HttpError, read, send } from "../http";
import { type createAuth, viewer } from "./session";

export function authRoutes(auth: ReturnType<typeof createAuth>) {
  const routes = Router();
  const limit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 15,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: () => {
      throw new HttpError(429, "RATE_LIMITED", "Too many attempts. Try again in a few minutes.");
    },
  });

  routes.post("/register", limit, async (request, response) => {
    const { account, token } = await auth.register(read(registration, request.body));
    auth.setCookie(response, token);
    send(response, account, 201);
  });
  routes.post("/login", limit, async (request, response) => {
    const { account, token } = await auth.login(read(login, request.body));
    auth.setCookie(response, token);
    send(response, account);
  });
  routes.get("/me", auth.authenticate, (_request, response) => send(response, viewer(response)));
  routes.post("/logout", async (request, response) => {
    await auth.logout(response, request.cookies?.[auth.cookieName]);
    response.status(204).end();
  });
  return routes;
}

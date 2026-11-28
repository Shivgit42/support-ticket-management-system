import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";
import { authRoutes } from "./auth/routes";
import { createAuth } from "./auth/session";
import type { Environment } from "./config";
import type { PrismaClient } from "./generated/prisma/client";
import { checkOrigin, handleError, HttpError, requestId, send } from "./http";
import { ticketRoutes } from "./tickets/routes";
import { ticketService } from "./tickets/service";

export function createApp(db: PrismaClient, env: Environment, wakeEmail?: () => void) {
  const app = express();
  const auth = createAuth(db, env);
  app.disable("x-powered-by");
  app.set("trust proxy", env.TRUST_PROXY);
  app.use(helmet({ strictTransportSecurity: env.APP_ORIGIN.startsWith("https://") }));
  app.use(requestId);
  app.use(checkOrigin(env.APP_ORIGIN));
  app.use(express.json({ limit: "40kb" }));
  app.use(cookieParser());

  app.get("/api/health", async (_request, response) => {
    try {
      await db.$queryRaw`SELECT 1`;
    } catch {
      throw new HttpError(503, "SERVICE_UNAVAILABLE", "The database is temporarily unavailable.");
    }
    send(response, { status: "ok" });
  });
  app.use("/api/auth", authRoutes(auth));
  const email = env.email && {
    from: env.email.from,
    supportEmail: env.email.supportEmail,
    appOrigin: env.APP_ORIGIN,
  };
  const routes = ticketRoutes(ticketService(db, email), wakeEmail);
  app.use("/api/tickets", auth.authenticate);
  app.use("/api/admin", auth.authenticate);
  app.use("/api", routes);
  app.use(() => {
    throw new HttpError(404, "NOT_FOUND", "The requested endpoint was not found.");
  });
  app.use(handleError);
  return app;
}

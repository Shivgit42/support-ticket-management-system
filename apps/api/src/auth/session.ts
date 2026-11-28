import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import type { CookieOptions, RequestHandler, Response } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import type { Account, Role } from "@relay/contracts";
import type { Environment } from "../config";
import { Prisma, type PrismaClient } from "../generated/prisma/client";
import { HttpError } from "../http";

export const accountFields = { id: true, name: true, email: true, role: true } as const;
const SESSION_MS = 12 * 60 * 60 * 1000;
const ISSUER = "relay-support";
const AUDIENCE = "relay-web";
const COST = 12;
export const hashPassword = (password: string) => bcrypt.hash(password, COST);
const claimsSchema = z.object({ sub: z.uuid(), jti: z.uuid(), exp: z.number() });

function unauthorized() {
  return new HttpError(401, "UNAUTHENTICATED", "Sign in to continue.");
}

export function viewer(response: Response): Account {
  return response.locals.account as Account;
}

export function requireRole(role: Role): RequestHandler {
  return (_request, response, next) => {
    if (viewer(response).role !== role) {
      throw new HttpError(403, "FORBIDDEN", "You do not have permission to perform this action.");
    }
    next();
  };
}

export function createAuth(db: PrismaClient, env: Environment) {
  const secure = env.APP_ORIGIN.startsWith("https://");
  const cookieName = secure ? "__Host-relay_session" : "relay_session";
  const cookieOptions: CookieOptions = { httpOnly: true, secure, sameSite: "lax", path: "/" };
  let dummyHash: Promise<string> | undefined;

  async function startSession(tx: Prisma.TransactionClient, account: Account) {
    const expiresAt = new Date(Math.floor((Date.now() + SESSION_MS) / 1000) * 1000);
    const session = await tx.session.create({ data: { userId: account.id, expiresAt } });
    const token = jwt.sign({ exp: expiresAt.getTime() / 1000 }, env.JWT_SECRET, {
      algorithm: "HS256",
      issuer: ISSUER,
      audience: AUDIENCE,
      subject: account.id,
      jwtid: session.id,
    });
    return { account, token };
  }

  function parseToken(token: unknown) {
    if (typeof token !== "string") return null;
    try {
      return claimsSchema.parse(
        jwt.verify(token, env.JWT_SECRET, {
          algorithms: ["HS256"],
          issuer: ISSUER,
          audience: AUDIENCE,
        }),
      );
    } catch {
      return null;
    }
  }

  const authenticate: RequestHandler = async (request, response, next) => {
    const claims = parseToken(request.cookies?.[cookieName]);
    if (!claims) throw unauthorized();
    const session = await db.session.findFirst({
      where: { id: claims.jti, userId: claims.sub, expiresAt: { gt: new Date() } },
      select: { user: { select: accountFields } },
    });
    if (!session) throw unauthorized();
    response.locals.account = session.user;
    next();
  };

  return {
    authenticate,
    setCookie(response: Response, token: string) {
      response.cookie(cookieName, token, { ...cookieOptions, maxAge: SESSION_MS });
    },
    async register(input: { email: string; name: string; password: string }) {
      const { password, ...profile } = input;
      const passwordHash = await hashPassword(password);
      try {
        return await db.$transaction(async (tx) => {
          const account = await tx.user.create({
            data: { ...profile, passwordHash },
            select: accountFields,
          });
          return startSession(tx, account);
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          throw new HttpError(409, "EMAIL_IN_USE", "An account with that email already exists.");
        }
        throw error;
      }
    },
    async login(credentials: { email: string; password: string }) {
      const user = await db.user.findUnique({ where: { email: credentials.email } });
      const hash =
        user?.passwordHash ?? (await (dummyHash ??= hashPassword(randomBytes(32).toString("hex"))));
      const valid = await bcrypt.compare(credentials.password, hash);
      if (!user || !valid) {
        throw new HttpError(401, "INVALID_CREDENTIALS", "The email or password is incorrect.");
      }
      const { id, name, email, role } = user;
      return db.$transaction(async (tx) => {
        await tx.session.deleteMany({ where: { userId: id, expiresAt: { lte: new Date() } } });
        return startSession(tx, { id, name, email, role });
      });
    },
    async logout(response: Response, token: unknown) {
      const claims = parseToken(token);
      if (claims) await db.session.deleteMany({ where: { id: claims.jti, userId: claims.sub } });
      response.clearCookie(cookieName, cookieOptions);
    },
    cookieName,
  };
}

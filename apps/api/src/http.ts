import { randomUUID } from "node:crypto";
import type { ErrorRequestHandler, RequestHandler, Response } from "express";
import { ZodError, type ZodType } from "zod";

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function send<T>(response: Response, data: T, status = 200) {
  response.status(status).json({ data });
}

export function read<T>(schema: ZodType<T>, value: unknown) {
  return schema.parse(value);
}

export const requestId: RequestHandler = (_request, response, next) => {
  response.set("X-Request-Id", randomUUID());
  response.set("Cache-Control", "no-store");
  next();
};

export function checkOrigin(origin: string): RequestHandler {
  return (request, _response, next) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method) && request.get("Origin") !== origin) {
      throw new HttpError(403, "ORIGIN_DENIED", "The request origin is not permitted.");
    }
    next();
  };
}

export const handleError: ErrorRequestHandler = (error: unknown, _request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }
  if (error instanceof ZodError) {
    response.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Check the highlighted fields and try again.",
        issues: error.issues.map(({ path, message }) => ({ field: path.join("."), message })),
      },
    });
    return;
  }
  if (error instanceof HttpError) {
    response.status(error.status).json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (typeof error === "object" && error && "type" in error) {
    const bodyErrors: Record<string, [number, string, string]> = {
      "entity.parse.failed": [400, "INVALID_JSON", "Send a valid JSON body."],
      "entity.too.large": [413, "PAYLOAD_TOO_LARGE", "The request body is too large."],
      "encoding.unsupported": [415, "UNSUPPORTED_ENCODING", "The body encoding is unsupported."],
      "charset.unsupported": [415, "UNSUPPORTED_CHARSET", "The character set is unsupported."],
    };
    const match = bodyErrors[String(error.type)];
    if (match) {
      const [status, code, message] = match;
      response.status(status).json({ error: { code, message } });
      return;
    }
  }
  // Raw database and parser errors can contain private request data.
  console.error({
    requestId: response.getHeader("X-Request-Id"),
    error: error instanceof Error ? error.name : "UnknownError",
    code: typeof error === "object" && error && "code" in error ? error.code : undefined,
  });
  response.status(500).json({
    error: { code: "INTERNAL_ERROR", message: "Something went wrong. Please try again." },
  });
};

export const SESSION_EXPIRED = "relay:session-expired";

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string,
    public readonly issues: { field: string; message: string }[] = [],
  ) {
    super(message);
  }
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set("Accept", "application/json");
  if (options.body) headers.set("Content-Type", "application/json");
  let response;
  try {
    response = await fetch(`/api${path}`, { ...options, headers, credentials: "same-origin" });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new ApiError(
      "Could not reach Relay. Check your connection and try again.",
      0,
      "NETWORK_ERROR",
    );
  }
  if (response.status === 204) return undefined as T;
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith("/auth/")) {
      window.dispatchEvent(new Event(SESSION_EXPIRED));
    }
    throw new ApiError(
      body?.error?.message ?? "The request could not be completed. Please try again.",
      response.status,
      body?.error?.code ?? "REQUEST_FAILED",
      body?.error?.issues,
    );
  }
  if (!body || !("data" in body)) {
    throw new ApiError(
      "Relay received an unexpected response. Please try again.",
      502,
      "BAD_RESPONSE",
    );
  }
  return body as T;
}

export async function data<T>(path: string, options?: RequestInit) {
  return (await api<{ data: T }>(path, options)).data;
}

export function problem(error: unknown) {
  return error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
}

export function json(method: string, value: object): RequestInit {
  return { method, body: JSON.stringify(value) };
}

import { z } from "zod";

export type EmailMessage = {
  id: string;
  sender: string;
  recipient: string;
  subject: string;
  body: string;
};

export type EmailDelivery = (message: EmailMessage) => Promise<string>;

export class EmailDeliveryError extends Error {
  constructor(
    public readonly code: string,
    public readonly retryAfterMs = 0,
  ) {
    super(code);
  }
}

const acceptedEmail = z.object({ id: z.uuid() });

export function resendDelivery(apiKey: string, request = fetch): EmailDelivery {
  return async ({ id, sender, recipient, subject, body }) => {
    const response = await request("https://api.resend.com/emails", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `relay-ticket-email/${id}`,
      },
      body: JSON.stringify({ from: sender, to: [recipient], subject, text: body }),
    });
    if (!response.ok) {
      const retryAfterSeconds = Number(response.headers.get("Retry-After"));
      await response.body?.cancel();
      throw new EmailDeliveryError(
        `PROVIDER_HTTP_${response.status}`,
        Number.isFinite(retryAfterSeconds)
          ? Math.min(3600, Math.max(0, retryAfterSeconds)) * 1000
          : 0,
      );
    }

    const result = acceptedEmail.safeParse(await response.json());
    if (!result.success) throw new EmailDeliveryError("INVALID_PROVIDER_RESPONSE");
    return result.data.id;
  };
}

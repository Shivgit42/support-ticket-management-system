import { z } from "zod";

export const statuses = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"] as const;
export const priorities = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
export const categories = ["ACCOUNT", "BILLING", "TECHNICAL", "FEATURE_REQUEST", "OTHER"] as const;
export type Status = (typeof statuses)[number];
export type Priority = (typeof priorities)[number];
export type Category = (typeof categories)[number];
export type Role = "USER" | "ADMIN";

export function ticketReference(number: number) {
  return `RLY-${String(number).padStart(4, "0")}`;
}

export const transitions: Record<Status, readonly Status[]> = {
  OPEN: ["IN_PROGRESS", "RESOLVED"],
  IN_PROGRESS: ["OPEN", "RESOLVED"],
  RESOLVED: ["OPEN", "CLOSED"],
  CLOSED: ["OPEN"],
};

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
const plainText = z
  .string()
  .trim()
  .refine((value) => !value.includes("\0"), "Text contains an invalid character.");
const password = z
  .string()
  .refine(
    (value) => new TextEncoder().encode(value).length <= 72,
    "Passwords must be at most 72 bytes.",
  );
export const registration = z.strictObject({
  name: plainText.min(2).max(80),
  email,
  password: password.min(12),
});
export const login = z.strictObject({ email, password: password.min(1) });
export const ticketInput = z.strictObject({
  title: plainText.min(5).max(140),
  description: plainText.min(10).max(5000),
  category: z.enum(categories),
  priority: z.enum(priorities),
});
const hasFields = (object: object) => Object.keys(object).length > 0;
export const ticketEdit = ticketInput.partial().refine(hasFields, "Provide at least one change.");
export const ticketTriage = z
  .strictObject({ status: z.enum(statuses).optional(), priority: z.enum(priorities).optional() })
  .refine(hasFields, "Provide at least one change.");
export const commentInput = z.strictObject({ body: plainText.min(1).max(2000) });
export const ticketId = z.uuid();
const positiveInt = z
  .string()
  .regex(/^[1-9]\d{0,5}$/)
  .transform(Number);
export const listInput = z.strictObject({
  q: plainText.max(100).optional(),
  status: z.enum(statuses).optional(),
  priority: z.enum(priorities).optional(),
  category: z.enum(categories).optional(),
  page: positiveInt.pipe(z.number().max(10000)).default(1),
  pageSize: positiveInt.pipe(z.number().max(50)).default(10),
  sort: z.enum(["newest", "oldest", "updated", "priority"]).default("newest"),
});

export type Account = { id: string; name: string; email: string; role: Role };
export type Actor = Pick<Account, "id" | "name" | "role">;
export type Ticket = z.infer<typeof ticketInput> & {
  id: string;
  number: number;
  status: Status;
  createdAt: string;
  updatedAt: string;
  owner: Actor;
};
export type Comment = {
  id: string;
  body: string;
  createdAt: string;
  author: Actor;
};
export type Activity = {
  id: string;
  type:
    | "TICKET_CREATED"
    | "TICKET_UPDATED"
    | "STATUS_CHANGED"
    | "COMMENT_ADDED"
    | "TICKET_RESOLVED"
    | "TICKET_DELETED";
  details: { from?: string; to?: string; fields?: string[]; commentId?: string };
  createdAt: string;
  actor: Actor;
};
export type TicketDetail = Ticket & { comments: Comment[]; activity: Activity[] };
export type TicketList = {
  data: Ticket[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
};
export type DashboardStats = {
  total: number;
  byStatus: Record<Status, number>;
  byPriority: Record<Priority, number>;
};

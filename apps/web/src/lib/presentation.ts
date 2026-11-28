import type { Category, Priority, Status } from "@relay/contracts";
export { ticketReference } from "@relay/contracts";

export const statusLabels: Record<Status, string> = {
  OPEN: "Open",
  IN_PROGRESS: "In progress",
  RESOLVED: "Resolved",
  CLOSED: "Closed",
};
export const priorityLabels: Record<Priority, string> = {
  LOW: "Low",
  MEDIUM: "Medium",
  HIGH: "High",
  URGENT: "Urgent",
};
export const categoryLabels: Record<Category, string> = {
  ACCOUNT: "Account",
  BILLING: "Billing",
  TECHNICAL: "Technical",
  FEATURE_REQUEST: "Feature request",
  OTHER: "Other",
};
export const shortDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
export const fullDate = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});
export const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0])
    .join("")
    .toUpperCase();

import type { Priority, Status } from "@relay/contracts";
import { priorityLabels, statusLabels } from "@/lib/presentation";

const priorityLevel: Record<Priority, number> = { LOW: 1, MEDIUM: 2, HIGH: 3, URGENT: 4 };

export function StatusPill({ status }: { status: Status }) {
  return (
    <span className={`status-pill status-${status.toLowerCase()}`}>
      <i aria-hidden="true" />
      {statusLabels[status]}
    </span>
  );
}

export function PriorityMark({ priority }: { priority: Priority }) {
  return (
    <span className={`priority-mark priority-${priority.toLowerCase()}`}>
      <span className="priority-bars" aria-hidden="true">
        {[1, 2, 3, 4].map((bar) => (
          <i key={bar} className={bar <= priorityLevel[priority] ? "filled" : ""} />
        ))}
      </span>
      {priorityLabels[priority]}
    </span>
  );
}

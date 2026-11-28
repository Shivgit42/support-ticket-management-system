"use client";

import { CheckCircle2, CircleDot, Clock3, Layers3 } from "lucide-react";
import { priorities } from "@relay/contracts";
import { statusLabels } from "@/lib/presentation";
import { useStats } from "@/lib/queries";
import { ErrorState } from "./feedback";
import { PriorityMark } from "./ticket-labels";
import { TicketQueue } from "./ticket-queue";
import { useAccount } from "./workspace";

export function Dashboard() {
  const admin = useAccount().role === "ADMIN";
  const stats = useStats();
  const cards = [
    { label: "Total tickets", value: stats.data?.total, icon: Layers3, color: "indigo" },
    { label: statusLabels.OPEN, value: stats.data?.byStatus.OPEN, icon: CircleDot, color: "blue" },
    {
      label: statusLabels.IN_PROGRESS,
      value: stats.data?.byStatus.IN_PROGRESS,
      icon: Clock3,
      color: "amber",
    },
    {
      label: statusLabels.RESOLVED,
      value: stats.data?.byStatus.RESOLVED,
      icon: CheckCircle2,
      color: "green",
    },
  ];

  return (
    <div className="page-stack">
      <div className="page-heading">
        <h1>{admin ? "Support overview" : "Your support overview"}</h1>
        <p>
          {admin
            ? "Monitor the queue and keep requests moving."
            : "See the status of your requests and pick up the conversation."}
        </p>
      </div>
      {stats.isError ? (
        <div className="panel">
          <ErrorState error={stats.error} retry={() => void stats.refetch()} />
        </div>
      ) : (
        <section className="stats-grid" aria-label="Ticket statistics" aria-busy={stats.isPending}>
          {cards.map(({ label, value, icon: Icon, color }) => (
            <div key={label} className="panel stat-card">
              <div>
                <p>{label}</p>
                <strong>{value === undefined ? "…" : value.toLocaleString()}</strong>
              </div>
              <span className={`icon-tile tile-${color}`}>
                <Icon size={20} aria-hidden="true" />
              </span>
            </div>
          ))}
        </section>
      )}
      {admin && stats.data && (
        <section className="panel priority-summary" aria-label="Tickets by priority">
          <h2>Tickets by priority</h2>
          <div className="priority-grid">
            {[...priorities].reverse().map((priority) => {
              const count = stats.data.byPriority[priority];
              const percent = stats.data.total ? (100 * count) / stats.data.total : 0;
              return (
                <div key={priority} className="priority-group">
                  <div>
                    <PriorityMark priority={priority} />
                    <strong>{count}</strong>
                  </div>
                  <div className={`meter priority-${priority.toLowerCase()}`} aria-hidden="true">
                    <span style={{ width: `${percent}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
      <TicketQueue admin={admin} summary />
    </div>
  );
}

export function TicketsPage({ notice }: { notice?: string }) {
  const admin = useAccount().role === "ADMIN";
  return (
    <div className="page-stack">
      <div className="page-heading">
        <h1>{admin ? "Ticket queue" : "My tickets"}</h1>
        <p>
          {admin
            ? "Search, prioritize, and resolve support tickets."
            : "Find every support request you’ve submitted."}
        </p>
      </div>
      {notice && (
        <p className="success-message" role="status">
          {notice}
        </p>
      )}
      <TicketQueue admin={admin} />
    </div>
  );
}

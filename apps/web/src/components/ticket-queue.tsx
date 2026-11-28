"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Ellipsis,
  Lightbulb,
  Monitor,
  Plus,
  Search,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  categories,
  priorities,
  statuses,
  type Category,
  type Status,
  type TicketList,
} from "@relay/contracts";
import { api } from "@/lib/api";
import {
  categoryLabels,
  initials,
  priorityLabels,
  shortDate,
  statusLabels,
  ticketReference,
} from "@/lib/presentation";
import { ticketListKey } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { Empty, ErrorState, Loading } from "./feedback";
import { PriorityMark, StatusPill } from "./ticket-labels";
import { Button } from "./ui/button";
import { Input, Select } from "./ui/input";

const categoryIcons = {
  ACCOUNT: UserRound,
  BILLING: CreditCard,
  TECHNICAL: Monitor,
  FEATURE_REQUEST: Lightbulb,
  OTHER: Ellipsis,
};

export function TicketQueue({ admin, summary = false }: { admin: boolean; summary?: boolean }) {
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [status, setStatus] = useState<Status | "">("");
  const [priority, setPriority] = useState("");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = setTimeout(() => setTerm(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);

  const query = new URLSearchParams({ page: String(page), pageSize: "10", sort });
  if (term) query.set("q", term);
  if (status) query.set("status", status);
  if (priority) query.set("priority", priority);
  if (category) query.set("category", category);
  const queryString = query.toString();
  const result = useQuery({
    queryKey: [...ticketListKey, queryString],
    queryFn: ({ signal }) => api<TicketList>(`/tickets?${queryString}`, { signal }),
    placeholderData: keepPreviousData,
  });
  const filtered = !!(search.trim() || status || priority || category);
  const { data: rows, meta } = result.data ?? { data: [], meta: undefined };

  function resetFilters() {
    setSearch("");
    setTerm("");
    setStatus("");
    setPriority("");
    setCategory("");
    setSort("newest");
    setPage(1);
  }

  return (
    <section className="panel queue-panel" aria-labelledby="queue-title">
      <div className="queue-title-row">
        <div>
          <h2 id="queue-title">
            {summary ? (admin ? "Recent tickets" : "Your tickets") : "All tickets"}
          </h2>
          <p>
            {admin
              ? "Review and manage requests across your workspace."
              : "Follow the progress of your support requests."}
          </p>
        </div>
        {summary && (
          <Button asChild variant="outline" size="sm">
            <Link href="/tickets">View all tickets</Link>
          </Button>
        )}
      </div>
      <div className="status-tabs" role="group" aria-label="Filter by status">
        {(["", ...statuses] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={status === value}
            className={cn("status-tab", status === value && "tab-active")}
            onClick={() => {
              setStatus(value);
              setPage(1);
            }}
          >
            {value ? statusLabels[value] : "All statuses"}
          </button>
        ))}
      </div>
      <div className="filter-bar">
        <div className="search-control">
          <Search size={17} aria-hidden="true" />
          <Input
            type="search"
            aria-label="Search tickets"
            placeholder={admin ? "Search tickets or requesters…" : "Search tickets…"}
            value={search}
            maxLength={100}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className="filter-selects">
          <Select
            aria-label="Filter by priority"
            value={priority}
            onChange={(event) => {
              setPriority(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All priorities</option>
            {priorities.map((value) => (
              <option key={value} value={value}>
                {priorityLabels[value]}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Filter by category"
            value={category}
            onChange={(event) => {
              setCategory(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All categories</option>
            {categories.map((value) => (
              <option key={value} value={value}>
                {categoryLabels[value]}
              </option>
            ))}
          </Select>
          <div className="sort-control">
            <Select
              aria-label="Sort tickets"
              value={sort}
              onChange={(event) => {
                setSort(event.target.value);
                setPage(1);
              }}
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="updated">Recently updated</option>
              <option value="priority">Highest priority</option>
            </Select>
            <ChevronDown size={14} aria-hidden="true" />
          </div>
        </div>
      </div>
      {result.isPending ? (
        <Loading label="Loading tickets…" />
      ) : result.isError ? (
        <ErrorState error={result.error} retry={() => void result.refetch()} />
      ) : rows.length === 0 ? (
        <Empty
          title={
            filtered
              ? "No matching tickets"
              : page > 1
                ? "No tickets on this page"
                : "No tickets yet"
          }
          description={
            filtered
              ? "Try a different search or clear your filters."
              : admin
                ? "New requests will appear here when they’re submitted."
                : "When you submit a support request, its updates will appear here."
          }
          action={
            filtered ? (
              <Button variant="outline" onClick={resetFilters}>
                Clear filters
              </Button>
            ) : page > 1 ? (
              <Button variant="outline" onClick={() => setPage(1)}>
                First page
              </Button>
            ) : admin ? null : (
              <Button asChild>
                <Link href="/tickets/new">
                  <Plus size={17} aria-hidden="true" /> Create a ticket
                </Link>
              </Button>
            )
          }
        />
      ) : (
        <div
          className="table-scroll"
          tabIndex={0}
          role="region"
          aria-label="Support tickets"
          aria-busy={result.isPlaceholderData}
        >
          <table className="ticket-table">
            <caption className="sr-only">
              {admin ? "Tickets across all requesters" : "Your submitted tickets"}
            </caption>
            <thead>
              <tr>
                <th scope="col">Ticket</th>
                {admin && <th scope="col">Requester</th>}
                <th scope="col">Status</th>
                <th scope="col">Priority</th>
                <th scope="col">Updated</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((ticket) => (
                <tr key={ticket.id}>
                  <td>
                    <Link className="ticket-subject" href={`/tickets/${ticket.id}`}>
                      <CategoryIcon category={ticket.category} />
                      <span>
                        <strong>{ticket.title}</strong>
                        <small>
                          {ticketReference(ticket.number)} <span aria-hidden="true">·</span>{" "}
                          {categoryLabels[ticket.category]}
                        </small>
                      </span>
                    </Link>
                  </td>
                  {admin && (
                    <td>
                      <div className="requester-cell">
                        <span className="avatar avatar-small" aria-hidden="true">
                          {initials(ticket.owner.name)}
                        </span>
                        <span>{ticket.owner.name}</span>
                      </div>
                    </td>
                  )}
                  <td>
                    <StatusPill status={ticket.status} />
                  </td>
                  <td>
                    <PriorityMark priority={ticket.priority} />
                  </td>
                  <td className="time-cell">
                    <time dateTime={ticket.updatedAt}>
                      {shortDate.format(new Date(ticket.updatedAt))}
                    </time>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {meta && (
        <div className="pagination">
          <span role="status">
            {meta.total === 0
              ? "0 tickets"
              : rows.length === 0
                ? `${meta.total} tickets total`
                : `${(meta.page - 1) * meta.pageSize + 1}–${(meta.page - 1) * meta.pageSize + rows.length} of ${meta.total} tickets`}
          </span>
          <div>
            <Button
              variant="outline"
              size="icon"
              aria-label="Previous page"
              disabled={page === 1 || result.isPlaceholderData}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft size={17} />
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Next page"
              disabled={page >= meta.totalPages || result.isPlaceholderData}
              onClick={() => setPage(page + 1)}
            >
              <ChevronRight size={17} />
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

function CategoryIcon({ category }: { category: Category }) {
  const Icon = categoryIcons[category];
  return (
    <span className="category-icon" aria-hidden="true">
      <Icon size={17} />
    </span>
  );
}

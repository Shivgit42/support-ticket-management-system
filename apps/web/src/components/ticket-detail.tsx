"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import {
  Activity as ActivityIcon,
  CheckCircle2,
  CircleDot,
  Clock3,
  FileText,
  MessageSquare,
  Pencil,
  Send,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import {
  commentInput,
  priorities,
  transitions,
  type Activity,
  type Comment,
  type Priority,
  type Status,
  type Ticket,
  type TicketDetail,
} from "@relay/contracts";
import { ApiError, api, data, json } from "@/lib/api";
import {
  categoryLabels,
  fullDate,
  initials,
  priorityLabels,
  statusLabels,
  ticketReference,
} from "@/lib/presentation";
import { detailKey, statsKey, ticketListKey, useTicket } from "@/lib/queries";
import { Empty, ErrorMessage, ErrorState, Loading } from "./feedback";
import { Field } from "./field";
import { PriorityMark, StatusPill } from "./ticket-labels";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "./ui/dialog";
import { Select, Textarea } from "./ui/input";
import { useAccount } from "./workspace";

export function TicketDetailPage({ id, notice }: { id: string; notice?: string }) {
  const account = useAccount();
  const result = useTicket(id);
  const [activeTab, setActiveTab] = useState<"conversation" | "activity">("conversation");
  if (result.isPending)
    return (
      <div className="panel">
        <Loading label="Loading ticket…" />
      </div>
    );
  if (result.isError) {
    return (
      <div className="panel">
        {result.error instanceof ApiError && result.error.status === 404 ? (
          <Empty
            title="Ticket unavailable"
            description="This ticket could not be found."
            action={
              <Button asChild>
                <Link href="/tickets">Back to tickets</Link>
              </Button>
            }
          />
        ) : (
          <ErrorState error={result.error} retry={() => void result.refetch()} />
        )}
      </div>
    );
  }
  const ticket = result.data;
  const admin = account.role === "ADMIN";
  const mayEdit = !admin && ticket.status === "OPEN";
  return (
    <div className="page-stack">
      <div className="page-heading detail-heading">
        <div>
          <div className="detail-path">
            <Link href="/tickets">{admin ? "Ticket queue" : "My tickets"}</Link>
            <span aria-hidden="true">/</span>
            <span>{ticketReference(ticket.number)}</span>
          </div>
          <h1>{ticket.title}</h1>
          <div className="detail-heading-meta">
            <StatusPill status={ticket.status} />
            <PriorityMark priority={ticket.priority} />
          </div>
        </div>
        {mayEdit && (
          <div className="detail-actions">
            <Button asChild variant="outline">
              <Link href={`/tickets/${id}/edit`}>
                <Pencil size={16} aria-hidden="true" /> Edit ticket
              </Link>
            </Button>
            <DeleteTicket ticket={ticket} />
          </div>
        )}
      </div>
      {notice && (
        <p className="success-message" role="status">
          {notice}
        </p>
      )}
      <div className="detail-grid">
        <div className="detail-body">
          <section className="panel panel-padding" aria-labelledby="description-title">
            <h2 id="description-title" className="heading-with-icon">
              <FileText size={18} aria-hidden="true" /> Description
            </h2>
            <p className="long-text description">{ticket.description}</p>
          </section>
          <section className="panel detail-tabs">
            <div className="status-tabs" role="group" aria-label="Ticket details view">
              <button
                type="button"
                className={`status-tab ${activeTab === "conversation" ? "tab-active" : ""}`}
                aria-pressed={activeTab === "conversation"}
                onClick={() => setActiveTab("conversation")}
              >
                <MessageSquare size={16} aria-hidden="true" /> Conversation{" "}
                <span className="label-count">{ticket.comments.length}</span>
              </button>
              <button
                type="button"
                className={`status-tab ${activeTab === "activity" ? "tab-active" : ""}`}
                aria-pressed={activeTab === "activity"}
                onClick={() => setActiveTab("activity")}
              >
                <ActivityIcon size={16} aria-hidden="true" /> Activity
              </button>
            </div>
            <div hidden={activeTab !== "conversation"}>
              <Conversation id={id} comments={ticket.comments} />
            </div>
            <div hidden={activeTab !== "activity"}>
              <Timeline activity={ticket.activity} />
            </div>
          </section>
        </div>
        <aside className="detail-side">
          <section className="panel panel-padding ticket-properties" aria-label="Ticket properties">
            <h2>Ticket details</h2>
            <dl>
              <Property label="Requester">
                <span className="requester-cell">
                  <span className="avatar avatar-small" aria-hidden="true">
                    {initials(ticket.owner.name)}
                  </span>
                  {ticket.owner.name}
                </span>
              </Property>
              <Property label="Category">{categoryLabels[ticket.category]}</Property>
              <Property label="Created">
                <Timestamp date={ticket.createdAt} />
              </Property>
              <Property label="Last updated">
                <Timestamp date={ticket.updatedAt} />
              </Property>
            </dl>
          </section>
          {admin && <Triage ticket={ticket} key={ticket.id} />}
        </aside>
      </div>
    </div>
  );
}

function Property({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Timestamp({ date }: { date: string }) {
  return <time dateTime={date}>{fullDate.format(new Date(date))}</time>;
}

function Conversation({ id, comments }: { id: string; comments: Comment[] }) {
  const client = useQueryClient();
  const [failure, setFailure] = useState<unknown>(null);
  const [posted, setPosted] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<{ body: string }>({
    defaultValues: { body: "" },
    resolver: zodResolver(commentInput),
  });

  async function submit(input: { body: string }) {
    setFailure(null);
    setPosted(false);
    try {
      await data<Comment>(`/tickets/${id}/comments`, json("POST", input));
      reset();
      setPosted(true);
      await Promise.all([
        client.invalidateQueries({ queryKey: detailKey(id) }),
        client.invalidateQueries({ queryKey: ticketListKey }),
      ]);
    } catch (error) {
      setFailure(error);
    }
  }

  return (
    <>
      {comments.length === 0 ? (
        <Empty title="No replies yet" description="Add a comment to start the conversation." />
      ) : (
        <ol className="comments">
          {comments.map(({ id, author, body, createdAt }) => (
            <li className="comment" key={id}>
              <span
                className={`avatar ${author.role === "ADMIN" ? "avatar-admin" : ""}`}
                aria-hidden="true"
              >
                {initials(author.name)}
              </span>
              <div>
                <div className="comment-top">
                  <strong>{author.name}</strong>
                  <span className="role-chip">
                    {author.role === "ADMIN" ? "Admin" : "Requester"}
                  </span>
                  <Timestamp date={createdAt} />
                </div>
                <p className="long-text">{body}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
      <form className="reply-form form-stack" onSubmit={handleSubmit(submit)} noValidate>
        <Field id="reply" label="Add a reply" error={errors.body?.message}>
          <Textarea
            id="reply"
            rows={4}
            placeholder="Write your reply…"
            maxLength={2000}
            aria-invalid={!!errors.body}
            aria-describedby={errors.body ? "reply-help" : undefined}
            {...register("body", { onChange: () => setPosted(false) })}
          />
        </Field>
        {failure !== null && <ErrorMessage error={failure} />}
        <div className="form-actions">
          {posted && (
            <span className="success-inline" role="status">
              Reply posted.
            </span>
          )}
          <Button type="submit" disabled={isSubmitting}>
            <Send size={16} aria-hidden="true" /> {isSubmitting ? "Posting…" : "Post reply"}
          </Button>
        </div>
      </form>
    </>
  );
}

const activityLabels: Record<Activity["type"], string> = {
  TICKET_CREATED: "Ticket created",
  TICKET_UPDATED: "Ticket updated",
  STATUS_CHANGED: "Status changed",
  COMMENT_ADDED: "Reply added",
  TICKET_RESOLVED: "Ticket resolved",
  TICKET_DELETED: "Ticket deleted",
};
const fieldLabels: Record<string, string> = {
  title: "subject",
  description: "description",
  category: "category",
  priority: "priority",
};

function eventDescription({ type, details }: Activity) {
  if (type === "STATUS_CHANGED" && details.from && details.to) {
    return `${statusLabels[details.from as Status]} to ${statusLabels[details.to as Status]}`;
  }
  if (type === "TICKET_UPDATED" && details.from && details.to) {
    return `Priority changed from ${priorityLabels[details.from as Priority]} to ${priorityLabels[details.to as Priority]}.`;
  }
  if (details.fields?.length)
    return `Updated ${details.fields.map((field) => fieldLabels[field] ?? field).join(", ")}.`;
}

function Timeline({ activity }: { activity: Activity[] }) {
  return (
    <ol className="timeline">
      {activity.map((event) => {
        const Icon =
          event.type === "STATUS_CHANGED"
            ? Clock3
            : event.type === "TICKET_RESOLVED"
              ? CheckCircle2
              : event.type === "COMMENT_ADDED"
                ? MessageSquare
                : CircleDot;
        const description = eventDescription(event);
        return (
          <li key={event.id}>
            <span className="timeline-icon">
              <Icon size={15} aria-hidden="true" />
            </span>
            <div>
              <strong>{activityLabels[event.type]}</strong>
              {description && <p>{description}</p>}
              <small>
                {event.actor.name} <span aria-hidden="true">·</span>{" "}
                <Timestamp date={event.createdAt} />
              </small>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Triage({ ticket }: { ticket: TicketDetail }) {
  const client = useQueryClient();
  const [selectedStatus, setSelectedStatus] = useState<Status>();
  const [selectedPriority, setSelectedPriority] = useState<Priority>();
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const allowedStatuses = [ticket.status, ...transitions[ticket.status]];
  const status =
    selectedStatus && allowedStatuses.includes(selectedStatus) ? selectedStatus : ticket.status;
  const priority = selectedPriority ?? ticket.priority;
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setFailure(null);
    setSaved(false);
    setSaving(true);
    try {
      const updated = await data<Ticket>(
        `/admin/tickets/${ticket.id}`,
        json("PATCH", {
          ...(status !== ticket.status ? { status } : {}),
          ...(priority !== ticket.priority ? { priority } : {}),
        }),
      );
      client.setQueryData<TicketDetail>(
        detailKey(ticket.id),
        (current) => current && { ...current, ...updated },
      );
      setSelectedStatus(undefined);
      setSelectedPriority(undefined);
      setSaved(true);
      await Promise.all([
        client.invalidateQueries({ queryKey: detailKey(ticket.id) }),
        client.invalidateQueries({ queryKey: statsKey }),
        client.invalidateQueries({ queryKey: ticketListKey }),
      ]);
    } catch (error) {
      setFailure(error);
    } finally {
      setSaving(false);
    }
  }
  return (
    <form className="panel panel-padding form-stack" onSubmit={submit}>
      <h2>Manage ticket</h2>
      <Field id="triage-status" label="Status">
        <Select
          id="triage-status"
          value={status}
          disabled={saving}
          onChange={(event) => {
            setSaved(false);
            setSelectedStatus(event.target.value as Status);
          }}
        >
          {allowedStatuses.map((value) => (
            <option key={value} value={value}>
              {statusLabels[value]}
            </option>
          ))}
        </Select>
      </Field>
      <Field id="triage-priority" label="Priority">
        <Select
          id="triage-priority"
          value={priority}
          disabled={saving}
          onChange={(event) => {
            setSaved(false);
            setSelectedPriority(event.target.value as Priority);
          }}
        >
          {priorities.map((value) => (
            <option key={value} value={value}>
              {priorityLabels[value]}
            </option>
          ))}
        </Select>
      </Field>
      {failure !== null && <ErrorMessage error={failure} />}
      {saved && (
        <span className="success-inline" role="status">
          Ticket updated.
        </span>
      )}
      <Button
        type="submit"
        disabled={saving || (status === ticket.status && priority === ticket.priority)}
      >
        {saving ? "Saving…" : "Save changes"}
      </Button>
    </form>
  );
}

function DeleteTicket({ ticket }: { ticket: TicketDetail }) {
  const client = useQueryClient();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  async function remove() {
    setDeleting(true);
    setFailure(null);
    try {
      await api(`/tickets/${ticket.id}`, { method: "DELETE" });
      await Promise.all([
        client.invalidateQueries({ queryKey: statsKey }),
        client.invalidateQueries({ queryKey: ticketListKey }),
      ]);
      router.replace("/tickets?notice=deleted");
    } catch (error) {
      setFailure(error);
      setDeleting(false);
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!deleting) {
          setOpen(value);
          setFailure(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" className="delete-trigger">
          <Trash2 size={16} aria-hidden="true" /> Delete
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Delete this ticket?</DialogTitle>
        <DialogDescription>
          {ticketReference(ticket.number)} will be removed from the ticket queue.
        </DialogDescription>
        {failure !== null && <ErrorMessage error={failure} />}
        <div className="form-actions">
          <DialogClose asChild>
            <Button variant="outline" disabled={deleting}>
              Cancel
            </Button>
          </DialogClose>
          <Button variant="destructive" onClick={remove} disabled={deleting}>
            {deleting ? "Deleting…" : "Delete ticket"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

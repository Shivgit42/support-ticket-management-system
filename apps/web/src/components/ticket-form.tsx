"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { CircleHelp } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { categories, priorities, ticketInput, type Ticket } from "@relay/contracts";
import type { z } from "zod";
import { ApiError, data, json } from "@/lib/api";
import { categoryLabels, priorityLabels, ticketReference } from "@/lib/presentation";
import { detailKey, statsKey, ticketListKey, useTicket } from "@/lib/queries";
import { Empty, ErrorMessage, ErrorState, Loading } from "./feedback";
import { Field } from "./field";
import { Button } from "./ui/button";
import { Input, Select, Textarea } from "./ui/input";
import { useAccount } from "./workspace";

type TicketFields = z.infer<typeof ticketInput>;

export function NewTicketPage() {
  const account = useAccount();
  if (account.role !== "USER") return <TicketFormUnavailable />;
  return <TicketForm />;
}

export function EditTicketPage({ id }: { id: string }) {
  const account = useAccount();
  const ticket = useTicket(id);
  if (ticket.isPending)
    return (
      <div className="panel">
        <Loading label="Loading ticket…" />
      </div>
    );
  if (ticket.isError)
    return (
      <div className="panel">
        <ErrorState error={ticket.error} retry={() => void ticket.refetch()} />
      </div>
    );
  if (account.role !== "USER" || ticket.data.status !== "OPEN")
    return <TicketFormUnavailable id={id} />;
  return <TicketForm ticket={ticket.data} key={ticket.data.id} />;
}

function TicketFormUnavailable({ id }: { id?: string }) {
  return (
    <div className="panel">
      <Empty
        title="Ticket form unavailable"
        description="Requesters can create tickets and edit their open requests."
        action={
          <Button asChild>
            <Link href={id ? `/tickets/${id}` : "/tickets"}>Back to tickets</Link>
          </Button>
        }
      />
    </div>
  );
}

function TicketForm({ ticket }: { ticket?: Ticket }) {
  const router = useRouter();
  const client = useQueryClient();
  const [failure, setFailure] = useState<unknown>(null);
  const defaultValues = ticket
    ? {
        title: ticket.title,
        description: ticket.description,
        category: ticket.category,
        priority: ticket.priority,
      }
    : ({
        title: "",
        description: "",
        category: "TECHNICAL",
        priority: "MEDIUM",
      } satisfies TicketFields);
  const {
    register,
    handleSubmit,
    formState: { dirtyFields, errors, isSubmitting, isDirty },
    setError,
  } = useForm<TicketFields>({ defaultValues, resolver: zodResolver(ticketInput) });
  const back = ticket ? `/tickets/${ticket.id}` : "/tickets";

  async function submit(input: TicketFields) {
    setFailure(null);
    try {
      const changes = ticket
        ? Object.fromEntries(
            Object.entries(input).filter(([field]) => dirtyFields[field as keyof TicketFields]),
          )
        : input;
      const saved = await data<Ticket>(
        ticket ? `/tickets/${ticket.id}` : "/tickets",
        json(ticket ? "PATCH" : "POST", changes),
      );
      await Promise.all([
        client.invalidateQueries({ queryKey: detailKey(saved.id) }),
        client.invalidateQueries({ queryKey: statsKey }),
        client.invalidateQueries({ queryKey: ticketListKey }),
      ]);
      router.push(`/tickets/${saved.id}?notice=${ticket ? "updated" : "created"}`);
    } catch (error) {
      if (error instanceof ApiError) {
        for (const { field, message } of error.issues) {
          if (
            field === "title" ||
            field === "description" ||
            field === "category" ||
            field === "priority"
          ) {
            setError(field, { message });
          }
        }
      }
      setFailure(error);
    }
  }

  return (
    <div className="page-stack">
      <div className="page-heading">
        {ticket && (
          <Link className="back-link" href={back}>
            {ticketReference(ticket.number)}
          </Link>
        )}
        <h1>{ticket ? "Edit ticket" : "Create a ticket"}</h1>
        <p>
          {ticket
            ? "Update the details of your open request."
            : "Tell the support team what you need help with."}
        </p>
      </div>
      <div className="detail-grid">
        <form className="panel panel-padding form-stack" onSubmit={handleSubmit(submit)} noValidate>
          <h2>Ticket details</h2>
          <Field id="title" label="Subject" error={errors.title?.message}>
            <Input
              id="title"
              placeholder="Briefly describe the issue"
              maxLength={140}
              aria-invalid={!!errors.title}
              aria-describedby={errors.title ? "title-help" : undefined}
              {...register("title")}
            />
          </Field>
          <div className="form-columns">
            <Field id="category" label="Category" error={errors.category?.message}>
              <Select
                id="category"
                aria-invalid={!!errors.category}
                aria-describedby={errors.category ? "category-help" : undefined}
                {...register("category")}
              >
                {categories.map((value) => (
                  <option key={value} value={value}>
                    {categoryLabels[value]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field id="priority" label="Priority" error={errors.priority?.message}>
              <Select
                id="priority"
                aria-invalid={!!errors.priority}
                aria-describedby={errors.priority ? "priority-help" : undefined}
                {...register("priority")}
              >
                {priorities.map((value) => (
                  <option key={value} value={value}>
                    {priorityLabels[value]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field
            id="description"
            label="Description"
            error={errors.description?.message}
            hint="Include what you expected to happen and what happened instead."
          >
            <Textarea
              id="description"
              rows={7}
              maxLength={5000}
              aria-invalid={!!errors.description}
              aria-describedby="description-help"
              {...register("description")}
            />
          </Field>
          {failure !== null && <ErrorMessage error={failure} />}
          <div className="form-actions">
            <Button asChild variant="outline">
              <Link href={back}>Cancel</Link>
            </Button>
            <Button type="submit" disabled={isSubmitting || (!!ticket && !isDirty)}>
              {isSubmitting ? "Saving…" : ticket ? "Save changes" : "Submit ticket"}
            </Button>
          </div>
        </form>
        <aside className="panel panel-padding form-help">
          <span className="icon-tile tile-blue">
            <CircleHelp size={21} aria-hidden="true" />
          </span>
          <h2>Help us troubleshoot</h2>
          <ul>
            <li>Include steps to reproduce the issue.</li>
            <li>Copy any error message you saw.</li>
            <li>Keep passwords and payment details private.</li>
          </ul>
        </aside>
      </div>
    </div>
  );
}

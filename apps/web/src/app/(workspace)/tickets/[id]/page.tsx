import { notFound } from "next/navigation";
import { ticketId } from "@relay/contracts";
import { TicketDetailPage } from "@/components/ticket-detail";

export const metadata = { title: "Ticket details" };
export default async function Detail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ notice?: string | string[] }>;
}) {
  const { id } = await params;
  const { notice } = await searchParams;
  if (!ticketId.safeParse(id).success) notFound();
  return (
    <TicketDetailPage
      id={id}
      notice={
        notice === "created"
          ? "Ticket submitted."
          : notice === "updated"
            ? "Ticket updated."
            : undefined
      }
    />
  );
}

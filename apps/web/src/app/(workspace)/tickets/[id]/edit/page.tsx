import { notFound } from "next/navigation";
import { ticketId } from "@relay/contracts";
import { EditTicketPage } from "@/components/ticket-form";

export const metadata = { title: "Edit ticket" };
export default async function Edit({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ticketId.safeParse(id).success) notFound();
  return <EditTicketPage id={id} />;
}

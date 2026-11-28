import { TicketsPage } from "@/components/dashboard";

export const metadata = { title: "Tickets" };
export default async function TicketListPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string | string[] }>;
}) {
  const { notice } = await searchParams;
  return <TicketsPage notice={notice === "deleted" ? "Ticket deleted." : undefined} />;
}

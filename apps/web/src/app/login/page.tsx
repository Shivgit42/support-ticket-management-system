import { ticketId } from "@relay/contracts";
import { AuthPage } from "@/components/auth-page";

export const metadata = { title: "Sign in" };
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { next } = await searchParams;
  const match = typeof next === "string" ? /^\/tickets\/([\da-f-]+)$/i.exec(next) : null;
  const id = ticketId.safeParse(match?.[1]);
  return <AuthPage mode="login" returnTo={id.success ? `/tickets/${id.data}` : undefined} />;
}

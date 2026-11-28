"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ChevronRight, LayoutDashboard, LogOut, Menu, Plus, Ticket, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Account } from "@relay/contracts";
import { api } from "@/lib/api";
import { initials } from "@/lib/presentation";
import { sessionKey, useSession } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { Brand } from "./brand";
import { ErrorMessage, ErrorState, Loading } from "./feedback";
import { Button } from "./ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from "./ui/dialog";

const AccountContext = createContext<Account | null>(null);

export function useAccount() {
  const account = useContext(AccountContext);
  if (!account) throw new Error("The workspace account is unavailable.");
  return account;
}

export function Workspace({ children }: { children: ReactNode }) {
  const session = useSession();
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    if (session.data === null) router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [router, session.data, path]);

  if (session.data === null) return null;

  if (session.isError && !session.data) {
    return (
      <main className="center-screen">
        <div className="panel">
          <ErrorState error={session.error} retry={() => void session.refetch()} />
        </div>
      </main>
    );
  }
  if (!session.data) {
    return (
      <main className="center-screen">
        <Loading label="Opening your workspace…" />
      </main>
    );
  }
  return (
    <AccountContext.Provider value={session.data}>
      <WorkspaceShell>{children}</WorkspaceShell>
    </AccountContext.Provider>
  );
}

function WorkspaceShell({ children }: { children: ReactNode }) {
  const account = useAccount();
  const admin = account.role === "ADMIN";
  const path = usePathname();
  const client = useQueryClient();
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const queueLabel = admin ? "Ticket queue" : "My tickets";
  const onDashboard = path === "/dashboard";
  const onNewTicket = path === "/tickets/new";
  const entries = [
    { label: "Overview", href: "/dashboard", icon: LayoutDashboard, current: onDashboard },
    { label: queueLabel, href: "/tickets", icon: Ticket, current: !onDashboard && !onNewTicket },
  ];

  async function signOut() {
    setSigningOut(true);
    setFailure(null);
    try {
      await api("/auth/logout", { method: "POST" });
      await client.cancelQueries();
      client.setQueryData(sessionKey, null);
      client.removeQueries({ queryKey: ["tickets"] });
      router.replace("/login");
    } catch (error) {
      setFailure(error);
      setSigningOut(false);
    }
  }

  function navigation() {
    return (
      <>
        <Link href="/dashboard" className="sidebar-brand" onClick={() => setMenu(false)}>
          <Brand />
        </Link>
        <nav className="sidebar-nav" aria-label="Workspace">
          {entries.map(({ label, href, icon: Icon, current }) => (
            <Link
              key={href}
              href={href}
              onClick={() => setMenu(false)}
              className={cn("nav-link", current && "nav-active")}
              aria-current={path === href ? "page" : undefined}
            >
              <Icon size={18} aria-hidden="true" />
              {label}
            </Link>
          ))}
          {!admin && (
            <Link
              href="/tickets/new"
              onClick={() => setMenu(false)}
              className={cn("nav-link", onNewTicket && "nav-active")}
              aria-current={onNewTicket ? "page" : undefined}
            >
              <Plus size={18} aria-hidden="true" /> New ticket
            </Link>
          )}
        </nav>
        <div className="sidebar-account">
          <div className="account-summary">
            <span className="avatar sidebar-avatar" aria-hidden="true">
              {initials(account.name)}
            </span>
            <div className="account-text">
              <strong>{account.name}</strong>
              <span>{admin ? "Administrator" : "Requester"}</span>
            </div>
            <button
              className="sidebar-logout"
              type="button"
              onClick={signOut}
              disabled={signingOut}
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut size={17} aria-hidden="true" />
            </button>
          </div>
        </div>
      </>
    );
  }

  return (
    <div className="workspace">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <aside className="sidebar desktop-sidebar">{navigation()}</aside>
      <div className="workspace-body">
        <header className="workspace-header">
          <div className="breadcrumb">
            <Dialog open={menu} onOpenChange={setMenu}>
              <DialogTrigger asChild>
                <Button
                  className="mobile-menu"
                  size="icon"
                  variant="ghost"
                  aria-label="Open workspace menu"
                >
                  <Menu size={21} aria-hidden="true" />
                </Button>
              </DialogTrigger>
              <DialogContent className="sidebar mobile-drawer" aria-describedby={undefined}>
                <DialogTitle className="sr-only">Workspace menu</DialogTitle>
                <DialogClose asChild>
                  <button className="drawer-close" aria-label="Close menu">
                    <X size={20} />
                  </button>
                </DialogClose>
                {navigation()}
              </DialogContent>
            </Dialog>
            <span>{admin ? "Admin workspace" : "Support workspace"}</span>
            <ChevronRight size={14} aria-hidden="true" />
            <strong>{onDashboard ? "Overview" : onNewTicket ? "New ticket" : queueLabel}</strong>
          </div>
          {!admin && !onNewTicket && (
            <Button asChild size="sm" className="header-create">
              <Link href="/tickets/new">
                <Plus size={16} aria-hidden="true" /> New ticket
              </Link>
            </Button>
          )}
        </header>
        <main className="workspace-main" id="main-content" tabIndex={-1}>
          {failure !== null && (
            <div className="mb-4">
              <ErrorMessage error={failure} />
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}

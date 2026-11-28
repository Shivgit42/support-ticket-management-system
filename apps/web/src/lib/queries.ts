"use client";

import { useQuery } from "@tanstack/react-query";
import type { Account, DashboardStats, TicketDetail } from "@relay/contracts";
import { ApiError, data } from "./api";

export const sessionKey = ["session"] as const;
export const ticketListKey = ["tickets", "list"] as const;
export const statsKey = ["tickets", "stats"] as const;
export const detailKey = (id: string) => ["tickets", "detail", id] as const;

export function useSession() {
  return useQuery({
    queryKey: sessionKey,
    queryFn: async ({ signal }) => {
      try {
        return await data<Account>("/auth/me", { signal });
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: 60_000,
  });
}

export function useStats() {
  return useQuery({
    queryKey: statsKey,
    queryFn: ({ signal }) => data<DashboardStats>("/tickets/stats", { signal }),
  });
}

export function useTicket(id: string) {
  return useQuery({
    queryKey: detailKey(id),
    queryFn: ({ signal }) => data<TicketDetail>(`/tickets/${id}`, { signal }),
  });
}

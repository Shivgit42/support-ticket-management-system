"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { ApiError, SESSION_EXPIRED } from "@/lib/api";
import { sessionKey } from "@/lib/queries";

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            retry: (count, error) =>
              count < 1 &&
              (!(error instanceof ApiError) || error.status >= 500 || error.status === 0),
          },
        },
      }),
  );
  useEffect(() => {
    const clear = () => {
      client.setQueryData(sessionKey, null);
      client.removeQueries({ queryKey: ["tickets"] });
    };
    window.addEventListener(SESSION_EXPIRED, clear);
    return () => window.removeEventListener(SESSION_EXPIRED, clear);
  }, [client]);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

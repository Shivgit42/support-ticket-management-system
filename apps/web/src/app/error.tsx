"use client";

import { ErrorState } from "@/components/feedback";

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <main className="center-screen">
      <div className="panel">
        <ErrorState error={error} retry={reset} />
      </div>
    </main>
  );
}

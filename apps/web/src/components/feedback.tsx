import { AlertCircle, Inbox, LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
import { problem } from "@/lib/api";
import { Button } from "./ui/button";

export function ErrorMessage({ error }: { error: unknown }) {
  return (
    <div className="error-message" role="alert">
      <AlertCircle size={17} aria-hidden="true" />
      <span>{problem(error)}</span>
    </div>
  );
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div className="state">
      <ErrorMessage error={error} />
      {retry && (
        <Button variant="outline" onClick={retry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="state state-loading" role="status">
      <LoaderCircle size={18} className="spinner" aria-hidden="true" />
      {label}
    </div>
  );
}

export function Empty({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="state empty-state">
      <span className="icon-tile">
        <Inbox size={22} aria-hidden="true" />
      </span>
      <div>
        <h3>{title}</h3>
        <p>{description}</p>
      </div>
      {action}
    </div>
  );
}

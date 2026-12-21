import type { ActivityStep } from "@one-inbox/shared";
import { Check, LoaderCircle, X } from "lucide-react";

/** The agent's steps, live while it works or as a finished list. */
export function Steps({ steps, running = false }: { steps: ActivityStep[]; running?: boolean }) {
  return (
    <ol className="space-y-1.5 text-sm" aria-live={running ? "polite" : undefined}>
      {steps.map((step) => (
        <li key={step.id} className="animate-arrive flex items-baseline gap-2">
          <StepIcon status={step.status} />
          <span className="min-w-0">{step.label}{step.detail && <span className="ml-1.5 text-xs text-ink-3">{step.detail}</span>}</span>
        </li>
      ))}
      {running && !steps.some((step) => step.status === "running") && (
        <li className="flex items-baseline gap-2 text-ink-2"><StepIcon status="running" /> {steps.length === 0 ? "Reading the message" : "Thinking"}</li>
      )}
    </ol>
  );
}

function StepIcon({ status }: { status: ActivityStep["status"] }) {
  const Icon = { running: LoaderCircle, done: Check, failed: X }[status];
  return <Icon className={`size-3.5 shrink-0 translate-y-0.5 ${status === "failed" ? "text-ask" : "text-copilot"} ${status === "running" ? "animate-spin" : ""}`} aria-label={status} />;
}

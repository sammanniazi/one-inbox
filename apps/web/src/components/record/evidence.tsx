import { stepDetail, stepLabel } from "@one-inbox/shared";
import { Check, ChevronRight, X } from "lucide-react";
import type { ReactNode } from "react";
import type { DraftDetail } from "@/lib/api";
import { displayValue, fieldLabel, optionLabel, timeAgo } from "@/lib/format";

function Fold({ title, aside, children }: { title: string; aside: ReactNode; children: ReactNode }) {
  return (
    <details className="group/fold border-t border-line py-3">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded text-sm">
        <ChevronRight className="size-4 text-ink-3 transition-transform group-open/fold:rotate-90" aria-hidden />
        <span className="font-medium">{title}</span>
        <span className="ml-auto text-xs text-ink-3">{aside}</span>
      </summary>
      <div className="mt-3 pl-6">{children}</div>
    </details>
  );
}

/** What the agent looked up before it drafted, so staff can judge whether to trust the record. */
export function Evidence({ draft, message }: Pick<DraftDetail, "draft" | "message">) {
  const steps = draft.toolTrace.filter((entry) => entry.tool !== "finish");
  if (steps.length === 0) return null;
  const facts = [
    draft.confidence !== null && `${Math.round(draft.confidence * 100)}% sure`,
    message.usage?.ms && `${(message.usage.ms / 1000).toFixed(1)} s`,
    draft.model,
  ].filter(Boolean);
  return (
    <Fold title="How this was drafted" aside={facts.join(", ")}>
      <ol className="space-y-2 text-sm">
        {steps.map((entry, index) => (
          <li key={index}>
            <details>
              <summary className="flex cursor-pointer list-none flex-wrap items-baseline gap-x-2 rounded">
                {entry.error ? <X className="size-3.5 shrink-0 translate-y-0.5 text-alert" aria-hidden /> : <Check className="size-3.5 shrink-0 translate-y-0.5 text-copilot" aria-hidden />}
                {stepLabel(entry.tool, entry.input)}
                <span className="text-xs text-ink-3">{stepDetail(entry)}</span>
              </summary>
              <pre className="thin-scroll mt-1 ml-5 max-h-48 overflow-auto rounded-lg bg-canvas p-3 text-xs whitespace-pre-wrap text-ink-2">
                {JSON.stringify({ tool: entry.tool, input: entry.input, result: entry.error ?? entry.output }, null, 2)}
              </pre>
            </details>
          </li>
        ))}
      </ol>
    </Fold>
  );
}

export function History({ events }: Pick<DraftDetail, "events">) {
  if (events.length === 0) return null;
  const show = (key: string, value: unknown) => (["status", "department"].includes(key) ? optionLabel(String(value)) : displayValue(key, value));
  return (
    <Fold title="Changes by staff" aside={events.length}>
      <ul className="space-y-1.5 text-sm text-ink-2">
        {events.map((event) => {
          const key = event.field.replace("fields.", "");
          return (
            <li key={event.id}>
              <span className="font-medium text-ink">{event.user ?? "System"}</span> changed {fieldLabel(key).toLowerCase()} from {show(key, event.before)} to {show(key, event.after)}{" "}
              <span className="text-xs text-ink-3">{timeAgo(event.createdAt)}</span>
            </li>
          );
        })}
      </ul>
    </Fold>
  );
}

"use client";

import { type ActivityStep, DEPARTMENT_NAMES, type DraftCard, IntakeResult } from "@one-inbox/shared";
import { Check, ChevronRight, CircleHelp, LoaderCircle, X } from "lucide-react";
import { Flag, Written } from "@/components/ui/bits";
import { hasUrdu, parseJson } from "@/lib/format";
import { useWorkspace } from "@/lib/workspace";

/** Filing a message: the agent's steps while it works, then the records it drafted. */
export function IntakeCard({ result, done }: { result: string | undefined; done: boolean }) {
  const { state } = useWorkspace();
  if (!done) return <Steps steps={state.activity?.status === "running" ? state.activity.steps : []} running />;
  const parsed = IntakeResult.array().safeParse(parseJson(result));
  // The copilot reads the reason and tries again or asks, so there is nothing to show here.
  if (!parsed.success) return null;
  return <div className="space-y-3">{parsed.data.map((intake) => <Intake key={intake.messageId} intake={intake} />)}</div>;
}

function Intake({ intake }: { intake: IntakeResult }) {
  return (
    <div className="space-y-2">
      <details className="group/steps text-sm">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded text-ink-3 hover:text-ink">
          <ChevronRight className="size-3.5 transition-transform group-open/steps:rotate-90" aria-hidden />
          Read the message and took {intake.steps.length} {intake.steps.length === 1 ? "step" : "steps"}
        </summary>
        <div className="pt-2"><Steps steps={intake.steps} /></div>
      </details>
      {/* A transcript is worth reading here. The text of a photo is long, and sits beside it in the record. */}
      {intake.extractedText && intake.steps.some((step) => step.id === "read-audio") && (
        <Written text={intake.extractedText} className="rounded-xl bg-surface px-3 py-2 text-sm text-ink-2" />
      )}
      {intake.flags.includes("possible_injection") && <Flag flag="possible_injection" />}
      {intake.drafts.map((draft) => <DraftLink key={draft.id} draft={draft} />)}
      {intake.routedElsewhere > 0 && <p className="text-sm text-ink-2">{intake.routedElsewhere} {intake.routedElsewhere === 1 ? "record" : "records"} went to other departments.</p>}
      {intake.outcome === "FAILED" && <p className="text-sm text-alert">This message could not be read. It is kept, and an admin can try it again.</p>}
      {intake.outcome === "NO_ACTION" && <p className="text-sm text-ink-2">No record needed.</p>}
    </div>
  );
}

function Steps({ steps, running = false }: { steps: ActivityStep[]; running?: boolean }) {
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

function DraftLink({ draft }: { draft: DraftCard }) {
  const { state, open, decided } = useWorkspace();
  const outcome = decided[draft.id];
  return (
    <button type="button" onClick={() => open(draft.id)} aria-current={state.recordId === draft.id ? "true" : undefined} className={`animate-arrive w-full cursor-pointer rounded-xl border bg-surface p-3 text-left transition-colors ${state.recordId === draft.id ? "border-copilot" : "border-line hover:border-line-strong"}`}>
      <span className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold">{DEPARTMENT_NAMES[draft.department]}</span>
        {outcome === "approve" ? (
          <span className="font-medium text-confirm">You approved it</span>
        ) : outcome === "reject" ? (
          <span className="text-ink-3">You rejected it</span>
        ) : (
          <span className={draft.status === "NEEDS_INFO" ? "font-medium text-ask" : "text-ink-3"}>{draft.status === "NEEDS_INFO" ? "Needs an answer" : "Ready to review"}</span>
        )}
      </span>
      <span dir="auto" className={`mt-1 block text-sm leading-snug ${hasUrdu(draft.summary) ? "urdu" : ""}`}>{draft.summary}</span>
      {draft.status === "NEEDS_INFO" && draft.question && !outcome && (
        <span dir="auto" className={`mt-2 flex items-start gap-1.5 text-xs text-ask ${hasUrdu(draft.question) ? "urdu" : ""}`}><CircleHelp className="mt-px size-3.5 shrink-0" aria-hidden />{draft.question}</span>
      )}
    </button>
  );
}

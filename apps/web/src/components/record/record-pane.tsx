"use client";

import { DEPARTMENT_NAMES } from "@one-inbox/shared";
import { CircleCheck, CircleX } from "lucide-react";
import { Flag, StatusPill, Written } from "@/components/ui/bits";
import type { DraftDetail } from "@/lib/api";
import { dateTime, hasUrdu } from "@/lib/format";
import { useRecordForm, useWorkspace } from "@/lib/workspace";
import { DecisionBar } from "./decision-bar";
import { Evidence, History } from "./evidence";
import { FieldRow } from "./field-row";
import { Overview } from "./overview";
import { QuestionCard } from "./question-card";
import { SourceMessage } from "./source-message";

export function RecordPane() {
  const { state, detail, recordError } = useWorkspace();
  if (state.recordId === null) return <Overview />;
  if (recordError) return <p role="alert" className="p-8 text-sm text-alert">{recordError}</p>;
  if (!detail) return <RecordLoading />;
  // The key gives each record its own scroll position and panels.
  return <RecordSheet key={detail.draft.id} detail={detail} />;
}

function RecordSheet({ detail }: { detail: DraftDetail }) {
  const { edit, undo, open, isClerk } = useWorkspace();
  const form = useRecordForm();
  const { draft, message, attachments, events, siblings, earlier, chat } = detail;
  if (!form) return null;

  return (
    <article aria-label={`${DEPARTMENT_NAMES[draft.department]} record`} className="flex h-full min-h-0 flex-col">
      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
        <div className="mx-auto max-w-2xl space-y-5 px-5 py-6 sm:px-8">
          <header>
            <div className="flex items-center justify-between gap-3 text-sm font-medium text-copilot">
              {DEPARTMENT_NAMES[draft.department]}
              <StatusPill status={draft.status} />
            </div>
            <h1 dir="auto" className={`mt-1 text-xl leading-snug font-semibold tracking-tight text-balance ${hasUrdu(draft.summary) ? "urdu" : ""}`}>{draft.summary ?? "Record without a summary"}</h1>
            {draft.flags.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{draft.flags.map((flag) => <Flag key={flag} flag={flag} />)}</div>}
            {draft.flags.includes("possible_injection") && (
              <p className="mt-2 text-sm text-alert">Part of this message tries to give the system orders. The agent did not follow them. Check the request carefully.</p>
            )}
          </header>

          <SourceMessage message={message} attachments={attachments} earlier={earlier} chat={chat} />
          {draft.status === "NEEDS_INFO" && draft.followUpQuestion && <QuestionCard draftId={draft.id} question={draft.followUpQuestion} chat={chat} />}
          {!form.open && <Outcome draft={draft} />}

          <section aria-label="Fields" className="@container">
            {form.metas.map((meta) => (
              <FieldRow
                key={meta.key}
                meta={meta}
                saved={draft.fields[meta.key]}
                value={form.values[meta.key]}
                edit={form.edits[meta.key]}
                pending={meta.key in form.pending}
                missing={form.missing.includes(meta.key)}
                readOnly={!form.open}
                onEdit={(value) => edit(meta.key, value)}
                onUndo={() => undo(meta.key)}
              />
            ))}
          </section>

          <div>
            {siblings.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-t border-line py-3 text-sm">
                <span className="mr-1 text-ink-2">Same message, also filed for</span>
                {siblings.map((sibling) => (isClerk
                  ? <button key={sibling.id} type="button" onClick={() => open(sibling.id)} className="btn-quiet h-8 px-3 text-[13px]">{DEPARTMENT_NAMES[sibling.department]}</button>
                  : <span key={sibling.id} className="font-medium">{DEPARTMENT_NAMES[sibling.department]}</span>
                ))}
              </div>
            )}
            <Evidence draft={draft} message={message} />
            <History events={events} />
          </div>
        </div>
      </div>
      {form.open && <DecisionBar recordId={draft.id} department={draft.department} complete={draft.status === "PENDING_REVIEW"} missing={form.missing} unsaved={Object.keys(form.pending).length} />}
    </article>
  );
}

function Outcome({ draft }: Pick<DraftDetail, "draft">) {
  const { open } = useWorkspace();
  const newer = draft.supersededBy;
  if (newer) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-canvas p-4 text-sm text-ink-2">
        The sender answered, so a newer record replaced this one.
        <button type="button" onClick={() => open(newer)} className="btn-quiet h-8 px-3 text-[13px]">Open the newer record</button>
      </div>
    );
  }
  const approved = draft.status === "APPROVED";
  const Icon = approved ? CircleCheck : CircleX;
  return (
    <div className={`flex gap-2.5 rounded-2xl p-4 text-sm ${approved ? "bg-confirm-soft text-confirm-strong" : "bg-canvas text-ink-2"}`}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>
        <p className="font-medium">{approved ? "Approved" : "Rejected"} by {draft.reviewer ?? "staff"}{draft.reviewedAt && `, ${dateTime(draft.reviewedAt)}`}</p>
        {draft.rejectionReason && <Written text={draft.rejectionReason} className="mt-0.5" />}
      </div>
    </div>
  );
}

function RecordLoading() {
  return (
    <div className="mx-auto max-w-2xl animate-pulse space-y-5 px-8 py-8" role="status" aria-label="Loading record">
      <div className="h-6 w-2/3 rounded-lg bg-line" />
      <div className="h-28 rounded-2xl bg-canvas" />
      {[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-7 rounded-lg bg-canvas" />)}
    </div>
  );
}

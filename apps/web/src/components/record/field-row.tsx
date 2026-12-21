"use client";

import { type FieldEdit, type FieldMeta, toInput } from "@one-inbox/shared";
import { Undo2 } from "lucide-react";
import { useState } from "react";
import { displayValue, fieldLabel, formatPkr, hasUrdu, inLac, optionLabel } from "@/lib/format";

interface Props {
  meta: FieldMeta;
  saved: unknown;
  value: unknown;
  edit: FieldEdit | undefined;
  pending: boolean;
  missing: boolean;
  readOnly: boolean;
  onEdit: (value: string) => void;
  onUndo: () => void;
}

const isMoney = (key: string) => key.endsWith("_pkr");

/** One line of the record: reads like a document, edits in place. */
export function FieldRow({ meta, saved, value, edit, pending, missing, readOnly, onEdit, onUndo }: Props) {
  const id = `field-${meta.key}`;
  const byCopilot = pending && edit?.by === "copilot";
  const tone = byCopilot
    ? "border-copilot-line bg-copilot-soft"
    : pending
      ? "border-line-strong bg-surface"
      : missing
        ? "border-ask-line bg-ask-soft"
        : "border-transparent hover:border-line-strong";
  const lac = isMoney(meta.key) && typeof value === "number" && <InLac value={value} />;

  return (
    // Narrower labels while the copilot is open, so a full amount always fits.
    <div className="grid gap-x-4 py-1 sm:grid-cols-[7.5rem_1fr] sm:@md:grid-cols-[9.5rem_1fr]">
      {readOnly ? <p className="pt-1.5 text-sm text-ink-2">{fieldLabel(meta.key)}</p> : <label htmlFor={id} className="pt-1.5 text-sm text-ink-2">{fieldLabel(meta.key)}</label>}
      <div className="min-w-0">
        {readOnly ? (
          <p dir="auto" className={`px-2.5 py-1.5 text-sm ${hasUrdu(toInput(value)) ? "urdu" : ""}`}>
            {toInput(value) === "" ? <span className="text-ink-3">Not stated</span> : displayValue(meta.key, value)}
            {lac}
          </p>
        ) : (
          // The key replays the highlight each time the copilot changes the value.
          <div key={byCopilot ? edit?.value : "own"} className={`flex items-center rounded-lg border transition-colors focus-within:border-copilot ${tone} ${byCopilot ? "animate-touched" : ""}`}>
            <Control id={id} meta={meta} value={edit?.value ?? toInput(value)} missing={missing} onEdit={onEdit} />
            {lac}
          </div>
        )}
        {pending && (
          <p className={`flex flex-wrap items-center gap-x-1.5 px-2.5 pt-1 text-xs ${byCopilot ? "text-copilot" : "text-ink-3"}`}>
            {byCopilot ? "Filled in by the copilot" : "Edited"}, was {displayValue(meta.key, saved)}
            <button type="button" onClick={onUndo} className="inline-flex cursor-pointer items-center gap-1 font-medium underline-offset-2 hover:underline">
              <Undo2 className="size-3" aria-hidden /> Undo
            </button>
          </p>
        )}
      </div>
    </div>
  );
}

function InLac({ value }: { value: number }) {
  const text = inLac(value);
  return text && <span className="shrink-0 px-2.5 text-xs text-ink-3 sm:hidden sm:@md:inline">{text}</span>;
}

interface ControlProps {
  id: string;
  meta: FieldMeta;
  value: string;
  missing: boolean;
  onEdit: (value: string) => void;
}

function Control({ id, meta, value, missing, onEdit }: ControlProps) {
  const [focused, setFocused] = useState(false);
  const placeholder = missing ? "Needed" : "Not stated";
  const className = `min-w-0 flex-1 bg-transparent px-2.5 py-1.5 text-sm outline-none ${missing ? "placeholder:text-ask" : "placeholder:text-ink-3"} ${hasUrdu(value) ? "urdu" : ""}`;
  const shared = { id, "aria-required": meta.required, value };

  if (meta.kind === "enum") {
    return (
      <select {...shared} onChange={(e) => onEdit(e.target.value)} className={`${className} cursor-pointer ${value ? "" : missing ? "text-ask" : "text-ink-3"}`}>
        <option value="">{placeholder}</option>
        {meta.options.map((option) => <option key={option} value={option}>{optionLabel(option)}</option>)}
      </select>
    );
  }
  if (meta.kind === "longtext") {
    return <textarea {...shared} dir="auto" rows={1} placeholder={placeholder} onChange={(e) => onEdit(e.target.value)} className={`${className} field-sizing-content resize-none`} />;
  }
  const amount = Number(value.replaceAll(",", ""));
  return (
    <input
      {...shared}
      dir="auto"
      type={meta.kind === "date" ? "date" : "text"}
      inputMode={meta.kind === "number" ? "decimal" : undefined}
      value={isMoney(meta.key) && !focused && value && Number.isFinite(amount) ? formatPkr(amount) : value}
      placeholder={placeholder}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onChange={(e) => onEdit(e.target.value)}
      className={className}
    />
  );
}

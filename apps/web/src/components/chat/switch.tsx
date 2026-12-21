interface Props {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

export function Switch({ label, checked, disabled, onChange }: Props) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className="flex cursor-pointer items-center gap-2 rounded text-sm text-ink-2 disabled:opacity-60">
      {label}
      <span className={`flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${checked ? "bg-copilot" : "bg-line-strong"}`}>
        <span className={`size-4 rounded-full bg-surface transition-transform ${checked ? "translate-x-4" : ""}`} />
      </span>
    </button>
  );
}

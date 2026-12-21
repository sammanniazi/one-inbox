"use client";

import { CircleAlert, CircleCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { useWorkspace } from "@/lib/workspace";

const VISIBLE_MS = 4500;

export function Toast() {
  const { notice } = useWorkspace();
  const [hidden, setHidden] = useState<number | null>(null);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setHidden(notice.id), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const visible = notice && notice.id !== hidden;
  const Icon = notice?.tone === "error" ? CircleAlert : CircleCheck;
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 top-[4.25rem] z-50 lg:top-20 flex justify-center px-4">
      {visible && (
        <p key={notice.id} className="animate-arrive flex max-w-md items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-medium shadow-float">
          <Icon className={`size-4 shrink-0 ${notice.tone === "error" ? "text-alert" : "text-confirm"}`} aria-hidden />
          {notice.text}
        </p>
      )}
    </div>
  );
}

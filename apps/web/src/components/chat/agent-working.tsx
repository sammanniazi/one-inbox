import type { AgentWork } from "@one-inbox/shared";
import { LoaderCircle, Sparkles } from "lucide-react";
import { Steps } from "@/components/ui/steps";

/** Where the AI's answer will appear: what it is doing with the latest messages, step by step. */
export function AgentWorking({ work }: { work: AgentWork }) {
  return (
    <li className="flex flex-col items-end">
      <div className="animate-arrive w-80 max-w-[85%] rounded-2xl border border-copilot-line bg-copilot-soft px-4 py-3">
        <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-copilot"><Sparkles className="size-3.5" aria-hidden /> AI is working</p>
        {work.phase === "WORKING" ? (
          <Steps steps={work.steps} running />
        ) : (
          <p role="status" className="flex items-baseline gap-2 text-sm text-ink-2">
            <LoaderCircle className="size-3.5 shrink-0 translate-y-0.5 animate-spin text-copilot" aria-hidden />
            {work.phase === "WAITING" ? "Waiting a few seconds in case they send more" : "Next in line, after another message"}
          </p>
        )}
      </div>
    </li>
  );
}

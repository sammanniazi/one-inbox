"use client";

import { FileImage, MessageCircle, Mic, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { errorText } from "@/lib/api";
import { type Upload, uploadFile } from "@/lib/use-copilot";
import { useWorkspace } from "@/lib/workspace";

type Starter = { icon: LucideIcon; title: string; preview: string; text?: string; file?: { path: string; name: string; type: string } };

/** Real messages of the kinds the desk receives, ready to try. */
const STARTERS: Starter[] = [
  {
    icon: MessageCircle, title: "A dealer books a plot", preview: "Plot A-118 5 marla book kar dein. Client: Usman Tariq…",
    text: "AoA sir. Plot A-118 5 marla book kar dein. Client: Usman Tariq 0321-4455667. Price 44 lac, token 3 lac cash. 3 saal ki installments. Rehmat Estate - Imran",
  },
  {
    icon: MessageCircle, title: "One message, two problems", preview: "Late fee lagi hai, aur street light band hai…",
    text: "Salam, plot A-133. Maine 5 Dec ko installment jama karwa di thi phir bhi late fee lagi hai. Aur gali ki street light 1 hafte se band hai.",
  },
  { icon: Mic, title: "A voice note in Urdu", preview: "The caller corrects themselves halfway", file: { path: "/samples/voice-lead-correction-urdu.mp3", name: "voice-note.mp3", type: "audio/mpeg" } },
  { icon: FileImage, title: "A photo of a deposit slip", preview: "Meezan Bank, no message with it", file: { path: "/samples/deposit-slip-meezan-C-123.jpg", name: "deposit-slip.jpg", type: "image/jpeg" } },
];

export function Starters({ onSend }: { onSend: (text: string, uploads: Upload[]) => void }) {
  const { notify } = useWorkspace();
  const [busy, setBusy] = useState(false);

  async function start({ text = "", file }: Starter) {
    if (!file) return onSend(text, []);
    setBusy(true);
    try {
      const sample = await (await fetch(file.path)).blob();
      onSend(text, [await uploadFile(new File([sample], file.name, { type: file.type }))]);
    } catch (error) {
      notify(errorText(error), "error");
      setBusy(false);
    }
  }

  return (
    <div>
      <h2 className="text-lg leading-snug font-semibold tracking-tight text-balance">Give me a message and I’ll turn it into a record</h2>
      <p className="mt-1.5 text-sm text-ink-2">Paste it, record it or drop a photo. Then tell me what to change, and watch the form fill in.</p>
      <p className="mt-6 text-xs text-ink-3">Try one</p>
      <ul className="mt-1 -mx-2">
        {STARTERS.map((starter) => (
          <li key={starter.title}>
            <button type="button" disabled={busy} onClick={() => void start(starter)} className="flex w-full cursor-pointer items-start gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-surface disabled:opacity-50">
              <starter.icon className="mt-0.5 size-4 shrink-0 text-copilot" aria-hidden />
              <span className="min-w-0">
                <span className="block text-sm font-medium">{starter.title}</span>
                <span className="block truncate text-xs text-ink-3">{starter.preview}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

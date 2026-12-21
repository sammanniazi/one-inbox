"use client";

import type { WhatsappState } from "@one-inbox/shared";
import { MessageCircle, X } from "lucide-react";
import { useRef, useState } from "react";
import { api, errorText } from "@/lib/api";
import { useWorkspace } from "@/lib/workspace";
import { Switch } from "./switch";

const STATES: Record<WhatsappState, string> = {
  DISABLED: "Switched off",
  DISCONNECTED: "Not connected",
  CONNECTING: "Connecting",
  SCAN_QR: "Waiting for you to scan the code",
  CONNECTED: "Connected",
};

/** The clerk links the office phone here. Hidden for everyone else, and where WhatsApp is switched off. */
export function WhatsappButton() {
  const { whatsapp, isClerk, reloadWhatsapp, notify } = useWorkspace();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  if (!whatsapp || whatsapp.state === "DISABLED" || !isClerk) return null;
  const { state, qr, phone, autoAsk } = whatsapp;

  async function run(path: string, init: { method: string; json?: unknown }) {
    setBusy(true);
    try {
      await api(path, init);
    } catch (error) {
      notify(errorText(error), "error");
    } finally {
      setBusy(false);
      setConfirming(false);
      await reloadWhatsapp();
    }
  }

  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} className="btn px-2.5 text-white hover:bg-white/15 focus-visible:outline-white" aria-label={`WhatsApp: ${STATES[state]}`}>
        <MessageCircle className="size-[18px]" aria-hidden />
        <span className="hidden sm:inline">WhatsApp</span>
        <span className={`size-2 rounded-full ${state === "CONNECTED" ? "bg-leaf" : "bg-white/50"}`} aria-hidden />
      </button>
      <dialog ref={dialog} aria-labelledby="whatsapp-title" className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl bg-surface p-6 text-ink shadow-float backdrop:bg-navy/50">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="whatsapp-title" className="text-lg font-semibold">WhatsApp</h2>
            <p role="status" className={`text-sm ${state === "CONNECTED" ? "text-confirm" : "text-ink-2"}`}>{STATES[state]}{phone && `, ${phone}`}</p>
          </div>
          <button type="button" onClick={() => dialog.current?.close()} className="icon-btn -mt-1 -mr-2" aria-label="Close"><X className="size-[18px]" aria-hidden /></button>
        </div>

        {state === "DISCONNECTED" && (
          <div className="mt-4 space-y-4 text-sm text-ink-2">
            <p>Link a phone, and its new WhatsApp messages arrive in this inbox. Use a spare number: this is an unofficial connection, and WhatsApp can block numbers that use one.</p>
            <button type="button" className="btn bg-copilot text-white hover:bg-copilot-strong" disabled={busy} onClick={() => void run("/whatsapp/connect", { method: "POST" })}>Show the QR code</button>
          </div>
        )}
        {state === "CONNECTING" && <p className="mt-4 text-sm text-ink-2">This takes a few seconds.</p>}
        {state === "SCAN_QR" && qr && (
          <div className="mt-4 text-sm text-ink-2">
            <p>On the phone, open WhatsApp, then Linked devices, then Link a device, and scan this code.</p>
            {/* A data URL made by our API; next/image has nothing to optimise. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt="QR code to link WhatsApp" width={280} height={280} className="mx-auto mt-4 rounded-lg" />
          </div>
        )}

        <div className="mt-5 border-t border-line pt-4">
          <Switch label="AI asks senders for missing details" checked={autoAsk} disabled={busy} onChange={(next) => void run("/whatsapp", { method: "PATCH", json: { autoAsk: next } })} />
          <p className="mt-2 text-xs text-ink-3">At most two questions per request. When this is off, questions wait for staff to send them.</p>
        </div>
        {state !== "DISCONNECTED" && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {confirming ? (
              <>
                <p className="w-full text-sm text-ink-2">New messages stop arriving until a phone is linked again. Chats and records stay.</p>
                <button type="button" className="btn bg-alert text-white" disabled={busy} onClick={() => void run("/whatsapp/logout", { method: "POST" })}>Unlink the phone</button>
                <button type="button" className="btn-text" onClick={() => setConfirming(false)}>Keep it</button>
              </>
            ) : state === "CONNECTED" ? (
              <button type="button" className="btn-quiet" onClick={() => setConfirming(true)}>Unlink</button>
            ) : (
              <button type="button" className="btn-quiet" disabled={busy} onClick={() => void run("/whatsapp/logout", { method: "POST" })}>Cancel</button>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}

"use client";

import { ArrowUp, ImagePlus, LoaderCircle, Mic, Square, Trash2, X } from "lucide-react";
import { type ClipboardEvent, type DragEvent, type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { errorText } from "@/lib/api";
import { type Upload, uploadFile } from "@/lib/use-copilot";
import { useRecorder } from "@/lib/use-recorder";
import { useWorkspace } from "@/lib/workspace";

const ACCEPT = "image/jpeg,image/png,image/webp,audio/*";
const MAX_FILES = 4;

interface Props {
  running: boolean;
  onSend: (text: string, uploads: Upload[]) => void;
  onStop: () => void;
}

/** Text, a voice note, or photos: whatever way the message reached the staff member. */
export function Composer({ running, onSend, onStop }: Props) {
  const { notify } = useWorkspace();
  const recorder = useRecorder();
  const picker = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [uploading, setUploading] = useState(0);
  const [dragging, setDragging] = useState(false);
  const ready = !running && uploading === 0 && (text.trim() !== "" || uploads.length > 0);

  // Opening the copilot is a wish to write. Not on a phone, where the keyboard would cover the examples.
  useEffect(() => {
    if (window.matchMedia("(min-width: 64rem)").matches) input.current?.focus();
  }, []);

  async function attach(files: File[]) {
    const accepted = files.slice(0, MAX_FILES - uploads.length);
    if (accepted.length < files.length) notify(`Up to ${MAX_FILES} files at a time`, "error");
    setUploading((n) => n + accepted.length);
    for (const file of accepted) {
      try {
        const upload = await uploadFile(file);
        setUploads((all) => [...all, upload]);
      } catch (error) {
        notify(errorText(error), "error");
      } finally {
        setUploading((n) => n - 1);
      }
    }
  }

  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (!ready) return;
    onSend(text, uploads);
    setText("");
    setUploads([]);
  }

  async function record() {
    try {
      await recorder.start();
    } catch {
      notify("Allow the microphone in your browser to record a voice note", "error");
    }
  }

  async function sendRecording() {
    const file = await recorder.finish();
    if (!file) return;
    setUploading((n) => n + 1);
    try {
      onSend(text, [...uploads, await uploadFile(file)]);
      setText("");
      setUploads([]);
    } catch (error) {
      notify(errorText(error), "error");
    } finally {
      setUploading((n) => n - 1);
    }
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };
  const onPaste = (event: ClipboardEvent) => {
    const files = [...event.clipboardData.files];
    if (files.length === 0) return;
    event.preventDefault();
    void attach(files);
  };
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    void attach([...event.dataTransfer.files]);
  };

  if (recorder.recording) return <Recording seconds={recorder.seconds} full={recorder.full} onCancel={recorder.cancel} onSend={() => void sendRecording()} />;

  return (
    <form
      onSubmit={submit}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={`rounded-2xl border bg-surface p-2 shadow-lift transition-colors focus-within:border-copilot ${dragging ? "border-copilot bg-copilot-soft" : "border-line-strong"}`}
    >
      {(uploads.length > 0 || uploading > 0) && (
        <ul className="flex flex-wrap gap-2 p-1 pb-2">
          {uploads.map((upload) => (
            <li key={upload.url} className="relative">
              <Preview upload={upload} />
              <button type="button" aria-label="Remove attachment" onClick={() => setUploads((all) => all.filter(({ url }) => url !== upload.url))} className="absolute -top-1.5 -right-1.5 flex size-5 cursor-pointer items-center justify-center rounded-full bg-ink text-white">
                <X className="size-3" aria-hidden />
              </button>
            </li>
          ))}
          {uploading > 0 && <li className="flex size-14 items-center justify-center rounded-lg bg-canvas" role="status" aria-label="Uploading"><LoaderCircle className="size-4 animate-spin text-ink-3" aria-hidden /></li>}
        </ul>
      )}
      <label className="block">
        <span className="sr-only">Message the copilot</span>
        <textarea
          ref={input} id="copilot-input" dir="auto" rows={1} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKeyDown} onPaste={onPaste}
          placeholder={dragging ? "Drop it here" : "Paste a message, or ask for a change"}
          className="field-sizing-content max-h-44 min-h-9 w-full resize-none bg-transparent px-2 py-1.5 text-sm outline-none placeholder:text-ink-3"
        />
      </label>
      <div className="flex items-center">
        <input ref={picker} type="file" accept={ACCEPT} multiple hidden onChange={(e) => { void attach([...(e.target.files ?? [])]); e.target.value = ""; }} />
        <button type="button" className="icon-btn" aria-label="Attach a photo or voice note" title="Attach a photo or voice note" onClick={() => picker.current?.click()}><ImagePlus className="size-[18px]" aria-hidden /></button>
        <button type="button" className="icon-btn" aria-label="Record a voice note" title="Record a voice note" disabled={running} onClick={() => void record()}><Mic className="size-[18px]" aria-hidden /></button>
        {running ? (
          <button type="button" onClick={onStop} aria-label="Stop" className="icon-btn ml-auto bg-ink text-white hover:bg-ink-2 hover:text-white"><Square className="size-3.5 fill-current" aria-hidden /></button>
        ) : (
          <button aria-label="Send" disabled={!ready} className="icon-btn ml-auto bg-copilot text-white hover:bg-copilot-strong hover:text-white"><ArrowUp className="size-[18px]" aria-hidden /></button>
        )}
      </div>
    </form>
  );
}

function Preview({ upload }: { upload: Upload }) {
  if (upload.mimeType.startsWith("audio/")) return <span className="flex h-14 items-center gap-2 rounded-lg bg-canvas px-3 text-xs text-ink-2"><Mic className="size-4" aria-hidden /> Voice note</span>;
  // A private upload behind the session cookie, so next/image cannot fetch it.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={upload.url} alt="Attached photo" className="size-14 rounded-lg border border-line object-cover" />;
}

function Recording({ seconds, full, onCancel, onSend }: { seconds: number; full: boolean; onCancel: () => void; onSend: () => void }) {
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-copilot bg-surface p-2 shadow-lift">
      <button type="button" className="icon-btn" aria-label="Discard recording" onClick={onCancel}><Trash2 className="size-[18px]" aria-hidden /></button>
      <div role="status" className="flex flex-1 items-center gap-3 text-sm">
        <span className="flex h-6 items-center gap-[3px]" aria-hidden>
          {[0.5, 0.9, 0.6, 1, 0.7, 0.4, 0.8].map((height, i) => (
            <span key={i} className="w-[3px] animate-pulse rounded-full bg-copilot" style={{ height: `${height * 100}%`, animationDelay: `${i * 130}ms` }} />
          ))}
        </span>
        {full ? "Three minutes is the limit" : "Listening"} <span className="text-ink-3">{time}</span>
      </div>
      <button type="button" onClick={onSend} aria-label="Send voice note" className="icon-btn bg-copilot text-white hover:bg-copilot-strong hover:text-white"><ArrowUp className="size-[18px]" aria-hidden /></button>
    </div>
  );
}

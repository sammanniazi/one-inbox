import { Channel, Written } from "@/components/ui/bits";
import type { DraftDetail } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { useWorkspace } from "@/lib/workspace";

/** What the sender actually sent, always above the record made from it. */
export function SourceMessage({ message, attachments, earlier, chat }: Pick<DraftDetail, "message" | "attachments" | "earlier" | "chat">) {
  const { openChat } = useWorkspace();
  const sender = [message.senderName, message.sender].filter(Boolean).join(", ") || "Unknown sender";
  return (
    <section aria-label="Original message" className="rounded-2xl bg-canvas p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-3">
        <span className="font-medium text-ink-2">{sender}</span>
        <Channel channel={message.channel} />
        <time dateTime={message.receivedAt} className="ml-auto">{dateTime(message.receivedAt)}</time>
      </div>
      {earlier.map((turn) => (
        <div key={turn.id} className="mt-2 border-b border-line pb-3">
          {turn.rawText && <Written text={turn.rawText} className="text-[15px] leading-relaxed" />}
          <Files files={turn.attachments} />
          {turn.extractedText && <Written text={turn.extractedText} className="mt-1 text-sm leading-relaxed text-ink-2" />}
          {turn.question && (
            <div className="mt-3 border-l-2 border-copilot-line pl-3">
              <p className="text-xs text-ink-3">We asked</p>
              <Written text={turn.question} className="text-sm leading-relaxed text-ink-2" />
            </div>
          )}
        </div>
      ))}
      {message.rawText && <Written text={message.rawText} className="mt-2 text-[15px] leading-relaxed" />}
      <Files files={attachments} />
      {message.extractedText && (
        // A voice note is read as text first. A photo speaks for itself, so its text stays folded.
        <details open={message.channel === "VOICE"} className="mt-3 border-t border-line pt-3">
          <summary className="cursor-pointer text-xs text-ink-3">{message.channel === "VOICE" ? "What was said" : "Text read from the photo"}</summary>
          <Written text={message.extractedText} className="mt-1 text-sm leading-relaxed text-ink-2" />
        </details>
      )}
      {chat && <button type="button" onClick={() => openChat(chat.id)} className="btn-quiet mt-3 h-8 px-3 text-[13px]">Open the chat</button>}
    </section>
  );
}

const Files = ({ files }: { files: DraftDetail["earlier"][number]["attachments"] }) =>
  files.map((file) =>
    file.mimeType.startsWith("audio/") ? (
      <audio key={file.id} controls preload="metadata" src={`/api/attachments/${file.id}`} className="mt-3 h-10 w-full" />
    ) : (
      <a key={file.id} href={`/api/attachments/${file.id}`} target="_blank" rel="noreferrer" className="mt-3 block w-fit overflow-hidden rounded-xl border border-line">
        {/* A private file behind the session cookie, so next/image cannot fetch it. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/api/attachments/${file.id}`} alt={file.fileName ?? "Attached photo"} className="max-h-72 w-auto" />
      </a>
    ),
  );

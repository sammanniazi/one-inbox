import type { UserMessage as Message } from "@ag-ui/client";
import { Written } from "@/components/ui/bits";

/** What the staff member sent, with its voice notes and photos playable in place. */
export function UserMessage({ message }: { message: Message }) {
  const parts = typeof message.content === "string" ? [{ type: "text" as const, text: message.content }] : message.content;
  return (
    <div className="animate-arrive ml-auto flex w-fit max-w-[88%] flex-col items-end gap-2">
      {parts.map((part, index) => {
        if (part.type === "text") return <Written key={index} text={part.text} className="rounded-2xl rounded-br-md bg-navy px-3.5 py-2 text-sm text-white" />;
        if (!("source" in part) || part.source?.type !== "url") return null;
        const url = part.source.value;
        if (part.type === "audio") return <audio key={index} controls preload="metadata" src={url} className="h-10 w-64 max-w-full" />;
        // A private upload behind the session cookie, so next/image cannot fetch it.
        // eslint-disable-next-line @next/next/no-img-element
        return <img key={index} src={url} alt="Photo you sent" className="max-h-52 rounded-2xl rounded-br-md border border-line" />;
      })}
    </div>
  );
}

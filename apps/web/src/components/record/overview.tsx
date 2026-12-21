"use client";

import { Department, DEPARTMENT_NAMES } from "@one-inbox/shared";
import { useSession } from "@/lib/session";
import { useWorkspace } from "@/lib/workspace";

/** What is waiting where, shown until a record is opened. */
export function Overview() {
  const { user } = useSession();
  const { stats, rows, setView, open } = useWorkspace();
  const count = (status: string, department?: string) =>
    stats.filter((stat) => stat.status === status && (!department || stat.department === department)).reduce((sum, stat) => sum + stat.count, 0);
  const review = count("PENDING_REVIEW");
  const asking = count("NEEDS_INFO");
  const first = rows?.find((row) => row.status === "PENDING_REVIEW");
  if (!rows) return null;

  return (
    <div className="thin-scroll h-full overflow-y-auto">
      <div className="mx-auto max-w-xl px-5 py-12 sm:px-8 sm:py-16">
        <h1 className="text-2xl leading-tight font-semibold tracking-tight text-balance">
          {review === 0 ? "Nothing is waiting for you" : `${review} ${review === 1 ? "record is" : "records are"} ready for you to check`}
        </h1>
        <p className="mt-2 max-w-md text-ink-2">
          {asking > 0 && `${asking} more ${asking === 1 ? "needs" : "need"} an answer from the sender. `}
          Nothing becomes final until you approve it.
        </p>
        {first && <button type="button" onClick={() => open(first.id)} className="btn-confirm mt-5">Start reviewing</button>}

        {!user?.department && stats.length > 0 && (
          <table className="mt-10 w-full text-sm">
            <thead>
              <tr className="border-b border-line text-xs text-ink-3">
                <th scope="col" className="py-2 text-left font-medium">Department</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">To review</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Need an answer</th>
                <th scope="col" className="py-2 pl-2 text-right font-medium">Approved</th>
              </tr>
            </thead>
            <tbody>
              {Department.options.map((department) => (
                <tr key={department} className="border-b border-line">
                  <th scope="row" className="py-2.5 text-left font-medium">
                    <button type="button" onClick={() => setView({ department, status: "OPEN" })} className="cursor-pointer underline-offset-4 hover:underline">{DEPARTMENT_NAMES[department]}</button>
                  </th>
                  <Count value={count("PENDING_REVIEW", department)} />
                  <Count value={count("NEEDS_INFO", department)} className="text-ask" />
                  <Count value={count("APPROVED", department)} className="text-confirm" />
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

const Count = ({ value, className = "" }: { value: number; className?: string }) => (
  <td className={`px-2 py-2.5 text-right last:pr-0 ${value === 0 ? "text-line-strong" : className}`}>{value}</td>
);

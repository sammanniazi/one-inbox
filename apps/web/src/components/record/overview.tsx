"use client";

import { Department, DEPARTMENT_NAMES } from "@one-inbox/shared";
import { Sweep } from "@/components/ui/brand";
import { useWorkspace } from "@/lib/workspace";

/** What is waiting where, shown until a record is opened. */
export function Overview() {
  const { stats, rows, setView, open, isClerk } = useWorkspace();
  const count = (status: string, department?: string) =>
    stats.filter((stat) => stat.status === status && (!department || stat.department === department)).reduce((sum, stat) => sum + stat.count, 0);
  const review = count("PENDING_REVIEW");
  const asking = count("NEEDS_INFO");
  // The clerk completes what is missing something; a department decides on what is complete.
  const mine = isClerk ? asking : review;
  const first = rows?.find((row) => row.status === (isClerk ? "NEEDS_INFO" : "PENDING_REVIEW"));
  const waiting = isClerk ? `${mine === 1 ? "request needs" : "requests need"} more details` : `${mine === 1 ? "record is" : "records are"} ready for you to check`;
  if (!rows) return null;

  return (
    <div className="thin-scroll h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-4 py-5 sm:px-8 sm:py-8">
        <section className="relative overflow-hidden rounded-2xl bg-navy px-6 pt-8 pb-28 text-white sm:px-8 sm:pt-10">
          <Sweep className="inset-x-0 bottom-0 h-24 w-full" />
          <div className="relative">
            <h1 className="max-w-md text-2xl leading-tight font-semibold text-balance">
              {mine === 0 ? "Nothing is waiting for you" : `${mine} ${waiting}`}
            </h1>
            <p className="mt-2 max-w-md text-sm text-white/85">
              {isClerk ? "Complete requests go to their department by themselves. Only the department can approve them." : "Nothing becomes final until you approve it."}
            </p>
            {first && <button type="button" onClick={() => open(first.id)} className="btn mt-5 bg-white text-navy hover:bg-copilot-soft focus-visible:outline-white">{isClerk ? "Start with the first" : "Start reviewing"}</button>}
          </div>
        </section>

        {isClerk && (
          <table className="mt-6 w-full text-sm">
            <thead>
              <tr className="border-b border-line text-xs text-ink-3">
                <th scope="col" className="py-2 text-left font-medium">Department</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Details missing</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">With department</th>
                <th scope="col" className="py-2 pl-2 text-right font-medium">Approved</th>
              </tr>
            </thead>
            <tbody>
              {Department.options.map((department) => (
                <tr key={department} className="border-b border-line">
                  <th scope="row" className="py-2.5 text-left font-medium">
                    <button type="button" onClick={() => setView({ department, status: "OPEN" })} className="cursor-pointer text-left underline-offset-4 hover:text-copilot hover:underline">{DEPARTMENT_NAMES[department]}</button>
                  </th>
                  <Count value={count("NEEDS_INFO", department)} className="font-medium text-ask" />
                  <Count value={count("PENDING_REVIEW", department)} className="text-copilot" />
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

"use client";

import { Department, DEPARTMENT_NAMES } from "@one-inbox/shared";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { BrandLogo, Sweep } from "@/components/ui/brand";
import { api, errorText } from "@/lib/api";
import { useSession } from "@/lib/session";

const ACCOUNTS = [
  { email: "admin@oneinbox.test", label: "Clerk (WhatsApp, all departments)" },
  ...Department.options.map((department) => ({ email: `${department.toLowerCase().replaceAll("_", ".")}@oneinbox.test`, label: DEPARTMENT_NAMES[department] })),
];

export default function LoginPage() {
  const router = useRouter();
  const { refresh } = useSession();
  const [email, setEmail] = useState(ACCOUNTS[0].email);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/auth/login", { method: "POST", json: { email, password } });
      await refresh();
      router.replace("/");
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh grid-rows-[auto_1fr] lg:grid-cols-[1.1fr_1fr] lg:grid-rows-1">
      <section className="relative overflow-hidden bg-navy px-6 pt-8 pb-24 text-white lg:flex lg:flex-col lg:px-14 lg:py-12">
        <Sweep className="inset-x-0 bottom-0 h-20 w-full lg:h-64" />
        <BrandLogo className="relative h-10 self-start lg:h-14" />
        <div className="relative mt-8 lg:my-auto lg:pb-52">
          <h1 className="max-w-lg text-2xl leading-tight font-semibold text-balance lg:text-[2.75rem] lg:leading-[1.15]">Every message, on the right desk</h1>
          <p className="mt-3 max-w-md text-sm text-white/85 lg:mt-5 lg:text-base">WhatsApp, voice notes, deposit slips, bank SMS and email become records. The clerk completes them, and each department approves its own.</p>
        </div>
      </section>
      <section className="mx-auto flex w-full max-w-sm flex-col justify-center px-5 py-10">
        <h2 className="text-xl font-semibold">Sign in to One Inbox</h2>
      <form onSubmit={submit} className="mt-6 space-y-4">
        <label className="block text-sm font-medium">
          Sign in as
          <select value={email} onChange={(e) => setEmail(e.target.value)} className="field mt-1.5 h-11 cursor-pointer font-normal">
            {ACCOUNTS.map((account) => <option key={account.email} value={account.email}>{account.label}</option>)}
          </select>
        </label>
        <label className="block text-sm font-medium">
          Password
          <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="field mt-1.5 h-11 font-normal" />
        </label>
        {error && <p role="alert" className="text-sm text-alert">{error}</p>}
        <button className="btn h-11 w-full bg-copilot text-white hover:bg-copilot-strong" disabled={busy}>{busy ? "Signing in" : "Sign in"}</button>
      </form>
      <p className="mt-4 text-xs text-ink-3">All test accounts share the password sent with the submission.</p>
      </section>
    </main>
  );
}

"use client";

import { Department, DEPARTMENT_NAMES } from "@one-inbox/shared";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Logo } from "@/components/ui/bits";
import { api, errorText } from "@/lib/api";
import { useSession } from "@/lib/session";

const ACCOUNTS = [
  { email: "admin@oneinbox.test", label: "All departments (admin)" },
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
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-10">
      <Logo className="size-11" />
      <h1 className="mt-5 text-3xl font-semibold tracking-tight">One Inbox</h1>
      <p className="mt-2 text-ink-2">Every message Etihad Town receives, turned into a record for the right department.</p>
      <form onSubmit={submit} className="mt-8 space-y-4">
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
        <button className="btn-confirm h-11 w-full" disabled={busy}>{busy ? "Signing in" : "Sign in"}</button>
      </form>
      <p className="mt-4 text-xs text-ink-3">All test accounts share the password sent with the submission.</p>
    </main>
  );
}

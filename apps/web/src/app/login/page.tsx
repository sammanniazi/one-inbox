"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, ApiError, DEPARTMENT_LABELS, type Department } from "@/lib/api";
import { useSession } from "@/lib/session";

const DEMO_USERS: { email: string; label: string }[] = [
  ...(Object.keys(DEPARTMENT_LABELS) as Department[]).map((d) => ({
    email: `${d.toLowerCase().replaceAll("_", ".")}@oneinbox.test`,
    label: DEPARTMENT_LABELS[d],
  })),
  { email: "admin@oneinbox.test", label: "Admin (all departments)" },
];

export default function LoginPage() {
  const router = useRouter();
  const { refresh } = useSession();
  const [email, setEmail] = useState(DEMO_USERS[0].email);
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
      setError(err instanceof ApiError ? err.message : "Could not sign in");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-50 to-white px-4">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-brand-600 text-lg font-semibold text-white">1</div>
          <h1 className="text-2xl font-semibold text-gray-900">One Inbox</h1>
          <p className="mt-1 text-sm text-gray-500">Etihad Town — every message, routed and reviewed</p>
        </div>
        <form onSubmit={submit} className="card space-y-4 p-6">
          <div>
            <label className="label" htmlFor="email">Department login</label>
            <select id="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)}>
              {DEMO_USERS.map((u) => <option key={u.email} value={u.email}>{u.label} — {u.email}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="password">Password</label>
            <input id="password" type="password" className="input" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
          <p className="text-center text-xs text-gray-500">Test logins share one password, given with the submission.</p>
        </form>
      </div>
    </div>
  );
}

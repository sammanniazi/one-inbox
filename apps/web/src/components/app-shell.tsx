"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { DEPARTMENT_LABELS } from "@/lib/api";
import { useSession } from "@/lib/session";

export function AppShell({ children }: { children: ReactNode }) {
  const { user, loading, logout } = useSession();
  const pathname = usePathname();

  if (loading || !user) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-gray-500">Loading…</div>;
  }

  const links = [
    { href: "/", label: "Inbox" },
    { href: "/new", label: "New message" },
    { href: "/approved", label: "Approved records" },
    ...(user.department ? [] : [{ href: "/messages", label: "All messages" }]),
  ];

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 border-b border-gray-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/" className="flex items-center gap-2 font-semibold text-gray-900">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-600 text-sm text-white">1</span>
            One Inbox
            <span className="hidden text-xs font-normal text-gray-500 sm:inline">Etihad Town</span>
          </Link>
          <nav className="order-last -mx-1 flex w-full gap-1 overflow-x-auto sm:order-none sm:mx-0 sm:w-auto sm:flex-1" aria-label="Main">
            {links.map((link) => {
              const active = link.href === "/" ? pathname === "/" || pathname.startsWith("/drafts") : pathname.startsWith(link.href);
              return (
                <Link key={link.href} href={link.href} className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-sm ${active ? "bg-brand-50 font-medium text-brand-800" : "text-gray-600 hover:bg-gray-100"}`}>
                  {link.label}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm sm:ml-0">
            <div className="text-right leading-tight">
              <div className="font-medium text-gray-800">{user.department ? DEPARTMENT_LABELS[user.department] : "Admin"}</div>
              <div className="hidden text-xs text-gray-500 sm:block">{user.email}</div>
            </div>
            <button onClick={() => void logout()} className="btn-secondary px-2.5 py-1.5 text-xs">Sign out</button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
    </div>
  );
}

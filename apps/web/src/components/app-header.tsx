"use client";

import { DEPARTMENT_NAMES } from "@one-inbox/shared";
import { LogOut } from "lucide-react";
import { useSession } from "@/lib/session";
import { useWorkspace } from "@/lib/workspace";
import { BrandLogo } from "./ui/brand";

export function AppHeader() {
  const { user, logout } = useSession();
  const { open } = useWorkspace();
  return (
    <header className="flex h-14 shrink-0 items-center gap-4 bg-navy px-4 text-white lg:h-16 lg:px-5">
      <button type="button" onClick={() => open(null)} className="cursor-pointer rounded focus-visible:outline-white" title="Back to the overview" aria-label="Etihad Town, back to the overview">
        <BrandLogo className="h-8 lg:h-9" />
      </button>
      <span className="border-l border-white/25 pl-4 text-[15px] font-medium">One Inbox</span>
      <p className="ml-auto hidden items-center gap-1.5 text-xs text-white/75 xl:flex">
        <Key>J</Key><Key>K</Key> move through the queue <span className="ml-3"><Key>/</Key></span> ask the copilot
      </p>
      <div className="ml-auto flex items-center gap-2 xl:ml-6">
        <div className="hidden text-right leading-tight sm:block">
          <p className="text-[13px] font-medium capitalize">{user?.name}</p>
          <p className="text-xs text-white/75">{user?.department ? DEPARTMENT_NAMES[user.department] : "All departments"}</p>
        </div>
        <button type="button" onClick={() => void logout()} className="icon-btn text-white hover:bg-white/15 hover:text-white focus-visible:outline-white" title="Sign out" aria-label="Sign out">
          <LogOut className="size-[18px]" aria-hidden />
        </button>
      </div>
    </header>
  );
}

const Key = ({ children }: { children: string }) => <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-white/30 px-1 font-sans text-[11px] text-white">{children}</kbd>;

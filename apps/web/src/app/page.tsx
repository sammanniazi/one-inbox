"use client";

import { Workspace } from "@/components/workspace";
import { useSession } from "@/lib/session";

export default function HomePage() {
  const { user } = useSession();
  // Keyed by user, so signing in as someone else never shows the previous person's edits.
  return user ? <Workspace key={user.id} /> : null;
}

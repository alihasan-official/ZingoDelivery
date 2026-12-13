import type { ReactNode } from "react";

import RiderShell from "@/components/rider/RiderShell";
import { requireRider } from "@/lib/auth/require-rider";

function initialsFor(name: string | null): string {
  if (!name) {
    return "";
  }

  return name
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export default async function RiderLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { supabase, profile } = await requireRider();

  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", profile.id)
    .eq("is_read", false);

  return (
    <RiderShell
      initials={initialsFor(profile.full_name)}
      isAvailable={profile.is_available !== false}
      unreadCount={count ?? 0}
    >
      {children}
    </RiderShell>
  );
}

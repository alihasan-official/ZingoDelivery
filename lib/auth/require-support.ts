import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";

import { createClient } from "@/lib/supabase/server";
import type { ProfileRow } from "@/types/database";

export type SupportContext = {
  supabase: Awaited<ReturnType<typeof createClient>>;
  user: User;
  profile: ProfileRow;
};

/**
 * Server-side guard for the support desk. Support has no admin privileges:
 * every action uses bounded RPCs / RLS policies for the support role.
 */
export async function requireSupport(): Promise<SupportContext> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile || profile.role !== "support" || !profile.is_active) {
    redirect("/");
  }

  return { supabase, user, profile };
}

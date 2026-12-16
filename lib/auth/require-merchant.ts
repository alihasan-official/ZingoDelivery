import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";

import { createClient } from "@/lib/supabase/server";
import type { ProfileRow } from "@/types/database";

export type MerchantContext = {
  supabase: Awaited<ReturnType<typeof createClient>>;
  user: User;
  profile: ProfileRow;
};

/**
 * Server-side guard for the merchant console. The middleware already blocks
 * non-merchants; this is the defense-in-depth check used by pages/actions.
 */
export async function requireMerchant(): Promise<MerchantContext> {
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

  if (!profile || profile.role !== "merchant" || !profile.is_active) {
    redirect("/");
  }

  return { supabase, user, profile };
}

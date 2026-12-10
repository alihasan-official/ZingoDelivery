import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

import { homePathForRole } from "./roles";

/** Looks up the signed-in user's role and returns their landing page. */
export async function resolveHomePath(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<string> {
  const { data, error } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();

  if (error || !data) {
    return homePathForRole(null);
  }

  return homePathForRole(data.role);
}

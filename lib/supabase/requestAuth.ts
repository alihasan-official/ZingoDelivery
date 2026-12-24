import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { User } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";

import type { Database } from "@/types/database";

import { getSupabaseEnv } from "./env";
import { createClient } from "./server";

/**
 * Resolves the signed-in user for both browser (cookie) and mobile (Bearer
 * access token) callers. Mobile apps cannot carry the web cookie jar, so geo
 * endpoints accept the Supabase access token issued to the native client.
 */
export async function getRequestUser(
  request: NextRequest,
): Promise<{ user: User | null; error: Error | null }> {
  const authorization = request.headers.get("authorization");
  if (authorization?.toLowerCase().startsWith("bearer ")) {
    const token = authorization.slice("bearer ".length).trim();
    if (!token) {
      return { user: null, error: new Error("Missing bearer token") };
    }
    const { url, key } = getSupabaseEnv();
    const supabase = createSupabaseClient<Database>(url, key, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
    const { data, error } = await supabase.auth.getUser(token);
    return { user: data.user, error: error ?? null };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  return { user, error: error ?? null };
}

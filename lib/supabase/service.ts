import { createServerClient } from "@supabase/ssr";

import type { Database } from "@/types/database";

import { getSupabaseEnv } from "./env";
import type { createClient } from "./server";
import { resolveServiceRoleKey } from "./serviceKey";

/**
 * SERVER-ONLY Supabase client using the service-role key. The key bypasses
 * RLS and must never be imported by a client component or exposed to the
 * browser. It exists so the unattended auto-dispatch engine (cron route /
 * admin Run-now) can call the service_role-only RPCs from migration 019.
 * Returns null when the key is not configured so callers can fail soft.
 * Uses a no-op cookie adapter so the returned type matches the normal
 * server client used by lib/push/send.ts.
 */
export function getServiceSupabase() {
  if (typeof window !== "undefined") {
    return null;
  }
  const key = resolveServiceRoleKey();
  if (!key) {
    return null;
  }
  const { url } = getSupabaseEnv();
  return createServerClient<Database>(url, key, {
    cookies: {
      getAll() {
        return [];
      },
      setAll() {
        // Service-role client is stateless; ignore cookie writes.
      },
    },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export type ServiceSupabaseClient = Awaited<ReturnType<typeof createClient>>;

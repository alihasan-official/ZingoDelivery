import { createClient } from "@supabase/supabase-js";

import type { Database, Json } from "@/types/database";

import { getSupabaseEnv } from "./env";
import { setRuntimeServiceKey } from "./serviceKey";

type RuntimeConfig = {
  ok: boolean;
  reason: string | null;
  serviceKey: string | null;
};

function parseRuntimeConfig(payload: Json): RuntimeConfig | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return null;
  }
  const record = payload as Record<string, Json | undefined>;
  const serviceKey =
    typeof record["service_key"] === "string" ? record["service_key"].trim() : null;
  return {
    ok: record["ok"] === true,
    reason: typeof record["reason"] === "string" ? record["reason"] : null,
    serviceKey: serviceKey && serviceKey.length > 0 ? serviceKey : null,
  };
}

/**
 * Fallback for a broken/missing SUPABASE_SERVICE_ROLE_KEY in the deploy
 * environment.
 *
 * The public anon key can call importer_runtime_config(), which returns the
 * stored server key only when the caller presents the scheduler secret. The
 * returned key is then proven against PostgREST before it is trusted, so a
 * stale value in the database can never make things worse. The route only
 * lands here when the environment key failed, so nothing changes on a
 * healthy deployment.
 */
export async function applyRuntimeServiceKey(
  secret: string,
): Promise<{ applied: boolean; reason: string }> {
  if (!secret.trim()) {
    return { applied: false, reason: "no-secret" };
  }

  let url: string;
  let anonKey: string;
  try {
    ({ url, key: anonKey } = getSupabaseEnv());
  } catch {
    return { applied: false, reason: "public-env-missing" };
  }

  const anon = createClient<Database>(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await anon.rpc("importer_runtime_config", {
    p_secret: secret,
  });
  if (error) {
    // Missing RPC (migration not applied yet) or network failure: stay on
    // the normal env-key path and report the reason to the caller.
    return { applied: false, reason: "runtime-config-unavailable" };
  }

  const config = parseRuntimeConfig(data);
  if (!config) {
    return { applied: false, reason: "runtime-config-malformed" };
  }
  if (!config.ok) {
    return { applied: false, reason: config.reason ?? "runtime-config-rejected" };
  }
  if (!config.serviceKey) {
    return { applied: false, reason: "runtime-key-missing" };
  }

  const candidate = createClient<Database>(url, config.serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const probe = await candidate
    .from("website_import_settings")
    .select("id")
    .eq("id", 1)
    .maybeSingle();
  if (probe.error || !probe.data) {
    return { applied: false, reason: "runtime-key-invalid" };
  }

  setRuntimeServiceKey(config.serviceKey);
  return { applied: true, reason: "runtime-key" };
}

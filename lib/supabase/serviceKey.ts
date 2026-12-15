import type { Json } from "@/types/database";

/**
 * Resolve the server-side Supabase service key.
 *
 * Deploy dashboards often end up with the value stored under a slightly
 * different name, or pasted with quotes/newlines — or with a stale/partial
 * value. A background worker that silently loses its key looks exactly like
 * "automation does nothing", so the lookup is deliberately forgiving:
 * it scans common variable names, sanitises the values, and prefers one
 * that actually looks like a service key.
 *
 * A runtime key (learned from the database through
 * importer_runtime_config, see lib/supabase/runtimeKey.ts) always wins,
 * because it has already been proven to work against PostgREST.
 */
const SERVICE_KEY_ENV_NAMES = [
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_SERVICE_KEY",
  "SUPABASE_SERVICE_ROLE",
  "SUPABASE_SECRET_KEY",
  "SERVICE_ROLE_KEY",
  "SERVICE_KEY",
  "SUPABASE_ADMIN_KEY",
  "SUPABASE_KEY",
] as const;

export type ServiceKeyShape =
  | "jwt"
  | "sb_secret"
  | "sb_publishable"
  | "uuid"
  | "opaque"
  | "unknown";

type KeyCandidate = {
  envName: string;
  value: string;
  score: number;
  shape: ServiceKeyShape;
  jwtRole: string | null;
  jwtRef: string | null;
  looksLikeJwt: boolean;
  looksLikePublishable: boolean;
};

let runtimeServiceKey: string | null = null;

/**
 * Installs a key that has already been verified against the project. The
 * cron route calls this after a successful importer_runtime_config lookup.
 */
export function setRuntimeServiceKey(value: string | null): void {
  const trimmed = value?.trim() ?? "";
  runtimeServiceKey = trimmed.length > 0 ? trimmed : null;
}

export function hasRuntimeServiceKey(): boolean {
  return runtimeServiceKey !== null;
}

function sanitise(value: string | undefined): string {
  return (value ?? "").trim().replace(/^["']+|["']+$/g, "").trim();
}

function decodeJwtClaims(token: string): Record<string, Json> | null {
  const parts = token.split(".");
  if (parts.length !== 3) {
    return null;
  }
  try {
    const decoded = Buffer.from(
      parts[1].replace(/-/g, "+").replace(/_/g, "/"),
      "base64",
    ).toString("utf8");
    const parsed: unknown = JSON.parse(decoded);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, Json>)
      : null;
  } catch {
    return null;
  }
}

function keyShape(value: string): ServiceKeyShape {
  if (value.startsWith("eyJ")) {
    return value.split(".").length === 3 ? "jwt" : "unknown";
  }
  if (value.startsWith("sb_secret_")) {
    return "sb_secret";
  }
  if (value.startsWith("sb_publishable_")) {
    return "sb_publishable";
  }
  if (
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value,
    )
  ) {
    return "uuid";
  }
  if (/^[A-Za-z0-9_-]{20,}$/.test(value)) {
    return "opaque";
  }
  return "unknown";
}

function scoreCandidate(
  value: string,
  claims: Record<string, Json> | null,
): number {
  if (claims?.["role"] === "service_role") {
    return 3;
  }
  if (value.startsWith("sb_secret_")) {
    return 3;
  }
  if (claims?.["role"] === "anon" || value.startsWith("sb_publishable_")) {
    // A publishable key cannot run background work; only use it when
    // nothing else exists.
    return 0;
  }
  return 1;
}

function collectCandidates(): KeyCandidate[] {
  const candidates: KeyCandidate[] = [];
  for (const envName of SERVICE_KEY_ENV_NAMES) {
    const value = sanitise(process.env[envName]);
    if (!value) {
      continue;
    }
    const claims = decodeJwtClaims(value);
    candidates.push({
      envName,
      value,
      score: scoreCandidate(value, claims),
      shape: keyShape(value),
      jwtRole: typeof claims?.["role"] === "string" ? claims["role"] : null,
      jwtRef: typeof claims?.["ref"] === "string" ? claims["ref"] : null,
      looksLikeJwt: value.split(".").length === 3,
      looksLikePublishable: value.startsWith("sb_publishable_"),
    });
  }
  return candidates;
}

export function resolveServiceRoleKey(): string | null {
  if (runtimeServiceKey) {
    return runtimeServiceKey;
  }
  const candidates = collectCandidates();
  if (candidates.length === 0) {
    return null;
  }
  candidates.sort((left, right) => right.score - left.score);
  return candidates[0].value;
}

export function serviceRoleKeyConfigured(): boolean {
  return resolveServiceRoleKey() !== null;
}

export type ServiceKeyDescription = {
  configured: boolean;
  source: "runtime" | "env" | "none";
  envName: string | null;
  length: number;
  shape: ServiceKeyShape | null;
  /** Unverified JWT payload claims that are useful for support only. */
  jwtRole: string | null;
  jwtRef: string | null;
  looksLikeJwt: boolean;
  looksLikePublishable: boolean;
  candidates: Array<{
    envName: string;
    length: number;
    shape: ServiceKeyShape;
    jwtRole: string | null;
    looksLikeJwt: boolean;
    looksLikePublishable: boolean;
  }>;
};

/**
 * Non-secret description of the configured service key, for diagnostics on
 * protected endpoints. Never returns any part of a key.
 */
export function describeServiceRoleKey(): ServiceKeyDescription {
  const candidates = collectCandidates();
  const primary = [...candidates].sort(
    (left, right) => right.score - left.score,
  )[0];
  const runtime = runtimeServiceKey;
  return {
    configured: runtime !== null || candidates.length > 0,
    source: runtime ? "runtime" : candidates.length > 0 ? "env" : "none",
    envName: primary?.envName ?? null,
    length: runtime?.length ?? primary?.value.length ?? 0,
    shape: runtime ? keyShape(runtime) : (primary?.shape ?? null),
    jwtRole: primary?.jwtRole ?? null,
    jwtRef: primary?.jwtRef ?? null,
    looksLikeJwt: primary?.looksLikeJwt ?? false,
    looksLikePublishable: primary?.looksLikePublishable ?? false,
    candidates: candidates.map((candidate) => ({
      envName: candidate.envName,
      length: candidate.value.length,
      shape: candidate.shape,
      jwtRole: candidate.jwtRole,
      looksLikeJwt: candidate.looksLikeJwt,
      looksLikePublishable: candidate.looksLikePublishable,
    })),
  };
}

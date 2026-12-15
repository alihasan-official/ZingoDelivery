import type { Json } from "@/types/database";

/**
 * Resolve the server-side Supabase service key.
 *
 * Deploy dashboards often end up with the value stored under a slightly
 * different name, or pasted with quotes/newlines. A background worker that
 * silently loses its key looks exactly like "automation does nothing", so
 * the lookup is deliberately forgiving and sanitises the value.
 */
const SERVICE_KEY_ENV_NAMES = [
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_SERVICE_KEY",
  "SUPABASE_SERVICE_ROLE",
  "SUPABASE_SECRET_KEY",
  "SERVICE_ROLE_KEY",
] as const;

function sanitise(value: string | undefined): string {
  return (value ?? "").trim().replace(/^["']+|["']+$/g, "").trim();
}

export function resolveServiceRoleKey(): string | null {
  for (const name of SERVICE_KEY_ENV_NAMES) {
    const value = sanitise(process.env[name]);
    if (value) {
      return value;
    }
  }
  return null;
}

export function serviceRoleKeyConfigured(): boolean {
  return resolveServiceRoleKey() !== null;
}

export type ServiceKeyDescription = {
  configured: boolean;
  envName: string | null;
  length: number;
  /** Unverified JWT payload claims that are useful for support only. */
  jwtRole: string | null;
  jwtRef: string | null;
  looksLikeJwt: boolean;
  looksLikePublishable: boolean;
};

function decodeJwtClaims(token: string): Json | null {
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
    return parsed && typeof parsed === "object" ? (parsed as Json) : null;
  } catch {
    return null;
  }
}

/**
 * Non-secret description of the configured service key, for diagnostics on
 * protected endpoints. Never returns any part of the key itself.
 */
export function describeServiceRoleKey(): ServiceKeyDescription {
  for (const name of SERVICE_KEY_ENV_NAMES) {
    const value = sanitise(process.env[name]);
    if (!value) {
      continue;
    }
    const claims = decodeJwtClaims(value);
    const claimRecord =
      claims && typeof claims === "object" && !Array.isArray(claims)
        ? (claims as Record<string, Json>)
        : null;
    return {
      configured: true,
      envName: name,
      length: value.length,
      jwtRole:
        typeof claimRecord?.["role"] === "string"
          ? claimRecord["role"]
          : null,
      jwtRef:
        typeof claimRecord?.["ref"] === "string" ? claimRecord["ref"] : null,
      looksLikeJwt: value.split(".").length === 3,
      looksLikePublishable: value.startsWith("sb_publishable_"),
    };
  }
  return {
    configured: false,
    envName: null,
    length: 0,
    jwtRole: null,
    jwtRef: null,
    looksLikeJwt: false,
    looksLikePublishable: false,
  };
}

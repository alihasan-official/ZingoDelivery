import { headers } from "next/headers";

/**
 * Resolves the public origin for absolute SEO URLs (sitemap/robots). Prefers
 * NEXT_PUBLIC_SITE_URL, then the forwarded host/proto of the incoming request
 * (the tunnel/proxy sets these).
 */
export async function resolveSiteOrigin(): Promise<string | null> {
  const fromEnv = process.env.NEXT_PUBLIC_SITE_URL;
  if (fromEnv) {
    try {
      return new URL(fromEnv).origin;
    } catch {
      // fall through to request headers
    }
  }

  const requestHeaders = await headers();
  const forwardedHost = requestHeaders.get("x-forwarded-host");
  const host = forwardedHost ?? requestHeaders.get("host");
  if (!host) {
    return null;
  }

  const forwardedProto = requestHeaders.get("x-forwarded-proto");
  const isLocalHost =
    host.startsWith("localhost") || host.startsWith("127.0.0.1");
  const proto =
    forwardedProto === "https" || !isLocalHost ? "https" : "http";

  try {
    return new URL(`${proto}://${host}`).origin;
  } catch {
    return null;
  }
}

/**
 * Returns a same-origin relative path for post-login redirects, or the given
 * fallback when the value looks external or malformed.
 */
export function safeNextPath(
  value: string | null | undefined,
  fallback: string,
): string {
  if (!value) {
    return fallback;
  }
  if (
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\") ||
    value.startsWith("/login")
  ) {
    return fallback;
  }
  return value;
}

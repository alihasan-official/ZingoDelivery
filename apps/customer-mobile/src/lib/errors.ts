function rawMessage(error: unknown): string {
  if (typeof error === "string") {
    return error;
  }
  if (error && typeof error === "object" && "message" in error) {
    const value = (error as { message?: unknown }).message;
    if (typeof value === "string") {
      return value;
    }
  }
  return "";
}

/** Turns Postgres/Supabase/network errors into short, actionable copy. */
export function errorMessage(
  error: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  const message = rawMessage(error).trim();
  if (!message) {
    return fallback;
  }
  const lower = message.toLowerCase();
  if (
    lower.includes("failed to fetch") ||
    lower.includes("network request failed") ||
    lower.includes("fetch failed")
  ) {
    return "Couldn't reach the server. Check your connection and try again.";
  }
  if (
    lower.includes("row-level security") ||
    lower.includes("permission denied") ||
    lower.includes("not authorized")
  ) {
    return "Your account doesn't have permission for this action.";
  }
  if (
    lower.includes("dh_fee_quotes_total_matches_breakdown") ||
    lower.includes("fee quote total does not match")
  ) {
    return "The delivery fee quote was out of date. Please try again.";
  }
  if (lower.includes("fee quote is no longer active")) {
    return "That fee quote expired. Please try again.";
  }
  if (lower.includes("dh_feedback_order_id_key") || lower.includes("duplicate key")) {
    return "This request was already submitted.";
  }
  if (lower.includes("invalid login credentials")) {
    return "Incorrect email or password.";
  }
  if (lower.includes("email not confirmed")) {
    return "Confirm your email address, then sign in.";
  }
  if (lower.includes("user already registered")) {
    return "An account with this email already exists. Try signing in.";
  }
  if (lower.includes("password should be")) {
    return "Use a password with at least 6 characters.";
  }
  return message;
}

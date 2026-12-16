/**
 * Maps developer-facing Supabase Auth errors to plain-language copy with a
 * clear next step. Unknown errors fall back to a safe generic message so raw
 * provider strings never reach customers.
 */
export function friendlyAuthError(message: string | undefined | null): string {
  const normalized = (message ?? "").toLowerCase();

  if (!normalized) {
    return "We could not complete that request. Please try again.";
  }

  if (
    normalized.includes("invalid login credentials") ||
    normalized.includes("invalid_credentials")
  ) {
    return "Email or password is incorrect. Try again, or reset your password.";
  }

  if (
    normalized.includes("email not confirmed") ||
    normalized.includes("email_not_confirmed")
  ) {
    return "Confirm your email first. Check your inbox for the confirmation link, then log in.";
  }

  if (
    normalized.includes("user already registered") ||
    normalized.includes("user already exists") ||
    normalized.includes("already been registered")
  ) {
    return "An account with this email already exists. Log in or reset your password.";
  }

  if (
    normalized.includes("password should be at least") ||
    normalized.includes("password is too short") ||
    normalized.includes("weak password")
  ) {
    return "Choose a password with at least 8 characters.";
  }

  if (
    normalized.includes("reauthentication") ||
    normalized.includes("reauth") ||
    normalized.includes("session expired") ||
    normalized.includes("session missing")
  ) {
    return "Your session has expired. Log in again and retry.";
  }

  if (
    normalized.includes("rate limit") ||
    normalized.includes("too many requests") ||
    normalized.includes("security purposes")
  ) {
    return "Too many attempts. Wait a few minutes and try again.";
  }

  if (
    normalized.includes("unable to validate email") ||
    normalized.includes("invalid email") ||
    normalized.includes("email address is invalid")
  ) {
    return "Enter a valid email address.";
  }

  if (
    normalized.includes("signups not allowed") ||
    normalized.includes("signup is disabled")
  ) {
    return "New sign-ups are temporarily unavailable. Please try again later.";
  }

  if (
    normalized.includes("same password") ||
    normalized.includes("different from the old password")
  ) {
    return "Choose a new password that is different from your current one.";
  }

  return "We could not complete that request. Please try again.";
}

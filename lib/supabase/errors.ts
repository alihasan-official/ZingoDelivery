import type { PostgrestError } from "@supabase/supabase-js";

export function friendlyDbError(
  error: PostgrestError,
  fallback = "Could not save your changes.",
): string {
  switch (error.code) {
    case "23505":
      return "That value is already in use. Try a different name or code.";
    case "23503":
      return "A linked record no longer exists. Refresh the page and try again.";
    case "23514":
      return "Some values are outside the allowed range.";
    case "42501":
    case "PGRST301":
      return "You do not have permission to change this.";
    default:
      return error.message || fallback;
  }
}

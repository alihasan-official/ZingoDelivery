import type { createClient } from "@/lib/supabase/client";
import type { Json } from "@/types/database";

type RiderBrowserClient = ReturnType<typeof createClient>;

export type RiderLocationPush = {
  error: { message: string; code: string | undefined } | null;
};

function wrappedFailure(value: Json): string | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }

  if (value.ok === false) {
    return typeof value.error === "string"
      ? value.error
      : "The rider location update was rejected by the server.";
  }

  return null;
}

/**
 * The customer map needs at least one rider fix immediately after a claim.
 * `p_heading` is a newer argument, so if the hosted function has not been
 * re-applied yet we retry with the original three-argument signature instead
 * of silently dropping the GPS update.
 */
function isHeadingParamMissing(code: string | undefined, message: string) {
  if (code === "PGRST202") {
    return true;
  }

  return /p_heading|could not find the function|no matches were found in the schema cache/i.test(
    message,
  );
}

export async function pushRiderLocation(
  supabase: RiderBrowserClient,
  args: {
    orderId: string;
    lat: number;
    lng: number;
    heading?: number | null;
  },
): Promise<RiderLocationPush> {
  const heading =
    typeof args.heading === "number" && Number.isFinite(args.heading)
      ? args.heading
      : 0;

  const primary = await supabase.rpc("update_rider_location", {
    p_order_id: args.orderId,
    p_lat: args.lat,
    p_lng: args.lng,
    p_heading: heading,
  });

  if (!primary.error) {
    const wrapped = wrappedFailure(primary.data);
    return wrapped ? { error: { message: wrapped, code: undefined } } : { error: null };
  }

  const message = primary.error.message ?? "";

  if (!isHeadingParamMissing(primary.error.code, message)) {
    return { error: { message, code: primary.error.code } };
  }

  const legacy = await supabase.rpc("update_rider_location", {
    p_order_id: args.orderId,
    p_lat: args.lat,
    p_lng: args.lng,
  });

  if (legacy.error) {
    return {
      error: {
        message: legacy.error.message ?? "",
        code: legacy.error.code,
      },
    };
  }

  const wrapped = wrappedFailure(legacy.data);
  return wrapped ? { error: { message: wrapped, code: undefined } } : { error: null };
}

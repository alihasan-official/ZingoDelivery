import * as webPush from "web-push";

import type { createClient } from "@/lib/supabase/server";

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

export type PushPayload = {
  title: string;
  body: string;
  url?: string;
  tag?: string;
};

let configured = false;

function ensureConfigured(): boolean {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) {
    return false;
  }
  if (!configured) {
    webPush.setVapidDetails(
      process.env.VAPID_SUBJECT || "mailto:riders@zingodelivery.local",
      publicKey,
      privateKey,
    );
    configured = true;
  }
  return true;
}

/**
 * Sends a Web Push notification to every active subscription of the given
 * users. Uses the caller's (admin) Supabase session — RLS lets admins read
 * subscriptions, so no service-role key is involved. Dead subscriptions
 * (404/410) are deactivated. Never throws: push is best-effort and must not
 * break the admin action that triggered it.
 */
export async function sendPushToUsers(
  supabase: SupabaseClient,
  userIds: string[],
  payload: PushPayload,
): Promise<number> {
  if (userIds.length === 0) {
    return 0;
  }
  try {
    if (!ensureConfigured()) {
      return 0;
    }
    const { data: subscriptions, error } = await supabase
      .from("push_subscriptions")
      .select("endpoint, p256dh, auth_secret")
      .in("user_id", userIds)
      .eq("is_active", true);
    if (error || !subscriptions || subscriptions.length === 0) {
      return 0;
    }

    let sent = 0;
    await Promise.all(
      subscriptions.map(async (subscription) => {
        try {
          await webPush.sendNotification(
            {
              endpoint: subscription.endpoint,
              keys: {
                p256dh: subscription.p256dh,
                auth: subscription.auth_secret,
              },
            },
            JSON.stringify(payload),
          );
          sent += 1;
        } catch (error) {
          const statusCode = (error as { statusCode?: number }).statusCode;
          if (statusCode === 404 || statusCode === 410) {
            await supabase
              .from("push_subscriptions")
              .update({ is_active: false })
              .eq("endpoint", subscription.endpoint);
          }
        }
      }),
    );
    return sent;
  } catch {
    return 0;
  }
}

function isUuidLike(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  );
}

/**
 * Pushes to riders who could actually claim a load of p_cod right now
 * (auto-dispatch eligibility from migration 019: active, available, no
 * active orders/trip, COD headroom). Returns the riders pushed to so the
 * caller can record who was notified. Never throws.
 */
export async function sendPushToEligibleRiders(
  supabase: SupabaseClient,
  payload: PushPayload,
  cod: number,
): Promise<string[]> {
  const { data, error } = await supabase.rpc(
    "get_eligible_rider_ids_for_cod",
    { p_cod: cod },
  );
  if (error || !Array.isArray(data)) {
    return [];
  }
  const riderIds = data.filter(
    (value): value is string =>
      typeof value === "string" && isUuidLike(value),
  );
  if (riderIds.length === 0) {
    return [];
  }
  await sendPushToUsers(supabase, riderIds, payload);
  return riderIds;
}

export async function sendPushToAvailableRiders(
  supabase: SupabaseClient,
  payload: PushPayload,
): Promise<number> {
  const { data: riders, error } = await supabase
    .from("profiles")
    .select("id")
    .eq("role", "rider")
    .eq("is_active", true)
    .eq("is_available", true);
  if (error || !riders || riders.length === 0) {
    return 0;
  }
  return sendPushToUsers(
    supabase,
    riders.map((rider) => rider.id),
    payload,
  );
}

import {
  findBestStopPermutation,
  getOsrmTableMatrix,
  type OptimizableTripStop,
} from "@/lib/delivery/osrm";
import { sendPushToEligibleRiders } from "@/lib/push/send";
import type { ServiceSupabaseClient } from "@/lib/supabase/service";
import { formatBdt } from "@/lib/utils/format";
import type { Json } from "@/types/database";

export type AutoDispatchSource = "cron" | "admin";

export type AutoDispatchSummary = {
  status: "completed" | "skipped" | "failed" | "disabled";
  reason: string | null;
  runId: string | null;
  candidates: number;
  tripsCreated: number;
  tripIds: string[];
  expired: number;
  held: number;
  singlesNotified: number;
  optimized: number;
  outboxSent: number;
  outboxDiscarded: number;
  errors: string[];
};

function emptySummary(): AutoDispatchSummary {
  return {
    status: "completed",
    reason: null,
    runId: null,
    candidates: 0,
    tripsCreated: 0,
    tripIds: [],
    expired: 0,
    held: 0,
    singlesNotified: 0,
    optimized: 0,
    outboxSent: 0,
    outboxDiscarded: 0,
    errors: [],
  };
}

function isObject(value: Json | undefined | null): value is {
  [key: string]: Json | undefined;
} {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: Json | undefined): string {
  return typeof value === "string" ? value : "";
}

function asNumber(value: Json | undefined): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function truncate(message: string): string {
  return message.length > 300 ? `${message.slice(0, 297)}...` : message;
}

export type OutboxDrainCounts = {
  outboxSent: number;
  outboxDiscarded: number;
};

/**
 * Is a queued push still true? A trip queued minutes ago may since have
 * been claimed or cancelled, and a single order may since have been
 * assigned or batched into a trip — pushing the stale alert would send
 * riders after work that no longer exists. Returns null on lookup error
 * so the caller can retry later instead of discarding.
 */
async function outboxRowStillValid(
  client: ServiceSupabaseClient,
  row: {
    kind: string;
    trip_id: string | null;
    order_id: string | null;
  },
): Promise<boolean | null> {
  if (row.kind === "trip") {
    if (!row.trip_id) {
      return false;
    }
    const { data, error } = await client
      .from("delivery_trips")
      .select("status, rider_id")
      .eq("id", row.trip_id)
      .maybeSingle();
    if (error) {
      return null;
    }
    return Boolean(data && data.status === "open" && !data.rider_id);
  }
  if (row.kind === "single") {
    if (!row.order_id) {
      return false;
    }
    const { data, error } = await client
      .from("orders")
      .select("status, rider_id, trip_id")
      .eq("id", row.order_id)
      .maybeSingle();
    if (error) {
      return null;
    }
    return Boolean(
      data &&
        data.status === "ready_for_pickup" &&
        !data.rider_id &&
        !data.trip_id,
    );
  }
  return false;
}

/**
 * Flush push notifications queued by the DB-native scheduler (migration
 * 023). Works with either the service-role client or an admin-session
 * client (migration 025 grants admins outbox access + the eligible-rider
 * lookup). Each row is claimed first (stamp-then-send) so concurrent
 * drains cannot double-push; stale rows are discarded, and rows with no
 * eligible rider yet are released back to the queue for the next drain.
 * Best-effort: any failure (including the table not existing yet
 * pre-023) is ignored.
 */
export async function drainAutoDispatchOutbox(
  client: ServiceSupabaseClient,
  counts: OutboxDrainCounts,
): Promise<void> {
  try {
    type DrainRow = {
      id: string;
      kind: string;
      trip_id: string | null;
      order_id: string | null;
      cod_snapshot: number | null;
      order_numbers: string;
      zone_name: string;
      attempt_count?: number | null;
      next_attempt_at?: string | null;
    };
    const baseSelect =
      "id, kind, trip_id, order_id, cod_snapshot, order_numbers, zone_name";
    let rows: DrainRow[] | null = null;
    let backoffAvailable = true;
    const primary = await client
      .from("auto_dispatch_outbox")
      .select(`${baseSelect}, attempt_count, next_attempt_at`)
      .is("sent_at", null)
      .lte("next_attempt_at", new Date().toISOString())
      .order("created_at", { ascending: true })
      .limit(50);
    if (!primary.error && primary.data) {
      rows = primary.data as unknown as DrainRow[];
    } else {
      // Pre-039 schema: fall back to the pre-backoff drain behavior.
      backoffAvailable = false;
      const fallback = await client
        .from("auto_dispatch_outbox")
        .select(baseSelect)
        .is("sent_at", null)
        .order("created_at", { ascending: true })
        .limit(50);
      if (fallback.error || !fallback.data) {
        return;
      }
      rows = fallback.data as unknown as DrainRow[];
    }
    for (const row of rows ?? []) {
      // Claim the row before sending: only the drain that stamps it may
      // push for it, so two engines running at once cannot double-push.
      const claimedAt = new Date().toISOString();
      const { data: claimed, error: claimError } = await client
        .from("auto_dispatch_outbox")
        .update({ sent_at: claimedAt })
        .eq("id", row.id)
        .is("sent_at", null)
        .select("id");
      if (claimError || !claimed || claimed.length === 0) {
        continue;
      }

      const release = async (): Promise<void> => {
        const patch: {
          sent_at: string | null;
          attempt_count?: number;
          next_attempt_at?: string;
        } = { sent_at: null };
        if (backoffAvailable) {
          const attempts = (row.attempt_count ?? 0) + 1;
          const delayMinutes = Math.min(60, 2 ** Math.min(attempts, 6));
          patch.attempt_count = attempts;
          patch.next_attempt_at = new Date(
            Date.now() + delayMinutes * 60_000,
          ).toISOString();
        }
        await client
          .from("auto_dispatch_outbox")
          .update(patch)
          .eq("id", row.id)
          .eq("sent_at", claimedAt);
      };

      const stillValid = await outboxRowStillValid(client, row);
      if (stillValid === null) {
        await release();
        continue;
      }
      if (!stillValid) {
        counts.outboxDiscarded += 1;
        continue;
      }

      const cod = Number(row.cod_snapshot ?? 0);
      const notified =
        row.kind === "trip" && row.trip_id
          ? await sendPushToEligibleRiders(
              client,
              {
                title: "New delivery trip",
                body: `${row.order_numbers} · ${row.zone_name} · collect ${formatBdt(cod)} COD`,
                url: "/rider",
                tag: `trip-${row.trip_id}`,
              },
              cod,
            )
          : row.kind === "single" && row.order_id
            ? await sendPushToEligibleRiders(
                client,
                {
                  title: "Order ready in pool",
                  body: `${row.order_numbers} is packed and waiting to be claimed.`,
                  url: "/rider",
                  tag: `pool-${row.order_id}`,
                },
                cod,
              )
            : [];
      if (notified.length === 0) {
        // No eligible rider right now — keep the alert queued.
        await release();
        continue;
      }
      counts.outboxSent += 1;
      if (row.kind === "single" && row.order_id) {
        await client
          .from("orders")
          .update({ pool_notified_at: new Date().toISOString() })
          .eq("id", row.order_id)
          .is("pool_notified_at", null);
      }
    }
  } catch {
    return;
  }
}

type PendingStop = {
  id: string;
  kind: "pickup" | "delivery";
  order_id: string | null;
  sequence: number;
  lat: number;
  lng: number;
};

/**
 * Best-effort OSRM optimization of a freshly created trip (migration 020).
 * Returns true only when a strictly faster precedence-valid order was
 * applied. Any failure leaves the deterministic 016 sequence untouched.
 */
async function optimizeCreatedTrip(
  client: ServiceSupabaseClient,
  tripId: string,
): Promise<boolean> {
  try {
    const { data: trip } = await client
      .from("delivery_trips")
      .select("zone_id")
      .eq("id", tripId)
      .maybeSingle();
    if (!trip?.zone_id) {
      return false;
    }
    const { data: zone } = await client
      .from("zones")
      .select("id")
      .eq("id", trip.zone_id)
      .maybeSingle();
    if (!zone) {
      return false;
    }

    const { data: stopRows } = await client
      .from("delivery_stops")
      .select("id, kind, order_id, sequence, lat, lng, status")
      .eq("trip_id", tripId)
      .in("status", ["pending", "arrived"])
      .order("sequence", { ascending: true });
    if (!stopRows || stopRows.length < 2) {
      return false;
    }
    const stops: PendingStop[] = [];
    for (const row of stopRows) {
      if (row.lat === null || row.lng === null) {
        return false;
      }
      stops.push({
        id: row.id,
        kind: row.kind,
        order_id: row.order_id,
        sequence: row.sequence,
        lat: row.lat,
        lng: row.lng,
      });
    }

    const { data: linkRows } = await client
      .from("trip_stop_orders")
      .select("stop_id, order_id")
      .in(
        "stop_id",
        stops.map((stop) => stop.id),
      );
    const pickupIdsByOrder = new Map<string, string[]>();
    const stopById = new Map(stops.map((stop) => [stop.id, stop]));
    for (const link of linkRows ?? []) {
      const stop = stopById.get(link.stop_id);
      if (stop?.kind === "pickup") {
        const existing = pickupIdsByOrder.get(link.order_id) ?? [];
        existing.push(stop.id);
        pickupIdsByOrder.set(link.order_id, existing);
      }
    }

    const optimizable: OptimizableTripStop[] = stops.map((stop) => ({
      id: stop.id,
      kind: stop.kind,
      prerequisiteIds:
        stop.kind === "delivery" && stop.order_id
          ? (pickupIdsByOrder.get(stop.order_id) ?? [])
          : [],
    }));

    const origin = stops.find((stop) => stop.lat !== null && stop.lng !== null);
    if (!origin || origin.lat === null || origin.lng === null) {
      return false;
    }
    const matrix = await getOsrmTableMatrix(
      origin.lat,
      origin.lng,
      stops.map((stop) => ({ lat: stop.lat, lng: stop.lng })),
    );
    if (!matrix) {
      return false;
    }
    const best = findBestStopPermutation(optimizable, matrix);
    if (!best) {
      return false;
    }

    // Cost of the current (database) order under the same matrix; only an
    // actual improvement is worth locking in.
    let currentMinutes = 0;
    let fromIndex = 0;
    for (const stop of stops) {
      const stopIndex = stops.indexOf(stop);
      const seconds = matrix.durationsSec[fromIndex]?.[stopIndex + 1];
      if (typeof seconds !== "number") {
        return false;
      }
      currentMinutes +=
        Math.max(1, Math.round(seconds / 60)) +
        (stop.kind === "pickup" ? 3 : 2);
      fromIndex = stopIndex + 1;
    }
    if (best.totalMinutes >= currentMinutes) {
      return false;
    }

    const { error } = await client.rpc("apply_trip_sequence", {
      p_trip_id: tripId,
      p_stop_ids: best.orderedStops.map((stop) => stop.id),
      p_leg_km: best.legKm,
      p_leg_minutes: best.legMinutes,
    });
    return !error;
  } catch {
    return false;
  }
}

/**
 * OSRM-optimize the given trips (best-effort). Sequential on purpose:
 * a pass touches at most a handful of just-created trips.
 */
async function optimizeTrips(
  client: ServiceSupabaseClient,
  tripIds: string[],
): Promise<number> {
  let optimized = 0;
  for (const tripId of tripIds) {
    if (await optimizeCreatedTrip(client, tripId)) {
      optimized += 1;
    }
  }
  return optimized;
}

/**
 * One auto-dispatch pass (wave 8: single creation engine).
 *
 * Creation -- expire, candidate selection, clustering, trip creation --
 * lives ONLY in the DB-native engine run_auto_dispatch_db()
 * (migrations 023/036, advisory-locked, pg_cron scheduled). This TS pass
 * no longer clusters or creates trips. It:
 *   1. flushes push alerts queued by earlier DB-native runs,
 *   2. delegates creation to run_auto_dispatch_db() via the service role
 *      (grant added in migration 036; the 024 admin wrapper is the same
 *      engine for Admin "Run now" without a service key),
 *   3. flushes the pushes that run just queued, and
 *   4. OSRM-optimizes the trips created in this window (best-effort;
 *      failure leaves the deterministic DB sequence untouched).
 *
 * Safe to call concurrently with the pg_cron schedule: the DB engine's
 * advisory lock serializes creation, and the outbox claim stamp-then-send
 * prevents double pushes.
 */
export async function runAutoDispatch(
  client: ServiceSupabaseClient,
  _source: AutoDispatchSource,
): Promise<AutoDispatchSummary> {
  const summary = emptySummary();

  // Queued pushes from DB-native runs flush on every pass, even when
  // automation is disabled (the alerts describe already-created trips).
  await drainAutoDispatchOutbox(client, summary);

  const { data: settings, error: settingsError } = await client
    .from("automation_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();
  if (settingsError || !settings) {
    summary.status = "failed";
    summary.reason = "automation_settings_unavailable";
    summary.errors.push(
      truncate(
        settingsError?.message ??
          "Automation settings are unavailable. Apply migration 019.",
      ),
    );
    return summary;
  }
  if (!settings.enabled) {
    summary.status = "disabled";
    summary.reason = "disabled";
    return summary;
  }

  // 2) Delegate creation to the single DB engine. Allow one minute of
  // clock skew when collecting this pass's trips below.
  const windowStart = new Date(Date.now() - 60000).toISOString();
  const { data, error } = await client.rpc("run_auto_dispatch_db");
  if (error) {
    summary.status = "failed";
    summary.reason = "run_failed";
    summary.errors.push(
      /does not exist|permission denied|42501|42883/i.test(error.message)
        ? "Auto-dispatch engine unavailable. Apply migration 036 (grants run_auto_dispatch_db to service_role), then retry."
        : truncate(error.message),
    );
    return summary;
  }
  if (!isObject(data)) {
    summary.status = "failed";
    summary.reason = "run_failed";
    summary.errors.push("Auto-dispatch engine returned no summary.");
    return summary;
  }

  const dbStatus = asString(data.status);
  if (dbStatus === "disabled") {
    summary.status = "disabled";
    summary.reason = "disabled";
    return summary;
  }
  if (dbStatus === "skipped") {
    summary.status = "skipped";
    summary.reason = "already_running";
    return summary;
  }
  if (dbStatus !== "completed") {
    summary.status = "failed";
    summary.reason = "run_failed";
    const dbErrors = Array.isArray(data.errors) ? data.errors : [];
    for (const entry of dbErrors) {
      if (typeof entry === "string" && entry.length > 0) {
        summary.errors.push(truncate(entry));
      }
    }
    if (summary.errors.length === 0) {
      summary.errors.push("Auto-dispatch engine failed. Check server logs.");
    }
    return summary;
  }

  summary.candidates = asNumber(data.candidates_count);
  summary.tripsCreated = asNumber(data.trips_created);
  summary.expired = asNumber(data.expired_count);
  summary.held = asNumber(data.held_count);
  // DB engine queues single-order alerts in the outbox; they are counted
  // as sent/discarded by the drain below, not here.
  summary.singlesNotified = 0;

  // 3) Flush the pushes queued by the run above (same pass, so riders see
  // new trips immediately instead of on the next minute's pass).
  await drainAutoDispatchOutbox(client, summary);

  // 4) OSRM-optimize trips created in this window that are still open
  // (never claimed/in-progress: the rider must not have their stop order
  // changed mid-run). Best-effort: any failure keeps the DB sequence.
  const { data: tripRows } = await client
    .from("delivery_trips")
    .select("id")
    .eq("status", "open")
    .gte("created_at", windowStart)
    .order("created_at", { ascending: true })
    .limit(20);
  const tripIds = (tripRows ?? []).map((row) => row.id);
  summary.tripIds = tripIds;
  summary.optimized = await optimizeTrips(client, tripIds);

  summary.status = "completed";
  return summary;
}

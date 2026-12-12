import {
  CASH_LIMIT_BDT,
  clusterAutoDispatchCandidates,
} from "@/lib/delivery/autoCluster";
import {
  findBestStopPermutation,
  getOsrmTableMatrix,
  type OptimizableTripStop,
} from "@/lib/delivery/osrm";
import { isUuid } from "@/lib/forms/parse";
import { sendPushToEligibleRiders } from "@/lib/push/send";
import type { ServiceSupabaseClient } from "@/lib/supabase/service";
import { formatBdt } from "@/lib/utils/format";
import type {
  AutoDispatchCandidate,
  Json,
} from "@/types/database";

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

function asNullableString(value: Json | undefined): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function asNullableNumber(value: Json | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function parseCandidate(value: Json): AutoDispatchCandidate | null {
  if (!isObject(value)) {
    return null;
  }
  const id = asString(value.id);
  const orderNumber = asString(value.order_number);
  if (!isUuid(id) || !orderNumber) {
    return null;
  }
  const pickupStopKeys = Array.isArray(value.pickup_stop_keys)
    ? value.pickup_stop_keys.filter(
        (entry): entry is string => typeof entry === "string",
      )
    : [];
  const candidateKind =
    value.candidate_kind === "immediate_single" ||
    value.candidate_kind === "released_single"
      ? value.candidate_kind
      : "batch";
  return {
    id,
    order_number: orderNumber,
    candidate_kind: candidateKind,
    status: asString(value.status) as AutoDispatchCandidate["status"],
    created_at: asString(value.created_at),
    ready_at: asNullableString(value.ready_at),
    zone_id: asNullableString(value.zone_id),
    zone_name: asString(value.zone_name) || "Zone",
    customer_name: asString(value.customer_name),
    delivery_address: asString(value.delivery_address),
    delivery_lat: asNullableNumber(value.delivery_lat),
    delivery_lng: asNullableNumber(value.delivery_lng),
    total_payable: asNumber(value.total_payable),
    pool_notified_at: asNullableString(value.pool_notified_at),
    pickup_stop_keys: pickupStopKeys,
  };
}

function parseCandidates(value: Json | null | undefined): AutoDispatchCandidate[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const candidates: AutoDispatchCandidate[] = [];
  for (const entry of value) {
    const parsed = parseCandidate(entry);
    if (parsed) {
      candidates.push(parsed);
    }
  }
  return candidates;
}

function parseRiderIds(value: Json | null | undefined): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter(
    (entry): entry is string => typeof entry === "string" && isUuid(entry),
  );
}

function parseTripId(value: Json | null | undefined): string | null {
  if (!isObject(value)) {
    return null;
  }
  const id = asString(value.id);
  return isUuid(id) ? id : null;
}

function truncate(message: string): string {
  return message.length > 300 ? `${message.slice(0, 297)}...` : message;
}

async function finishRun(
  client: ServiceSupabaseClient,
  summary: AutoDispatchSummary,
  errorMessage: string | null,
): Promise<void> {
  if (!summary.runId) {
    return;
  }
  const summaryJson: Json = {
    status: summary.status,
    reason: summary.reason,
    candidates: summary.candidates,
    trips_created: summary.tripsCreated,
    expired: summary.expired,
    held: summary.held,
    singles_notified: summary.singlesNotified,
    optimized: summary.optimized,
    outbox_sent: summary.outboxSent,
    outbox_discarded: summary.outboxDiscarded,
    errors: summary.errors,
  };
  await client
    .from("automation_runs")
    .update({
      status: summary.status === "failed" ? "failed" : "completed",
      candidates_count: summary.candidates,
      trips_created: summary.tripsCreated,
      expired_count: summary.expired,
      held_count: summary.held,
      singles_notified: summary.singlesNotified,
      summary: summaryJson,
      error: errorMessage,
      finished_at: new Date().toISOString(),
    })
    .eq("id", summary.runId);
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
    const { data, error } = await client
      .from("auto_dispatch_outbox")
      .select("id, kind, trip_id, order_id, cod_snapshot, order_numbers, zone_name")
      .is("sent_at", null)
      .order("created_at", { ascending: true })
      .limit(50);
    if (error || !data) {
      return;
    }
    for (const row of data) {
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
        await client
          .from("auto_dispatch_outbox")
          .update({ sent_at: null })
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
      .select("hub_lat, hub_lng")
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

    const matrix = await getOsrmTableMatrix(
      zone.hub_lat,
      zone.hub_lng,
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
 * One auto-dispatch pass: expire stale open trips, batch waiting ready
 * orders into trips riders can claim, and push one-time pool alerts for
 * lone orders. Safe to call concurrently — the automation_runs unique
 * index admits a single running pass; others return `skipped`.
 */
export async function runAutoDispatch(
  client: ServiceSupabaseClient,
  source: AutoDispatchSource,
): Promise<AutoDispatchSummary> {
  const summary = emptySummary();

  // Queued pushes from DB-native runs (migration 023) flush whenever this
  // engine runs with a working service key, even if automation is off.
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

  const { data: runRow, error: runError } = await client
    .from("automation_runs")
    .insert({ source, status: "running" })
    .select("id")
    .maybeSingle();
  if (runError || !runRow) {
    if (runError?.code === "23505") {
      summary.status = "skipped";
      summary.reason = "already_running";
      return summary;
    }
    summary.status = "failed";
    summary.reason = "run_lock_failed";
    summary.errors.push(truncate(runError?.message ?? "Could not start run."));
    return summary;
  }
  summary.runId = runRow.id;

  try {
    // 1) Expire trips nobody claimed in time; their orders split into the
    // legacy single-order pool (migration 021) and are picked up below as
    // released_single candidates in this same run.
    const { data: expireData, error: expireError } = await client.rpc(
      "system_expire_unclaimed_trips",
      {
        p_expiry_minutes: settings.unclaimed_expiry_minutes,
      },
    );
    if (expireError) {
      throw new Error(expireError.message);
    }
    if (isObject(expireData)) {
      summary.expired = asNumber(expireData.expired_count);
    }

    // 2) Candidates: aged 'batch' rows cluster; 'immediate_single' (quiet
    // zone) and 'released_single' (split from an expired trip) rows go
    // straight to the one-time legacy pool push in step 4.
    const { data: candidateData, error: candidateError } = await client.rpc(
      "get_auto_dispatch_candidates",
    );
    if (candidateError) {
      throw new Error(candidateError.message);
    }
    const candidates = parseCandidates(candidateData);
    summary.candidates = candidates.length;

    const batchCandidates = candidates.filter(
      (candidate) => candidate.candidate_kind === "batch",
    );
    const directSingles = candidates.filter(
      (candidate) => candidate.candidate_kind !== "batch",
    );
    const { clusters, singles: batchSingles } = clusterAutoDispatchCandidates(
      batchCandidates,
      {
        maxOrders: settings.max_orders,
        maxPinKm: Number(settings.max_pin_km),
        cashLimit: CASH_LIMIT_BDT,
      },
    );
    const singles = [...batchSingles, ...directSingles];

    // 3) Create a trip per cluster and push it to eligible riders.
    for (const cluster of clusters) {
      const orderIds = cluster.map((order) => order.id);
      const cod = cluster.reduce((sum, order) => sum + order.total_payable, 0);

      const { data: eligibleData } = await client.rpc(
        "get_eligible_rider_ids_for_cod",
        { p_cod: cod },
      );
      if (parseRiderIds(eligibleData).length === 0) {
        summary.held += 1;
        continue;
      }

      const { data: tripData, error: tripError } = await client.rpc(
        "system_create_delivery_trip",
        { p_order_ids: orderIds },
      );
      if (tripError) {
        summary.held += 1;
        summary.errors.push(truncate(tripError.message));
        continue;
      }
      const tripId = parseTripId(tripData);
      if (!tripId) {
        summary.held += 1;
        summary.errors.push("Trip creation returned no trip id.");
        continue;
      }
      summary.tripsCreated += 1;
      summary.tripIds.push(tripId);

      if (await optimizeCreatedTrip(client, tripId)) {
        summary.optimized += 1;
      }

      const orderNumbers = cluster.map((order) => order.order_number).join(" + ");
      await sendPushToEligibleRiders(
        client,
        {
          title: "New delivery trip",
          body: `${orderNumbers} · ${cluster[0]?.zone_name ?? "Zone"} · collect ${formatBdt(cod)} COD`,
          url: "/rider",
          tag: `trip-${tripId}`,
        },
        cod,
      );
    }

    // 4) Lone orders keep the legacy pool flow with a one-time push.
    for (const single of singles) {
      if (single.pool_notified_at !== null) {
        continue;
      }
      const notified = await sendPushToEligibleRiders(
        client,
        {
          title: "Order ready in pool",
          body: `${single.order_number} is packed and waiting to be claimed.`,
          url: "/rider",
          tag: `pool-${single.id}`,
        },
        single.total_payable,
      );
      if (notified.length === 0) {
        continue;
      }
      const { data: updated } = await client
        .from("orders")
        .update({ pool_notified_at: new Date().toISOString() })
        .eq("id", single.id)
        .is("pool_notified_at", null)
        .select("id");
      if (updated && updated.length > 0) {
        summary.singlesNotified += 1;
      }
    }

    summary.status = "completed";
    await finishRun(client, summary, null);
    return summary;
  } catch (error) {
    summary.status = "failed";
    summary.reason = "run_failed";
    const message = error instanceof Error ? error.message : "Unknown error";
    if (!summary.errors.includes(truncate(message))) {
      summary.errors.push(truncate(message));
    }
    await finishRun(client, summary, truncate(message));
    return summary;
  }
}

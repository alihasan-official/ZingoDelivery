"use server";

import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/auth/require-admin";
import {
  drainAutoDispatchOutbox,
  runAutoDispatch,
} from "@/lib/delivery/autoDispatch";
import {
  isUuid,
  readDecimal,
  readInteger,
  readString,
} from "@/lib/forms/parse";
import type { FormState } from "@/lib/forms/types";
import { getServiceSupabase } from "@/lib/supabase/service";
import { friendlyDbError } from "@/lib/supabase/errors";

function tripErrorMessage(message: string | undefined): string {
  if (!message) {
    return "The trip could not be saved. Please try again.";
  }
  if (/same zone/i.test(message)) {
    return "Orders in one trip must be in the same zone. Tick orders from one zone only.";
  }
  if (/too far apart/i.test(message)) {
    return "Those delivery addresses are too far apart for one trip (6 km max).";
  }
  if (/already assigned/i.test(message)) {
    return "One of those orders was just assigned. Refresh the board.";
  }
  if (/at most 3|at least one/i.test(message)) {
    return message;
  }
  if (/no longer be cancelled|already started/i.test(message)) {
    return "This trip has already started and cannot be cancelled.";
  }
  if (/admin access required/i.test(message)) {
    return "Your admin session expired. Log in again.";
  }
  if (/function .*does not exist|42883/i.test(message)) {
    return "Trip dispatch is not available yet. Apply migrations 016-025 first.";
  }
  return message.length <= 180
    ? message
    : "The trip could not be saved. Please try again.";
}

export async function createTrip(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireAdmin();

  const orderIds = formData
    .getAll("order_ids")
    .map((value) => String(value))
    .filter((value) => isUuid(value));

  if (orderIds.length === 0 || orderIds.length > 3) {
    return {
      error: "Tick 1 to 3 orders from the same zone to create a trip.",
      success: null,
    };
  }

  if (new Set(orderIds).size !== orderIds.length) {
    return { error: "Duplicate orders selected.", success: null };
  }

  const { error } = await supabase.rpc("create_delivery_trip", {
    p_order_ids: orderIds,
  });

  if (error) {
    return { error: tripErrorMessage(error.message), success: null };
  }

  revalidatePath("/admin/dispatch");
  revalidatePath("/admin/orders");
  revalidatePath("/rider");

  return {
    error: null,
    success: "Trip created in the rider pool. Riders can claim it now.",
  };
}

function clampInt(value: number | null, fallback: number, min: number, max: number): number {
  if (value === null) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

function clampDecimal(
  value: number | null,
  fallback: number,
  min: number,
  max: number,
): number {
  if (value === null || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

export async function setAutomationEnabled(formData: FormData): Promise<void> {
  const { supabase, user } = await requireAdmin();
  const enabled = readString(formData, "enabled") === "true";

  const { error } = await supabase
    .from("automation_settings")
    .update({ enabled, updated_by: user.id, updated_at: new Date().toISOString() })
    .eq("id", 1);

  if (error) {
    throw new Error(friendlyDbError(error));
  }

  revalidatePath("/admin/dispatch");
}

export async function updateAutomationSettings(formData: FormData): Promise<void> {
  const { supabase, user } = await requireAdmin();

  const { error } = await supabase
    .from("automation_settings")
    .update({
      wait_minutes: clampInt(readInteger(formData, "wait_minutes"), 5, 0, 120),
      unclaimed_expiry_minutes: clampInt(
        readInteger(formData, "unclaimed_expiry_minutes"),
        15,
        1,
        1440,
      ),
      max_pin_km: clampDecimal(readDecimal(formData, "max_pin_km"), 3.5, 1, 6),
      updated_by: user.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", 1);

  if (error) {
    throw new Error(friendlyDbError(error));
  }

  revalidatePath("/admin/dispatch");
}

type AdminSupabase = Awaited<ReturnType<typeof requireAdmin>>["supabase"];

/**
 * DB-native dispatch (migration 023 via the 024 admin wrapper) using the
 * admin session — used when the service-role key is missing or invalid,
 * so "Run now" still expires/batches instead of failing on the key.
 * Afterwards the queued push alerts are flushed with this same admin
 * session (migration 025 grants admins outbox + eligible-rider access),
 * so riders still get the alert without a working service key. Only
 * OSRM route optimization still needs the service-role path.
 */
async function runDbNativeDispatch(
  adminSupabase: AdminSupabase,
): Promise<FormState> {
  const { data, error } = await adminSupabase.rpc(
    "run_auto_dispatch_db_for_admin",
  );
  revalidatePath("/admin/dispatch");
  revalidatePath("/rider");
  if (error) {
    return {
      error:
        error.message ??
        "Database dispatch failed. Apply migrations 023-025 and check the server logs.",
      success: null,
    };
  }
  const record =
    data && typeof data === "object" && !Array.isArray(data)
      ? (data as { [key: string]: unknown })
      : {};
  const readCount = (key: string): number =>
    typeof record[key] === "number" && Number.isFinite(record[key])
      ? (record[key] as number)
      : 0;
  const errors = Array.isArray(record.errors)
    ? record.errors.filter(
        (entry): entry is string => typeof entry === "string",
      )
    : [];

  if (record.status === "disabled") {
    return {
      error: "Auto-dispatch is off. Turn it on above, then run again.",
      success: null,
    };
  }
  if (record.status === "skipped") {
    return {
      error: "An auto-dispatch run is already in progress. Try again in a moment.",
      success: null,
    };
  }
  if (record.status !== "completed") {
    return {
      error:
        errors[0] ??
        "Database dispatch failed. Apply migrations 023-025 and check the server logs.",
      success: null,
    };
  }
  // Flush queued push alerts (this run's + any earlier DB-native runs)
  // with the admin session. Best-effort: the drain never throws, and
  // rows with no eligible rider stay queued for the next run.
  const drainCounts = { outboxSent: 0, outboxDiscarded: 0 };
  await drainAutoDispatchOutbox(adminSupabase, drainCounts);

  return {
    error: null,
    success:
      `Run complete (database scheduler): ${readCount("trips_created")} trip(s) created, ` +
      `${readCount("expired_count")} expired, ${readCount("held_count")} held (no eligible rider), ` +
      `${readCount("singles_queued")} single-order alert(s) queued, ` +
      `${drainCounts.outboxSent} push alert(s) sent to riders` +
      (drainCounts.outboxDiscarded > 0
        ? `, ${drainCounts.outboxDiscarded} stale alert(s) dropped`
        : "") +
      ". Fix SUPABASE_SERVICE_ROLE_KEY in Vercel later only to enable OSRM route optimization.",
  };
}

export async function runAutoDispatchNow(
  _prevState: FormState,
  _formData: FormData,
): Promise<FormState> {
  const { supabase: adminSupabase } = await requireAdmin();
  const supabase = getServiceSupabase();
  if (!supabase) {
    return runDbNativeDispatch(adminSupabase);
  }

  const summary = await runAutoDispatch(supabase, "admin");
  revalidatePath("/admin/dispatch");
  revalidatePath("/rider");

  if (summary.status === "disabled") {
    return {
      error: "Auto-dispatch is off. Turn it on above, then run again.",
      success: null,
    };
  }
  if (summary.status === "skipped") {
    return {
      error: "An auto-dispatch run is already in progress. Try again in a moment.",
      success: null,
    };
  }
  if (summary.status === "failed") {
    // A bad service key (or a not-yet-applied migration 036 grant) must
    // not block dispatch: fall back to the same DB engine via the admin
    // wrapper (migration 024), which needs no server key.
    if (
      summary.errors[0]?.includes("Invalid API key") ||
      summary.errors[0]?.includes("migration 036")
    ) {
      return runDbNativeDispatch(adminSupabase);
    }
    return {
      error:
        summary.errors[0] ??
        "Auto-dispatch failed. Apply migrations 019-025 and check the server logs.",
      success: null,
    };
  }

  return {
    error: null,
    success:
      `Run complete: ${summary.tripsCreated} trip(s) created, ` +
      `${summary.expired} expired, ${summary.held} held (no eligible rider), ` +
      `${summary.outboxSent} push alert(s) sent to riders` +
      (summary.optimized > 0
        ? `, ${summary.optimized} trip(s) route-optimized`
        : "") +
      ".",
  };
}

export async function cancelTrip(formData: FormData): Promise<void> {
  const { supabase } = await requireAdmin();
  const tripId = readString(formData, "trip_id");

  if (!isUuid(tripId)) {
    return;
  }

  const { error } = await supabase.rpc("cancel_delivery_trip", {
    p_trip_id: tripId,
  });

  if (error) {
    throw new Error(tripErrorMessage(error.message));
  }

  revalidatePath("/admin/dispatch");
  revalidatePath("/admin/orders");
  revalidatePath("/rider");
}

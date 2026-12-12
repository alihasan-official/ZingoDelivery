import type { Metadata } from "next";

import { cancelTrip } from "@/app/admin/dispatch/actions";
import PageHeader from "@/components/admin/PageHeader";
import AutoDispatchControls from "@/components/admin/dispatch/AutoDispatchControls";
import CreateTripForm from "@/components/admin/dispatch/CreateTripForm";
import { requireAdmin } from "@/lib/auth/require-admin";
import { isUuid } from "@/lib/forms/parse";
import { adminButtonDanger, adminCard } from "@/lib/ui/admin";
import { formatBdt, formatNumber } from "@/lib/utils/format";
import type {
  AdminTripBoard,
  AutomationRunRow,
  AutomationSettingsRow,
  Json,
  RiderOpenTrip,
} from "@/types/database";

export const metadata: Metadata = { title: "Trip dispatch · Zingo Admin" };

function isObject(
  value: Json | undefined,
): value is { [key: string]: Json | undefined } {
  return (
    typeof value === "object" && value !== null && !Array.isArray(value)
  );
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

function parseTripOrder(value: Json): RiderOpenTrip["orders"][number] | null {
  if (!isObject(value)) {
    return null;
  }
  const id = asString(value.id);
  const orderNumber = asString(value.order_number);
  if (!isUuid(id) || !orderNumber) {
    return null;
  }
  return {
    id,
    order_number: orderNumber,
    status: asString(value.status) as RiderOpenTrip["orders"][number]["status"],
    created_at: asString(value.created_at),
    total_payable: asNumber(value.total_payable),
    distance_km: asNumber(value.distance_km),
    customer_name: asString(value.customer_name),
    delivery_address: asString(value.delivery_address),
    delivery_lat: asNullableNumber(value.delivery_lat),
    delivery_lng: asNullableNumber(value.delivery_lng),
    item_count: asNumber(value.item_count),
    pickup_stop_count: asNumber(value.pickup_stop_count),
  };
}

function parseTrip(
  value: Json,
  withRider: boolean,
): AdminTripBoard["active_trips"][number] | RiderOpenTrip | null {
  if (!isObject(value)) {
    return null;
  }
  const id = asString(value.id);
  if (!isUuid(id)) {
    return null;
  }
  const orders: RiderOpenTrip["orders"] = [];
  if (Array.isArray(value.orders)) {
    for (const entry of value.orders) {
      const parsed = parseTripOrder(entry);
      if (parsed) {
        orders.push(parsed);
      }
    }
  }
  const base: RiderOpenTrip = {
    id,
    status: asString(value.status),
    rider_id: asNullableString(value.rider_id),
    zone_name: asString(value.zone_name) || "Zone",
    created_at: asString(value.created_at),
    claimed_at: asNullableString(value.claimed_at),
    estimated_distance_km: asNumber(value.estimated_distance_km),
    estimated_duration_min: asNullableNumber(value.estimated_duration_min),
    order_count: asNumber(value.order_count),
    stop_count: asNumber(value.stop_count),
    pending_stop_count: asNumber(value.pending_stop_count),
    total_cod: asNumber(value.total_cod),
    total_payout: asNumber(value.total_payout),
    orders,
  };
  return withRider
    ? {
        ...base,
        rider_name: asNullableString(value.rider_name),
        rider_phone: asNullableString(value.rider_phone),
      }
    : base;
}

function parseBoard(value: Json | null | undefined): AdminTripBoard | null {
  if (value === null || value === undefined || !isObject(value)) {
    return null;
  }

  const readyOrders: AdminTripBoard["ready_orders"] = [];
  if (Array.isArray(value.ready_orders)) {
    for (const entry of value.ready_orders) {
      if (!isObject(entry)) {
        continue;
      }
      const id = asString(entry.id);
      const orderNumber = asString(entry.order_number);
      if (!isUuid(id) || !orderNumber) {
        continue;
      }
      readyOrders.push({
        id,
        order_number: orderNumber,
        status: asString(entry.status) as AdminTripBoard["ready_orders"][number]["status"],
        created_at: asString(entry.created_at),
        total_payable: asNumber(entry.total_payable),
        distance_km: asNumber(entry.distance_km),
        customer_name: asString(entry.customer_name),
        delivery_address: asString(entry.delivery_address),
        zone_id: asNullableString(entry.zone_id),
        zone_name: asString(entry.zone_name) || "Zone",
        item_count: asNumber(entry.item_count),
        pickup_stop_count: asNumber(entry.pickup_stop_count),
      });
    }
  }

  const openTrips: RiderOpenTrip[] = [];
  if (Array.isArray(value.open_trips)) {
    for (const entry of value.open_trips) {
      const parsed = parseTrip(entry, false);
      if (parsed && !("rider_name" in parsed)) {
        openTrips.push(parsed);
      }
    }
  }

  const activeTrips: AdminTripBoard["active_trips"] = [];
  if (Array.isArray(value.active_trips)) {
    for (const entry of value.active_trips) {
      const parsed = parseTrip(entry, true);
      if (parsed && "rider_name" in parsed) {
        activeTrips.push(parsed);
      }
    }
  }

  return { ready_orders: readyOrders, open_trips: openTrips, active_trips: activeTrips };
}

function TripSummaryCard({
  title,
  trip,
  riderLabel,
}: {
  title: string;
  trip: RiderOpenTrip;
  riderLabel: string | null;
}) {
  return (
    <article className={`${adminCard} p-4`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-black text-content">
            {title} · {trip.orders.map((order) => order.order_number).join(" + ")}
          </p>
          <p className="mt-1 text-xs text-muted">
            {trip.zone_name} · {formatNumber(trip.order_count)} order(s) ·{" "}
            {formatNumber(trip.stop_count)} stops (
            {formatNumber(trip.pending_stop_count)} pending) ·{" "}
            {formatNumber(trip.estimated_distance_km)} km
            {trip.estimated_duration_min !== null &&
              ` · ~${formatNumber(trip.estimated_duration_min)} min`}
          </p>
          {riderLabel && (
            <p className="mt-1 text-xs font-semibold text-brand-700">{riderLabel}</p>
          )}
          <ul className="mt-2 space-y-1 text-xs text-muted">
            {trip.orders.map((order) => (
              <li key={order.id} className="truncate">
                <span className="font-bold text-content">{order.order_number}</span>{" "}
                · {order.status} · {order.customer_name} — {order.delivery_address}
              </li>
            ))}
          </ul>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
            Payout
          </p>
          <p className="text-base font-black text-emerald-700">
            {formatBdt(trip.total_payout)}
          </p>
          <p className="text-[11px] text-muted">
            COD remaining {formatBdt(trip.total_cod)}
          </p>
        </div>
      </div>
      <form action={cancelTrip} className="mt-3">
        <input type="hidden" name="trip_id" value={trip.id} />
        <button
          type="submit"
          className={`${adminButtonDanger} min-h-10 px-3.5 py-2 text-xs`}
        >
          Cancel trip &amp; release orders
        </button>
      </form>
    </article>
  );
}

export default async function AdminDispatchPage() {
  const { supabase } = await requireAdmin();
  const [boardResult, settingsResult, runsResult, waitingResult] =
    await Promise.all([
      supabase.rpc("get_admin_trip_board"),
      supabase
        .from("automation_settings")
        .select("*")
        .eq("id", 1)
        .maybeSingle(),
      supabase
        .from("automation_runs")
        .select("*")
        .order("started_at", { ascending: false })
        .limit(5),
      supabase
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("status", "ready_for_pickup")
        .is("rider_id", null)
        .is("trip_id", null),
    ]);
  const board = boardResult.error ? null : parseBoard(boardResult.data);
  const automationSettings: AutomationSettingsRow | null = settingsResult.error
    ? null
    : settingsResult.data;
  const automationRuns: AutomationRunRow[] = runsResult.error
    ? []
    : (runsResult.data ?? []);
  const waitingSingles = waitingResult.error ? 0 : (waitingResult.count ?? 0);
  const serviceConfigured = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);

  return (
    <div>
      <PageHeader
        eyebrow="Dispatch"
        title="Delivery trips"
        description="Group ready orders into one rider trip with a sequenced stop list — shared hub and supplier pickups become one stop, then one delivery stop per customer."
      />

      {!board ? (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          The trip board is not available yet. Apply migrations{" "}
          <strong>016–020</strong> in the Supabase SQL editor, then refresh.
        </p>
      ) : (
        <div className="space-y-6">
          <section className={`${adminCard} p-4`}>
            <AutoDispatchControls
              settings={automationSettings}
              runs={automationRuns}
              serviceConfigured={serviceConfigured}
              waitingSingles={waitingSingles}
            />
          </section>

          <section className={`${adminCard} p-4`}>
            <h2 className="text-sm font-black uppercase tracking-wide text-muted">
              Ready orders · tick 1–3 in one zone (manual override)
            </h2>
            {board.ready_orders.length === 0 ? (
              <p className="mt-3 text-sm text-muted">
                No unassigned confirmed, preparing, or ready orders right now.
              </p>
            ) : (
              <div className="mt-3">
                <CreateTripForm orders={board.ready_orders} />
              </div>
            )}
          </section>

          <section>
            <h2 className="text-sm font-black uppercase tracking-wide text-muted">
              Open trips in rider pool ({board.open_trips.length})
            </h2>
            <div className="mt-3 space-y-3">
              {board.open_trips.length === 0 ? (
                <p className="text-sm text-muted">No open trips waiting for a rider.</p>
              ) : (
                board.open_trips.map((trip) => (
                  <TripSummaryCard
                    key={trip.id}
                    title="Open trip"
                    trip={trip}
                    riderLabel={null}
                  />
                ))
              )}
            </div>
          </section>

          <section>
            <h2 className="text-sm font-black uppercase tracking-wide text-muted">
              Active trips ({board.active_trips.length})
            </h2>
            <div className="mt-3 space-y-3">
              {board.active_trips.length === 0 ? (
                <p className="text-sm text-muted">No rider is on a trip right now.</p>
              ) : (
                board.active_trips.map((trip) => (
                  <TripSummaryCard
                    key={trip.id}
                    title="Active trip"
                    trip={trip}
                    riderLabel={
                      trip.rider_name
                        ? `Rider: ${trip.rider_name}${trip.rider_phone ? ` · ${trip.rider_phone}` : ""}`
                        : null
                    }
                  />
                ))
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

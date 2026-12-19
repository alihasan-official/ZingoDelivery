"use server";

import { revalidatePath } from "next/cache";

import { requireRider } from "@/lib/auth/require-rider";
import {
  isUuid,
  readDecimal,
  readOptionalString,
  readString,
} from "@/lib/forms/parse";
import type { FormState } from "@/lib/forms/types";
import type {
  Json,
  RiderEarningsSummary,
  RiderIssueCategory,
  RiderMyOrdersPayload,
  RiderOpenTrip,
  RiderPoolOrder,
  RiderTrip,
} from "@/types/database";

function readStatus(result: Json): string | null {
  if (typeof result !== "object" || result === null || Array.isArray(result)) {
    return null;
  }

  const value = result.status;
  return typeof value === "string" ? value : null;
}

function pickupErrorMessage(message: string | undefined): string {
  if (!message) {
    return "The pickup could not be confirmed. Please try again.";
  }

  if (/not assigned/i.test(message)) {
    return "This delivery is no longer assigned to you. Refresh the list.";
  }

  if (/not ready for pickup/i.test(message)) {
    return "This order is not ready for pickup yet.";
  }

  if (/active rider profile/i.test(message)) {
    return "Your rider account is suspended. Contact the admin team.";
  }

  if (/authentication required/i.test(message)) {
    return "Your session expired. Log in again.";
  }

  return message.length <= 180
    ? message
    : "The pickup could not be confirmed. Please try again.";
}

function deliveryErrorMessage(message: string | undefined): string {
  if (!message) {
    return "The delivery could not be confirmed. Please try again.";
  }

  if (/not assigned/i.test(message)) {
    return "This delivery is no longer assigned to you. Refresh the list.";
  }

  if (/not out for delivery/i.test(message)) {
    return "Confirm pickup before marking this order delivered.";
  }

  if (/must equal the total payable/i.test(message)) {
    return message;
  }

  if (/active rider profile/i.test(message)) {
    return "Your rider account is suspended. Contact the admin team.";
  }

  if (/authentication required/i.test(message)) {
    return "Your session expired. Log in again.";
  }

  return message.length <= 180
    ? message
    : "The delivery could not be confirmed. Please try again.";
}

function claimErrorMessage(message: string | undefined): string {
  if (!message) {
    return "Could not claim this order. Please try again.";
  }

  if (/already claimed/i.test(message)) {
    return "Another rider claimed this order first. Refreshing the pool.";
  }
  if (/part of a delivery trip/i.test(message)) {
    return "This order is part of a delivery trip. Claim the trip above instead of the single order.";
  }
  if (/finish your active trip/i.test(message)) {
    return "Finish your active trip before claiming a single order.";
  }
  if (/off duty/i.test(message)) {
    return "You are off duty. Turn on availability to claim new deliveries.";
  }

  if (/2 active orders/i.test(message)) {
    return "You already have 2 active orders. Complete one before claiming another.";
  }

  if (/cash limit reached|exceed the .*cash limit/i.test(message)) {
    return "Cash limit reached (৳5,000). Deposit cash with admin before claiming more orders.";
  }

  if (/no longer available/i.test(message)) {
    return "This order is no longer available. Refresh the pool.";
  }

  if (/active rider profile/i.test(message)) {
    return "Your rider account is suspended. Contact the admin team.";
  }

  if (/authentication required/i.test(message)) {
    return "Your session expired. Log in again.";
  }

  return message.length <= 180 ? message : "Could not claim this order. Please try again.";
}

type RiderSupabase = Awaited<
  ReturnType<typeof requireRider>
>["supabase"];

/**
 * Trip membership for an order visible to this rider. Returns true when
 * the order belongs to a trip (legacy single-order pickup/delivery/claim
 * actions must not bypass the sequenced trip stop list), false when it
 * is a plain single order. Throws if the lookup itself failed.
 */
async function orderBelongsToTrip(
  supabase: RiderSupabase,
  orderId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("orders")
    .select("trip_id")
    .eq("id", orderId)
    .maybeSingle();
  if (error) {
    throw new Error(`Could not verify trip membership: ${error.message}`);
  }
  if (!data) {
    throw new Error("Order not found");
  }
  return data.trip_id !== null;
}

const TRIP_ORDER_ACTION_ERROR =
  "This order is part of a delivery trip. Use the trip stop list on the rider home page instead.";

function revalidateOrder(orderId: string) {
  revalidatePath("/rider");
  revalidatePath(`/rider/orders/${orderId}`);
  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath("/admin/cod");
  revalidatePath("/admin");
}

function isObject(value: Json): value is { [key: string]: Json | undefined } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNumber(value: Json | undefined): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function asNullableNumber(value: Json | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asString(value: Json | undefined): string {
  return typeof value === "string" ? value : "";
}

function asNullableString(value: Json | undefined): string | null {
  return typeof value === "string" ? value : null;
}

function parsePickupItems(value: Json | undefined): { name: string; quantity: number }[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const items: { name: string; quantity: number }[] = [];

  for (const entry of value) {
    if (!isObject(entry)) {
      continue;
    }

    items.push({
      name: asString(entry.name),
      quantity: asNumber(entry.quantity),
    });
  }

  return items;
}

function parseStops(
  value: Json | undefined,
): RiderPoolOrder["pickup_stops"] {
  if (!Array.isArray(value)) {
    return [];
  }

  const stops: RiderPoolOrder["pickup_stops"] = [];

  for (const entry of value) {
    if (!isObject(entry)) {
      continue;
    }

    const kind = "supplier" as const;
    const completedAt = asNullableString(entry.completed_at);
    stops.push({
      kind,
      label: asString(entry.label),
      area: asNullableString(entry.area),
      phone: asNullableString(entry.phone),
      lat: asNullableNumber(entry.lat),
      lng: asNullableNumber(entry.lng),
      items: parsePickupItems(entry.items),
      stop_key: asNullableString(entry.stop_key),
      completed_at: completedAt,
      completed: entry.completed === true || completedAt !== null,
    });
  }

  return stops;
}

function parsePoolOrder(value: Json): RiderPoolOrder | null {
  if (!isObject(value)) {
    return null;
  }

  const id = asString(value.id);
  const orderNumber = asString(value.order_number);

  if (!isUuid(id) || !orderNumber) {
    return null;
  }

  const status = asString(value.status);

  if (
    status !== "confirmed" &&
    status !== "preparing" &&
    status !== "ready_for_pickup"
  ) {
    return null;
  }

  return {
    id,
    order_number: orderNumber,
    status,
    created_at: asString(value.created_at),
    total_payable: asNumber(value.total_payable),
    // Placeholder; the authoritative payout is overlaid from
    // get_rider_payouts in loadRiderDispatch.
    rider_cost: asNumber(value.rider_cost),
    distance_km: asNumber(value.distance_km),
    delivery_address: asString(value.delivery_address),
    customer_name: asString(value.customer_name),
    customer_phone: asString(value.customer_phone),
    delivery_lat: asNullableNumber(value.delivery_lat),
    delivery_lng: asNullableNumber(value.delivery_lng),
    zone_name: asString(value.zone_name) || "Zone",
    item_count: asNumber(value.item_count),
    pickup_stops: parseStops(value.pickup_stops),
    items: parsePickupItems(value.items),
  };
}

function parsePoolOrders(value: Json): RiderPoolOrder[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const orders: RiderPoolOrder[] = [];

  for (const entry of value) {
    const parsed = parsePoolOrder(entry);
    if (parsed) {
      orders.push(parsed);
    }
  }

  return orders;
}

function parseActiveOrder(value: Json): RiderMyOrdersPayload["active"][number] | null {
  if (!isObject(value)) {
    return null;
  }

  const id = asString(value.id);
  const orderNumber = asString(value.order_number);
  const status = asString(value.status);

  if (!isUuid(id) || !orderNumber) {
    return null;
  }

  if (
    status !== "confirmed" &&
    status !== "preparing" &&
    status !== "ready_for_pickup" &&
    status !== "out_for_delivery"
  ) {
    return null;
  }

  return {
    id,
    order_number: orderNumber,
    status,
    created_at: asString(value.created_at),
    total_payable: asNumber(value.total_payable),
    rider_cost: asNumber(value.rider_cost),
    distance_km: asNumber(value.distance_km),
    delivery_address: asString(value.delivery_address),
    delivery_note: asNullableString(value.delivery_note),
    customer_name: asString(value.customer_name),
    customer_phone: asString(value.customer_phone),
    delivery_lat: asNullableNumber(value.delivery_lat),
    delivery_lng: asNullableNumber(value.delivery_lng),
    zone_name: asString(value.zone_name) || "Zone",
    pickup_stops: parseStops(value.pickup_stops),
    items: parsePickupItems(value.items),
  };
}

function parseDeliveredOrder(
  value: Json,
): RiderMyOrdersPayload["delivered_today"][number] | null {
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
    status: "delivered",
    created_at: asString(value.created_at),
    delivered_at: asNullableString(value.delivered_at),
    total_payable: asNumber(value.total_payable),
    rider_cost: asNumber(value.rider_cost),
    customer_name: asString(value.customer_name),
    zone_name: asString(value.zone_name) || "Zone",
  };
}

type RiderPayoutMaps = {
  pool: Map<string, number>;
  active: Map<string, number>;
};

function parsePayoutMap(value: Json | null | undefined): Map<string, number> {
  const payouts = new Map<string, number>();

  if (value === null || value === undefined || !isObject(value)) {
    return payouts;
  }

  for (const [orderId, amount] of Object.entries(value)) {
    if (isUuid(orderId) && typeof amount === "number" && Number.isFinite(amount)) {
      payouts.set(orderId, amount);
    }
  }

  return payouts;
}

function parseRiderPayouts(value: Json | null | undefined): RiderPayoutMaps {
  if (value === null || value === undefined || !isObject(value)) {
    return { pool: new Map(), active: new Map() };
  }

  return {
    pool: parsePayoutMap(value.pool),
    active: parsePayoutMap(value.active),
  };
}

function emptyEarnings(): RiderEarningsSummary {
  return {
    today: 0,
    yesterday: 0,
    week: 0,
    month: 0,
    deliveries_today: 0,
    deliveries_yesterday: 0,
    deliveries_week: 0,
    deliveries_month: 0,
  };
}

function emptyMyOrders(): RiderMyOrdersPayload {
  return {
    active: [],
    delivered_today: [],
    earnings: emptyEarnings(),
    cash: { pending_total: 0, pending_count: 0, limit: 5000 },
  };
}

function parseMyOrders(value: Json): RiderMyOrdersPayload {
  if (!isObject(value)) {
    return emptyMyOrders();
  }

  const activeRaw = Array.isArray(value.active) ? value.active : [];
  const deliveredRaw = Array.isArray(value.delivered_today)
    ? value.delivered_today
    : [];
  const cashRaw = isObject(value.cash as Json) ? (value.cash as { [key: string]: Json | undefined }) : {};
  const earningsRaw = isObject(value.earnings as Json)
    ? (value.earnings as { [key: string]: Json | undefined })
    : {};

  const active: RiderMyOrdersPayload["active"] = [];
  for (const entry of activeRaw) {
    const parsed = parseActiveOrder(entry);
    if (parsed) {
      active.push(parsed);
    }
  }

  const delivered: RiderMyOrdersPayload["delivered_today"] = [];
  for (const entry of deliveredRaw) {
    const parsed = parseDeliveredOrder(entry);
    if (parsed) {
      delivered.push(parsed);
    }
  }

  return {
    active,
    delivered_today: delivered,
    earnings: {
      today: asNumber(earningsRaw.today),
      yesterday: asNumber(earningsRaw.yesterday),
      week: asNumber(earningsRaw.week),
      month: asNumber(earningsRaw.month),
      deliveries_today: asNumber(earningsRaw.deliveries_today),
      deliveries_yesterday: asNumber(earningsRaw.deliveries_yesterday),
      deliveries_week: asNumber(earningsRaw.deliveries_week),
      deliveries_month: asNumber(earningsRaw.deliveries_month),
    },
    cash: {
      pending_total: asNumber(cashRaw.pending_total),
      pending_count: asNumber(cashRaw.pending_count),
      limit: asNumber(cashRaw.limit) || 5000,
    },
  };
}

function asTripStatus(value: Json | undefined): RiderTrip["stops"][number]["status"] | null {
  switch (value) {
    case "pending":
    case "arrived":
    case "completed":
    case "failed":
    case "skipped":
      return value;
    default:
      return null;
  }
}

function parseTripStopOrders(
  value: Json | undefined,
): RiderTrip["stops"][number]["orders"] {
  if (!Array.isArray(value)) {
    return [];
  }
  const orders: RiderTrip["stops"][number]["orders"] = [];
  for (const entry of value) {
    if (!isObject(entry)) {
      continue;
    }
    const orderId = asString(entry.order_id);
    const orderNumber = asString(entry.order_number);
    if (!isUuid(orderId) || !orderNumber) {
      continue;
    }
    orders.push({
      order_id: orderId,
      order_number: orderNumber,
      items: parsePickupItems(entry.items),
    });
  }
  return orders;
}

function parseTripStop(value: Json): RiderTrip["stops"][number] | null {
  if (!isObject(value)) {
    return null;
  }
  const id = asString(value.id);
  const kind = value.kind === "pickup" || value.kind === "delivery" ? value.kind : null;
  const status = asTripStatus(value.status);
  if (!isUuid(id) || !kind || !status) {
    return null;
  }
  return {
    id,
    kind,
    stop_key: asString(value.stop_key),
    label: asString(value.label),
    address: asNullableString(value.address),
    area: asNullableString(value.area),
    phone: asNullableString(value.phone),
    lat: asNullableNumber(value.lat),
    lng: asNullableNumber(value.lng),
    sequence: asNumber(value.sequence),
    status,
    eta_minutes: asNullableNumber(value.eta_minutes),
    distance_from_prev_km: asNumber(value.distance_from_prev_km),
    cod_amount: asNullableNumber(value.cod_amount),
    completed_at: asNullableString(value.completed_at),
    is_next: value.is_next === true,
    locked_reason: asNullableString(value.locked_reason),
    orders: parseTripStopOrders(value.orders),
  };
}

function parseRiderTrip(value: Json | null | undefined): RiderTrip | null {
  if (value === null || value === undefined || !isObject(value)) {
    return null;
  }
  const id = asString(value.id);
  if (!isUuid(id)) {
    return null;
  }
  const stops: RiderTrip["stops"] = [];
  if (Array.isArray(value.stops)) {
    for (const entry of value.stops) {
      const parsed = parseTripStop(entry);
      if (parsed) {
        stops.push(parsed);
      }
    }
  }
  const orders: RiderTrip["orders"] = [];
  if (Array.isArray(value.orders)) {
    for (const entry of value.orders) {
      if (!isObject(entry)) {
        continue;
      }
      const orderId = asString(entry.id);
      const orderNumber = asString(entry.order_number);
      if (!isUuid(orderId) || !orderNumber) {
        continue;
      }
      orders.push({
        id: orderId,
        order_number: orderNumber,
        status: asString(entry.status) as RiderTrip["orders"][number]["status"],
        created_at: asString(entry.created_at),
        total_payable: asNumber(entry.total_payable),
        rider_cost: asNumber(entry.rider_cost),
        distance_km: asNumber(entry.distance_km),
        customer_name: asString(entry.customer_name),
        customer_phone: asString(entry.customer_phone),
        delivery_address: asString(entry.delivery_address),
        delivery_lat: asNullableNumber(entry.delivery_lat),
        delivery_lng: asNullableNumber(entry.delivery_lng),
      });
    }
  }
  return {
    id,
    status: asString(value.status) || "claimed",
    zone_name: asString(value.zone_name) || "Zone",
    created_at: asString(value.created_at),
    claimed_at: asNullableString(value.claimed_at),
    estimated_distance_km: asNumber(value.estimated_distance_km),
    estimated_duration_min: asNullableNumber(value.estimated_duration_min),
    total_cod_remaining: asNumber(value.total_cod_remaining),
    total_payout: asNumber(value.total_payout),
    orders,
    stops,
  };
}

function parseOpenTripOrder(value: Json): RiderOpenTrip["orders"][number] | null {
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

function parseOpenTrip(value: Json): RiderOpenTrip | null {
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
      const parsed = parseOpenTripOrder(entry);
      if (parsed) {
        orders.push(parsed);
      }
    }
  }
  return {
    id,
    status: asString(value.status) || "open",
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
}

function parseOpenTrips(value: Json | null | undefined): RiderOpenTrip[] {
  if (value === null || value === undefined || !Array.isArray(value)) {
    return [];
  }
  const trips: RiderOpenTrip[] = [];
  for (const entry of value) {
    const parsed = parseOpenTrip(entry);
    if (parsed) {
      trips.push(parsed);
    }
  }
  return trips;
}

export async function loadRiderDispatch(): Promise<{
  pool: RiderPoolOrder[];
  mine: RiderMyOrdersPayload;
  openTrips: RiderOpenTrip[];
  activeTrip: RiderTrip | null;
  error: string | null;
}> {
  const { supabase } = await requireRider();

  const [poolResult, mineResult, payoutResult, openTripsResult, activeTripResult] =
    await Promise.all([
      supabase.rpc("get_available_rider_orders"),
      supabase.rpc("get_rider_my_orders"),
      supabase.rpc("get_rider_payouts"),
      supabase.rpc("get_open_trips"),
      supabase.rpc("get_rider_active_trip"),
    ]);

  const error =
    poolResult.error?.message ?? mineResult.error?.message ?? null;

  // Payouts are additive. If migration 010 has not been applied yet, keep the
  // dispatch console usable and show "payout pending" instead of failing.
  const payouts = payoutResult.error
    ? { pool: new Map<string, number>(), active: new Map<string, number>() }
    : parseRiderPayouts(payoutResult.data);

  const mine = mineResult.data ? parseMyOrders(mineResult.data) : emptyMyOrders();

  // Trips are additive (migrations 016+). Before they are applied the RPCs
  // error; keep the legacy dispatch console fully usable.
  const openTrips = openTripsResult.error
    ? []
    : parseOpenTrips(openTripsResult.data);

  // Defensive: orders bundled into an open trip must never also appear as
  // claimable singles. Migration 025 filters them in SQL; this keeps the
  // panel correct even before that migration is applied.
  const tripOrderIds = new Set(
    openTrips.flatMap((trip) => trip.orders.map((order) => order.id)),
  );
  const pool = (poolResult.data ? parsePoolOrders(poolResult.data) : [])
    .filter((order) => !tripOrderIds.has(order.id))
    .map((order) => ({
      ...order,
      rider_cost: payouts.pool.get(order.id) ?? 0,
    }));
  const activeTrip = activeTripResult.error
    ? null
    : parseRiderTrip(activeTripResult.data);

  return {
    pool,
    mine: {
      ...mine,
      active: mine.active.map((order) => ({
        ...order,
        rider_cost: payouts.active.get(order.id) ?? 0,
      })),
    },
    openTrips,
    activeTrip,
    error: error
      ? "Some rider data could not be loaded. Pull to refresh."
      : null,
  };
}

export async function markPickedUp(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireRider();
  const orderId = readString(formData, "order_id");

  if (!isUuid(orderId)) {
    return { error: "Invalid delivery.", success: null };
  }

  // Trip orders move only through the sequenced trip stop list.
  if ((await orderBelongsToTrip(supabase, orderId)) === true) {
    return { error: TRIP_ORDER_ACTION_ERROR, success: null };
  }

  // Per-stop tracking (migration 014): when stop keys are present, every
  // pickup stop must be ticked as collected before the trip can start.
  // Before the migration the stops carry no stop_key and this is skipped.
  const { data: mineData, error: mineError } = await supabase.rpc(
    "get_rider_my_orders",
  );
  if (!mineError && mineData) {
    const mineOrder = parseMyOrders(mineData).active.find(
      (order) => order.id === orderId,
    );
    const stops = mineOrder?.pickup_stops ?? [];
    if (
      stops.length > 0 &&
      stops.some((stop) => stop.stop_key) &&
      stops.some((stop) => !stop.completed)
    ) {
      return {
        error: "Tick every pickup stop as collected first, then confirm pickup.",
        success: null,
      };
    }
  }

  const { data, error } = await supabase.rpc("mark_order_picked_up", {
    p_order_id: orderId,
  });

  if (error) {
    return { error: pickupErrorMessage(error.message), success: null };
  }

  if (readStatus(data) !== "out_for_delivery") {
    return {
      error: "The pickup did not complete. Refresh and try again.",
      success: null,
    };
  }

  revalidateOrder(orderId);
  return {
    error: null,
    success: "Pickup confirmed. Head to the customer with the order.",
  };
}

export async function claimOrder(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, profile } = await requireRider();
  const orderId = readString(formData, "order_id");

  // Off-duty riders cannot claim new pool orders (migration 012). Tolerate a
  // missing column before the migration runs (value reads as undefined).
  if (profile.is_available === false) {
    return {
      error: "You are off duty. Turn on availability to claim new deliveries.",
      success: null,
    };
  }

  if (!isUuid(orderId)) {
    return { error: "Invalid order.", success: null };
  }

  // Trips and legacy single-order claims never mix (migrations 016+).
  // Tolerate the RPC being unavailable before the migration is applied.
  const { data: activeTripData, error: activeTripError } = await supabase.rpc(
    "get_rider_active_trip",
  );
  if (
    !activeTripError &&
    activeTripData &&
    isObject(activeTripData) &&
    typeof activeTripData.id === "string"
  ) {
    return {
      error: "Finish your active trip before claiming another order.",
      success: null,
    };
  }

  // An order bundled into an open trip can only be claimed as that trip.
  if ((await orderBelongsToTrip(supabase, orderId)) === true) {
    return {
      error:
        "This order is part of a delivery trip. Claim the trip above instead of the single order.",
      success: null,
    };
  }

  const { data, error } = await supabase.rpc("claim_order_by_rider", {
    p_order_id: orderId,
  });

  if (error) {
    return { error: claimErrorMessage(error.message), success: null };
  }

  const status = readStatus(data);
  if (!status) {
    return {
      error: "The claim did not complete. Refresh and try again.",
      success: null,
    };
  }

  revalidateOrder(orderId);
  return {
    error: null,
    success: "Order claimed. Check pickup stops and start the delivery.",
  };
}

export async function confirmDelivery(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireRider();
  const orderId = readString(formData, "order_id");
  const collected = readDecimal(formData, "collected_amount");

  if (!isUuid(orderId)) {
    return { error: "Invalid delivery.", success: null };
  }

  if (collected === null || collected < 0 || collected > 10_000_000) {
    return {
      error: "Enter the cash amount you collected from the customer.",
      success: null,
    };
  }

  // Trip orders are delivered from the trip stop list (server-side COD),
  // never through this legacy per-order form.
  if ((await orderBelongsToTrip(supabase, orderId)) === true) {
    return { error: TRIP_ORDER_ACTION_ERROR, success: null };
  }

  const { data, error } = await supabase.rpc("complete_rider_delivery", {
    p_order_id: orderId,
    p_collected_amount: collected,
  });

  if (error) {
    return { error: deliveryErrorMessage(error.message), success: null };
  }

  if (readStatus(data) !== "delivered") {
    return {
      error: "The delivery did not complete. Refresh and try again.",
      success: null,
    };
  }

  revalidateOrder(orderId);
  return {
    error: null,
    success: "Delivery confirmed. The cash is now in your COD ledger.",
  };
}

export async function setAvailability(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, user } = await requireRider();
  const available = readString(formData, "available") === "true";

  const { data, error } = await supabase
    .from("profiles")
    .update({ is_available: available })
    .eq("id", user.id)
    .select("id");

  if (error || !data || data.length === 0) {
    return {
      error: "Could not update your duty status. Try again.",
      success: null,
    };
  }

  revalidatePath("/rider");
  return {
    error: null,
    success: available ? "You are on duty." : "You are off duty.",
  };
}

async function notifyAdmins(
  supabase: Awaited<ReturnType<typeof requireRider>>["supabase"],
  title: string,
  body: string,
): Promise<boolean> {
  const { data: admins, error: adminError } = await supabase
    .from("profiles")
    .select("id")
    .eq("role", "admin")
    .eq("is_active", true);

  if (adminError || !admins || admins.length === 0) {
    return false;
  }

  const { error } = await supabase.from("notifications").insert(
    admins.map((admin) => ({
      user_id: admin.id,
      type: "system" as const,
      title,
      body,
    })),
  );

  return !error;
}

export async function requestCodDeposit(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, user } = await requireRider();
  const amount = readDecimal(formData, "amount");
  const note = readOptionalString(formData, "note");

  if (amount === null || amount <= 0 || amount > 10_000_000) {
    return { error: "Enter the amount you deposited (more than ৳0).", success: null };
  }

  if (note && note.length > 300) {
    return { error: "Note is too long.", success: null };
  }

  const { error } = await supabase.from("cod_deposit_requests").insert({
    rider_id: user.id,
    amount,
    note,
    status: "pending",
  });

  if (error) {
    return {
      error: "Deposit request could not be sent yet. Please try again shortly.",
      success: null,
    };
  }

  const notified = await notifyAdmins(
    supabase,
    "COD deposit request",
    `A rider deposited ${amount} BDT and is waiting for verification.`,
  );

  revalidatePath("/rider/earnings");
  revalidatePath("/admin/cod");

  return {
    error: null,
    success: notified
      ? "Sent. Admin will verify and reconcile your COD desk entry."
      : "Sent, but the admin alert may be delayed. Your request is saved.",
  };
}

const ISSUE_CATEGORIES: RiderIssueCategory[] = [
  "customer_unavailable",
  "wrong_address",
  "item_issue",
  "payment_issue",
  "accident",
  "other",
];

export async function reportDeliveryIssue(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, user } = await requireRider();
  const orderId = readString(formData, "order_id");
  const categoryRaw = readString(formData, "category");
  const note = readOptionalString(formData, "note");

  if (!isUuid(orderId)) {
    return { error: "Invalid order.", success: null };
  }

  if (!(ISSUE_CATEGORIES as string[]).includes(categoryRaw)) {
    return { error: "Choose what happened.", success: null };
  }

  if (note && note.length > 500) {
    return { error: "Note is too long (500 characters max).", success: null };
  }

  const { data: order } = await supabase
    .from("orders")
    .select("id, order_number")
    .eq("id", orderId)
    .eq("rider_id", user.id)
    .maybeSingle();

  if (!order) {
    return { error: "This order is not assigned to you.", success: null };
  }

  const { error } = await supabase.from("rider_issue_reports").insert({
    rider_id: user.id,
    order_id: orderId,
    category: categoryRaw as RiderIssueCategory,
    note,
    status: "open",
  });

  if (error) {
    return {
      error: "Report could not be sent yet. Please try again shortly.",
      success: null,
    };
  }

  const notified = await notifyAdmins(
    supabase,
    "Delivery issue reported",
    `Order ${order.order_number}: ${categoryRaw.replace(/_/g, " ")}.`,
  );

  revalidatePath(`/rider/orders/${orderId}`);
  revalidatePath("/admin/riders");
  revalidatePath(`/admin/orders/${orderId}`);

  return {
    error: null,
    success: notified
      ? "Report sent to the admin team. Keep the customer updated by phone."
      : "Report saved, but the admin alert may be delayed.",
  };
}

export async function setOrderItemPickedUp(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireRider();
  const orderId = readString(formData, "order_id");
  const itemId = readString(formData, "item_id");

  if (!isUuid(orderId) || !isUuid(itemId)) {
    return { error: "Invalid order or item.", success: null };
  }

  // Trip pickup items are collected from the trip stop list, in sequence.
  if ((await orderBelongsToTrip(supabase, orderId)) === true) {
    return { error: TRIP_ORDER_ACTION_ERROR, success: null };
  }

  const { error } = await supabase.rpc("set_order_item_picked_up", {
    p_order_id: orderId,
    p_item_id: itemId,
  });

  if (error) {
    if (/function .*set_order_item_picked_up.*does not exist|42883/i.test(error.message)) {
      return {
        error: "Item pickup ticking is not available yet. Confirm pickup once every item is with you.",
        success: null,
      };
    }
    if (/not assigned/i.test(error.message)) {
      return { error: "This delivery is not assigned to you. Refresh the list.", success: null };
    }
    if (/only be ticked before pickup/i.test(error.message)) {
      return { error: "Item pickup can only be ticked before pickup.", success: null };
    }
    if (/Order item not found/.test(error.message)) {
      return { error: "This order item could not be found.", success: null };
    }
    return {
      error:
        error.message.length <= 180
          ? error.message
          : "Could not update the item. Try again.",
      success: null,
    };
  }

  revalidateOrder(orderId);
  return { error: null, success: "Item marked as collected." };
}

export async function setPickupStopCompleted(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireRider();
  const orderId = readString(formData, "order_id");
  const stopKey = readString(formData, "stop_key");
  const completed = readString(formData, "completed") === "true";

  if (!isUuid(orderId) || !stopKey || stopKey.length > 80) {
    return { error: "Invalid pickup stop.", success: null };
  }

  // Trip pickup stops are collected from the trip stop list, in sequence.
  if ((await orderBelongsToTrip(supabase, orderId)) === true) {
    return { error: TRIP_ORDER_ACTION_ERROR, success: null };
  }

  const { error } = await supabase.rpc("set_pickup_stop_completed", {
    p_order_id: orderId,
    p_stop_key: stopKey,
    p_completed: completed,
  });

  if (error) {
    if (/function .*set_pickup_stop_completed.*does not exist|42883/i.test(error.message)) {
      return {
        error: "Pickup ticking is not available yet. Confirm pickup once all items are with you.",
        success: null,
      };
    }
    if (/no longer assigned/i.test(error.message)) {
      return { error: "This delivery is no longer assigned to you. Refresh the list.", success: null };
    }
    if (/only be ticked before pickup/i.test(error.message)) {
      return { error: "Pickup stops can no longer be changed for this delivery.", success: null };
    }
    return {
      error:
        error.message.length <= 180
          ? error.message
          : "Could not update this pickup stop. Try again.",
      success: null,
    };
  }

  revalidateOrder(orderId);
  return { error: null, success: completed ? "Stop marked as collected." : "Stop unticked." };
}

export async function savePushSubscription(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, user } = await requireRider();
  const endpoint = readString(formData, "endpoint");
  const p256dh = readString(formData, "p256dh");
  const authSecret = readString(formData, "auth");
  const userAgentRaw = readOptionalString(formData, "user_agent");

  if (
    !endpoint.startsWith("https://") ||
    endpoint.length > 1000 ||
    p256dh.length < 10 ||
    p256dh.length > 500 ||
    authSecret.length < 5 ||
    authSecret.length > 500
  ) {
    return { error: "Invalid notification subscription.", success: null };
  }

  const userAgent = userAgentRaw ? userAgentRaw.slice(0, 500) : null;
  // RPC (migration 039) reassigns a shared-phone endpoint from a previous
  // account; the upsert fallback keeps pre-039 databases working.
  const { error: rpcError } = await supabase.rpc("save_push_subscription", {
    p_endpoint: endpoint,
    p_p256dh: p256dh,
    p_auth_secret: authSecret,
    p_user_agent: userAgent,
  });

  let error = rpcError;
  if (rpcError) {
    const fallback = await supabase.from("push_subscriptions").upsert(
      {
        user_id: user.id,
        endpoint,
        p256dh,
        auth_secret: authSecret,
        user_agent: userAgent,
        is_active: true,
        last_seen_at: new Date().toISOString(),
      },
      { onConflict: "endpoint" },
    );
    error = fallback.error;
  }

  if (error) {
    return {
      error: "Could not save notification settings on this phone. Try again.",
      success: null,
    };
  }

  return { error: null, success: "Order alerts are on for this phone." };
}

export async function deletePushSubscription(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, user } = await requireRider();
  const endpoint = readString(formData, "endpoint");

  if (!endpoint.startsWith("https://") || endpoint.length > 1000) {
    return { error: "Invalid notification subscription.", success: null };
  }

  const { error } = await supabase
    .from("push_subscriptions")
    .delete()
    .eq("endpoint", endpoint)
    .eq("user_id", user.id);

  if (error) {
    return { error: "Could not turn off alerts on this phone. Try again.", success: null };
  }

  return { error: null, success: "Order alerts are off for this phone." };
}

function tripActionErrorMessage(message: string | undefined): string {
  if (!message) {
    return "That trip action could not be completed. Please try again.";
  }
  if (/already claimed/i.test(message)) {
    return "Another rider claimed this trip first. Refreshing the pool.";
  }
  if (/no longer available|no longer active/i.test(message)) {
    return "This trip is no longer available. Refresh the list.";
  }
  if (/finish your current delivery|finish your active trip/i.test(message)) {
    return "Finish your current delivery before claiming a trip.";
  }
  if (/cash limit/i.test(message)) {
    return "Cash limit reached (৳5,000). Deposit cash with admin before claiming more.";
  }
  if (/off duty/i.test(message)) {
    return "You are off duty. Turn on availability to claim trips.";
  }
  if (/not assigned to you/i.test(message)) {
    return "This trip is no longer assigned to you. Refresh the list.";
  }
  if (/pickup stop/i.test(message)) {
    return "Collect every pickup stop for this order first.";
  }
  if (/already completed/i.test(message)) {
    return "This stop is already completed. Refreshing the trip.";
  }
  if (/active rider profile/i.test(message)) {
    return "Your rider account is suspended. Contact the admin team.";
  }
  if (/authentication required/i.test(message)) {
    return "Your session expired. Log in again.";
  }
  if (/function .*does not exist|42883/i.test(message)) {
    return "Trip deliveries are not available yet. Your single orders still work below.";
  }
  return message.length <= 180
    ? message
    : "That trip action could not be completed. Please try again.";
}

export async function claimTrip(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, profile } = await requireRider();
  const tripId = readString(formData, "trip_id");

  if (profile.is_available === false) {
    return {
      error: "You are off duty. Turn on availability to claim trips.",
      success: null,
    };
  }

  if (!isUuid(tripId)) {
    return { error: "Invalid trip.", success: null };
  }

  const { data, error } = await supabase.rpc("claim_delivery_trip", {
    p_trip_id: tripId,
  });

  if (error) {
    return { error: tripActionErrorMessage(error.message), success: null };
  }

  if (!isObject(data) || typeof data.id !== "string") {
    return {
      error: "The trip claim did not complete. Refresh and try again.",
      success: null,
    };
  }

  revalidatePath("/rider");
  revalidatePath("/admin/dispatch");
  return {
    error: null,
    success: "Trip claimed. Follow the stop list — first stop is highlighted.",
  };
}

export async function completeTripStop(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireRider();
  const stopId = readString(formData, "stop_id");
  const completionKey = readString(formData, "completion_key");

  if (!isUuid(stopId) || !isUuid(completionKey)) {
    return { error: "Invalid trip stop.", success: null };
  }

  const { data, error } = await supabase.rpc("complete_trip_stop", {
    p_stop_id: stopId,
    p_completion_key: completionKey,
  });

  if (error) {
    return { error: tripActionErrorMessage(error.message), success: null };
  }

  if (!isObject(data) || data.status !== "completed") {
    return {
      error: "The stop did not complete. Refresh and try again.",
      success: null,
    };
  }

  revalidatePath("/rider");
  revalidatePath("/admin/dispatch");
  revalidatePath("/admin/cod");
  return {
    error: null,
    success:
      data.kind === "delivery"
        ? "Delivered. Cash added to your COD ledger."
        : "Stop collected. Next stop is ready.",
  };
}

const TRIP_STOP_EXCEPTIONS = new Set([
  "wrong_pin",
  "customer_unavailable",
  "supplier_closed",
  "failed",
]);

export async function recordTripStopException(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireRider();
  const stopId = readString(formData, "stop_id");
  const exceptionType = readString(formData, "exception_type");
  const detail = readOptionalString(formData, "detail")?.slice(0, 300) ?? null;

  if (!isUuid(stopId) || !TRIP_STOP_EXCEPTIONS.has(exceptionType)) {
    return { error: "Choose what went wrong at this stop.", success: null };
  }

  const { data, error } = await supabase.rpc("record_trip_stop_exception", {
    p_stop_id: stopId,
    p_exception_type: exceptionType,
    p_detail: detail,
  });

  if (error) {
    return { error: tripActionErrorMessage(error.message), success: null };
  }

  if (!isObject(data) || data.status !== "failed") {
    return {
      error: "The stop was not marked. Refresh and try again.",
      success: null,
    };
  }

  revalidatePath("/rider");
  revalidatePath("/admin/dispatch");
  return {
    error: null,
    success: "Issue recorded. Admin notified — next stop is ready.",
  };
}

export async function submitPlatformFee(): Promise<{
  error: string | null;
  amount: number | null;
}> {
  const { supabase, user } = await requireRider();

  const now = new Date();
  const dhaka = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Dhaka" }));
  const yyyy = dhaka.getFullYear();
  const mm = String(dhaka.getMonth() + 1).padStart(2, "0");
  const dd = String(dhaka.getDate()).padStart(2, "0");
  const day = `${yyyy}-${mm}-${dd}`;

  const start = new Date(`${day}T00:00:00+06:00`).toISOString();
  const end = new Date(`${day}T23:59:59.999+06:00`).toISOString();

  const { count, error: countError } = await supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("rider_id", user.id)
    .eq("status", "delivered")
    .gte("delivered_at", start)
    .lte("delivered_at", end);

  if (countError) {
    return {
      error: "Today's deliveries could not be counted. Please try again.",
      amount: null,
    };
  }

  const deliveredCount = count ?? 0;
  const amount = deliveredCount * 5;

  const { error } = await supabase
    .from("platform_fee_submissions" as never)
    .upsert(
      {
        rider_id: user.id,
        day,
        delivered_count: deliveredCount,
        amount,
        submitted_at: new Date().toISOString(),
      } as never,
      { onConflict: "rider_id,day" },
    );

  if (error) {
    return {
      error: "Platform fee could not be submitted. Please try again.",
      amount: null,
    };
  }

  revalidatePath("/rider");
  revalidatePath("/rider/earnings");
  revalidatePath("/admin/reports");
  return { error: null, amount };
}

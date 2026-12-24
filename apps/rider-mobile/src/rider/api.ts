import { base64ToBytes } from "@/lib/base64";
import { supabase } from "@/lib/supabase";
import type {
  CodDepositRequest,
  ItemLine,
  OrderStatus,
  PickupStop,
  RiderActiveOrder,
  RiderCashSnapshot,
  RiderDeliveredOrder,
  RiderEarningsSnapshot,
  RiderEarningsSummary,
  RiderHistoryRow,
  RiderIssueCategory,
  RiderMyOrdersPayload,
  RiderNotificationRow,
  RiderOpenTrip,
  RiderPayouts,
  RiderPoolOrder,
  RiderProfile,
  RiderRecentDelivery,
  RiderStats,
  RiderTrip,
  RiderTripOrder,
  RiderTripStop,
  TripStopExceptionType,
  TripStopKind,
  TripStopStatus,
  ZoneSummary,
} from "@/rider/types";

type JsonObject = { [key: string]: unknown };

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asNullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function asNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function asNullableNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function isUuidLike(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function parseItems(value: unknown): ItemLine[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const items: ItemLine[] = [];
  for (const entry of value) {
    if (!isObject(entry)) {
      continue;
    }
    const name = asString(entry.name);
    if (!name) {
      continue;
    }
    items.push({
      id: asString(entry.id),
      name,
      quantity: asNumber(entry.quantity),
      item_status: asString(entry.item_status) || "pending",
      purchased_at: asNullableString(entry.purchased_at),
    });
  }
  return items;
}

function parsePickupStops(value: unknown): PickupStop[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const stops: PickupStop[] = [];
  for (const entry of value) {
    if (!isObject(entry)) {
      continue;
    }
    const completedAt = asNullableString(entry.completed_at);
    stops.push({
      kind: "supplier",
      label: asString(entry.label),
      area: asNullableString(entry.area),
      phone: asNullableString(entry.phone),
      lat: asNullableNumber(entry.lat),
      lng: asNullableNumber(entry.lng),
      items: parseItems(entry.items),
      stop_key: asNullableString(entry.stop_key),
      completed_at: completedAt,
      completed: entry.completed === true || completedAt !== null,
    });
  }
  return stops;
}

function parseOrderStatus(value: unknown): OrderStatus {
  switch (value) {
    case "pending":
    case "confirmed":
    case "preparing":
    case "ready_for_pickup":
    case "out_for_delivery":
    case "delivered":
    case "cancelled":
      return value;
    default:
      return "confirmed";
  }
}

function parsePoolOrder(value: unknown): RiderPoolOrder | null {
  if (!isObject(value)) {
    return null;
  }
  const id = asString(value.id);
  const orderNumber = asString(value.order_number);
  if (!isUuidLike(id) || !orderNumber) {
    return null;
  }
  const nearestKindRaw = value.nearest_kind;
  return {
    id,
    order_number: orderNumber,
    status: parseOrderStatus(value.status),
    created_at: asString(value.created_at),
    total_payable: asNumber(value.total_payable),
    rider_cost: asNumber(value.rider_cost),
    distance_km: asNumber(value.distance_km),
    delivery_address: asString(value.delivery_address),
    customer_name: asString(value.customer_name),
    customer_phone: asString(value.customer_phone),
    delivery_lat: asNullableNumber(value.delivery_lat),
    delivery_lng: asNullableNumber(value.delivery_lng),
    zone_name: asString(value.zone_name) || "Zone",
    origin_lat: asNullableNumber(value.origin_lat),
    origin_lng: asNullableNumber(value.origin_lng),
    item_count: asNumber(value.item_count),
    pickup_stops: parsePickupStops(value.pickup_stops),
    items: parseItems(value.items),
    pickup_distance_km: asNullableNumber(value.pickup_distance_km),
    delivery_distance_km: asNullableNumber(value.delivery_distance_km),
    nearest_distance_km: asNullableNumber(value.nearest_distance_km),
    nearest_kind:
      nearestKindRaw === "pickup" || nearestKindRaw === "delivery"
        ? nearestKindRaw
        : null,
  };
}

function parsePoolOrders(value: unknown): RiderPoolOrder[] {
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

function parseActiveOrder(value: unknown): RiderActiveOrder | null {
  if (!isObject(value)) {
    return null;
  }
  const id = asString(value.id);
  const orderNumber = asString(value.order_number);
  if (!isUuidLike(id) || !orderNumber) {
    return null;
  }
  const status = parseOrderStatus(value.status);
  if (status === "delivered" || status === "cancelled") {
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
    origin_lat: asNullableNumber(value.origin_lat),
    origin_lng: asNullableNumber(value.origin_lng),
    pickup_stops: parsePickupStops(value.pickup_stops),
    items: parseItems(value.items),
  };
}

function parseDeliveredOrder(value: unknown): RiderDeliveredOrder | null {
  if (!isObject(value)) {
    return null;
  }
  const id = asString(value.id);
  const orderNumber = asString(value.order_number);
  if (!isUuidLike(id) || !orderNumber) {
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

function emptyEarnings(): RiderEarningsSnapshot {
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

export function emptyMyOrders(): RiderMyOrdersPayload {
  return {
    active: [],
    delivered_today: [],
    earnings: emptyEarnings(),
    cash: { pending_total: 0, pending_count: 0, limit: 5000 },
  };
}

export function emptyEarningsSummary(): RiderEarningsSummary {
  return {
    today: { count: 0, earnings: 0 },
    yesterday: { count: 0, earnings: 0 },
    last7: { count: 0, earnings: 0 },
    last30: { count: 0, earnings: 0 },
    pending_cash: 0,
    deposited_total: 0,
    recent: [],
  };
}

export function emptyStats(): RiderStats {
  return { rating_avg: null, rating_count: 0, total_deliveries: 0 };
}

function parseMyOrders(value: unknown): RiderMyOrdersPayload {
  if (!isObject(value)) {
    return emptyMyOrders();
  }
  const active: RiderActiveOrder[] = [];
  if (Array.isArray(value.active)) {
    for (const entry of value.active) {
      const parsed = parseActiveOrder(entry);
      if (parsed) {
        active.push(parsed);
      }
    }
  }
  const delivered: RiderDeliveredOrder[] = [];
  if (Array.isArray(value.delivered_today)) {
    for (const entry of value.delivered_today) {
      const parsed = parseDeliveredOrder(entry);
      if (parsed) {
        delivered.push(parsed);
      }
    }
  }
  const earningsRaw = isObject(value.earnings) ? value.earnings : {};
  const cashRaw = isObject(value.cash) ? value.cash : {};
  const cash: RiderCashSnapshot = {
    pending_total: asNumber(cashRaw.pending_total),
    pending_count: asNumber(cashRaw.pending_count),
    limit: asNumber(cashRaw.limit) || 5000,
  };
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
    cash,
  };
}

function parsePayoutMap(value: unknown): Map<string, number> {
  const map = new Map<string, number>();
  if (!isObject(value)) {
    return map;
  }
  for (const [orderId, amount] of Object.entries(value)) {
    if (isUuidLike(orderId) && typeof amount === "number") {
      map.set(orderId, amount);
    }
  }
  return map;
}

export function emptyPayouts(): RiderPayouts {
  return { pool: new Map(), active: new Map() };
}

function parsePayouts(value: unknown): RiderPayouts {
  if (!isObject(value)) {
    return emptyPayouts();
  }
  return {
    pool: parsePayoutMap(value.pool),
    active: parsePayoutMap(value.active),
  };
}

function parseTripStopStatus(value: unknown): TripStopStatus {
  switch (value) {
    case "pending":
    case "arrived":
    case "completed":
    case "failed":
    case "skipped":
      return value;
    default:
      return "pending";
  }
}

function parseTripStop(value: unknown): RiderTripStop | null {
  if (!isObject(value)) {
    return null;
  }
  const id = asString(value.id);
  const kindRaw = value.kind;
  if (!isUuidLike(id) || (kindRaw !== "pickup" && kindRaw !== "delivery")) {
    return null;
  }
  const linkedOrders: RiderTripStop["orders"] = [];
  if (Array.isArray(value.orders)) {
    for (const entry of value.orders) {
      if (!isObject(entry)) {
        continue;
      }
      const orderId = asString(entry.order_id);
      const orderNumber = asString(entry.order_number);
      if (!isUuidLike(orderId) || !orderNumber) {
        continue;
      }
      linkedOrders.push({
        order_id: orderId,
        order_number: orderNumber,
        items: parseItems(entry.items),
      });
    }
  }
  return {
    id,
    kind: kindRaw as TripStopKind,
    stop_key: asString(value.stop_key),
    label: asString(value.label),
    address: asNullableString(value.address),
    area: asNullableString(value.area),
    phone: asNullableString(value.phone),
    lat: asNullableNumber(value.lat),
    lng: asNullableNumber(value.lng),
    sequence: asNumber(value.sequence),
    status: parseTripStopStatus(value.status),
    eta_minutes: asNullableNumber(value.eta_minutes),
    distance_from_prev_km: asNumber(value.distance_from_prev_km),
    cod_amount: asNullableNumber(value.cod_amount),
    completed_at: asNullableString(value.completed_at),
    is_next: value.is_next === true,
    locked_reason: asNullableString(value.locked_reason),
    orders: linkedOrders,
  };
}

function parseRiderTrip(value: unknown): RiderTrip | null {
  if (!isObject(value)) {
    return null;
  }
  const id = asString(value.id);
  if (!isUuidLike(id)) {
    return null;
  }
  const stops: RiderTripStop[] = [];
  if (Array.isArray(value.stops)) {
    for (const entry of value.stops) {
      const parsed = parseTripStop(entry);
      if (parsed) {
        stops.push(parsed);
      }
    }
  }
  const orders: RiderTripOrder[] = [];
  if (Array.isArray(value.orders)) {
    for (const entry of value.orders) {
      if (!isObject(entry)) {
        continue;
      }
      const orderId = asString(entry.id);
      const orderNumber = asString(entry.order_number);
      if (!isUuidLike(orderId) || !orderNumber) {
        continue;
      }
      orders.push({
        id: orderId,
        order_number: orderNumber,
        status: parseOrderStatus(entry.status),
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

function parseOpenTripOrder(value: unknown): RiderOpenTrip["orders"][number] | null {
  if (!isObject(value)) {
    return null;
  }
  const id = asString(value.id);
  const orderNumber = asString(value.order_number);
  if (!isUuidLike(id) || !orderNumber) {
    return null;
  }
  return {
    id,
    order_number: orderNumber,
    status: parseOrderStatus(value.status),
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

function parseOpenTrip(value: unknown): RiderOpenTrip | null {
  if (!isObject(value)) {
    return null;
  }
  const id = asString(value.id);
  if (!isUuidLike(id)) {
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

function parseOpenTrips(value: unknown): RiderOpenTrip[] {
  if (!Array.isArray(value)) {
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

function parsePeriod(value: unknown): { count: number; earnings: number } {
  if (!isObject(value)) {
    return { count: 0, earnings: 0 };
  }
  return { count: asNumber(value.count), earnings: asNumber(value.earnings) };
}

function parseEarningsSummary(value: unknown): RiderEarningsSummary {
  if (!isObject(value)) {
    return emptyEarningsSummary();
  }
  const recent: RiderRecentDelivery[] = [];
  if (Array.isArray(value.recent)) {
    for (const entry of value.recent) {
      if (!isObject(entry)) {
        continue;
      }
      recent.push({
        order_number: asString(entry.order_number),
        earnings: asNumber(entry.earnings),
        collected: asNumber(entry.collected),
        delivered_at: asNullableString(entry.delivered_at),
      });
    }
  }
  return {
    today: parsePeriod(value.today),
    yesterday: parsePeriod(value.yesterday),
    last7: parsePeriod(value.last7),
    last30: parsePeriod(value.last30),
    pending_cash: asNumber(value.pending_cash),
    deposited_total: asNumber(value.deposited_total),
    recent,
  };
}

function parseStats(value: unknown): RiderStats {
  if (!isObject(value)) {
    return emptyStats();
  }
  return {
    rating_avg: asNullableNumber(value.rating_avg),
    rating_count: asNumber(value.rating_count),
    total_deliveries: asNumber(value.total_deliveries),
  };
}

export function errorMessage(error: unknown, fallback: string): string {
  if (typeof error === "object" && error !== null && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) {
      return message;
    }
  }
  if (typeof error === "string" && error.trim()) {
    return error;
  }
  return fallback;
}

function isMissingFunction(error: unknown): boolean {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    if (code === "PGRST202" || code === "42883") {
      return true;
    }
  }
  const message = errorMessage(error, "");
  return /PGRST202|42883|does not exist|Could not find the function/i.test(
    message,
  );
}

function friendlyClaimError(message: string): string {
  if (/already claimed/i.test(message)) {
    return "Another rider claimed this order first. Refreshing the pool.";
  }
  if (/part of a delivery trip/i.test(message)) {
    return "This order is part of a delivery trip. Claim the trip instead.";
  }
  if (/finish your active trip/i.test(message)) {
    return "Finish your active trip before claiming a single order.";
  }
  if (/off duty/i.test(message)) {
    return "You are off duty. Go online to claim new deliveries.";
  }
  if (/2 active orders/i.test(message)) {
    return "You already have 2 active orders. Complete one first.";
  }
  if (/cash limit reached|exceed the .*cash limit/i.test(message)) {
    return "Cash limit reached (৳5,000). Deposit cash with admin before claiming more.";
  }
  if (/no longer available/i.test(message)) {
    return "This order is no longer available. Refresh the pool.";
  }
  if (/active rider profile/i.test(message)) {
    return "Your rider account is inactive. Contact the admin team.";
  }
  if (/authentication required/i.test(message)) {
    return "Your session expired. Sign in again.";
  }
  return message.length <= 180 ? message : "Could not claim this order. Try again.";
}

function friendlyTripError(message: string): string {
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
    return "You are off duty. Go online to claim trips.";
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
    return "Your rider account is inactive. Contact the admin team.";
  }
  if (/authentication required/i.test(message)) {
    return "Your session expired. Sign in again.";
  }
  if (isMissingFunction({ message })) {
    return "Trip deliveries are not available on this backend yet. Single orders still work.";
  }
  return message.length <= 180
    ? message
    : "That trip action could not be completed. Please try again.";
}

function friendlyPickupError(message: string): string {
  if (/not assigned/i.test(message)) {
    return "This delivery is no longer assigned to you. Refresh the list.";
  }
  if (/not ready for pickup/i.test(message)) {
    return "This order is not ready for pickup yet.";
  }
  if (/active rider profile/i.test(message)) {
    return "Your rider account is inactive. Contact the admin team.";
  }
  if (/authentication required/i.test(message)) {
    return "Your session expired. Sign in again.";
  }
  return message.length <= 180 ? message : "Pickup could not be confirmed. Try again.";
}

function friendlyDeliveryError(message: string): string {
  if (/not assigned/i.test(message)) {
    return "This delivery is no longer assigned to you. Refresh the list.";
  }
  if (/not out for delivery/i.test(message)) {
    return "Confirm pickup before marking this order delivered.";
  }
  if (/must equal the total payable/i.test(message)) {
    return message;
  }
  if (/belongs to a trip/i.test(message)) {
    return "This order is in a trip. Complete it from the trip stop list.";
  }
  if (/active rider profile/i.test(message)) {
    return "Your rider account is inactive. Contact the admin team.";
  }
  if (/authentication required/i.test(message)) {
    return "Your session expired. Sign in again.";
  }
  return message.length <= 180
    ? message
    : "Delivery could not be confirmed. Try again.";
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

export async function fetchRiderProfile(userId: string): Promise<{
  profile: RiderProfile | null;
  error: string | null;
}> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, phone, role, is_active, is_available, default_zone_id")
    .eq("id", userId)
    .maybeSingle();
  if (error) {
    return { profile: null, error: errorMessage(error, "Could not load your rider profile.") };
  }
  if (!isObject(data)) {
    return { profile: null, error: null };
  }
  const roleRaw = asString(data.role);
  const role: RiderProfile["role"] =
    roleRaw === "admin" || roleRaw === "rider" ? roleRaw : "customer";
  return {
    profile: {
      id: asString(data.id) || userId,
      full_name: asNullableString(data.full_name),
      phone: asNullableString(data.phone),
      role,
      is_active: data.is_active !== false,
      is_available: data.is_available !== false,
      default_zone_id: asNullableString(data.default_zone_id),
    },
    error: null,
  };
}

export async function fetchZoneName(zoneId: string | null): Promise<ZoneSummary | null> {
  if (!zoneId) {
    return null;
  }
  const { data, error } = await supabase
    .from("zones")
    .select("id, name")
    .eq("id", zoneId)
    .maybeSingle();
  if (error || !isObject(data)) {
    return null;
  }
  const id = asString(data.id);
  const name = asString(data.name);
  return id && name ? { id, name } : null;
}

export async function updateRiderAvailability(
  userId: string,
  available: boolean,
): Promise<{ ok: boolean; message: string }> {
  const { data, error } = await supabase
    .from("profiles")
    .update({ is_available: available })
    .eq("id", userId)
    .select("id");
  if (error) {
    return {
      ok: false,
      message: errorMessage(error, "Could not update duty status. Try again."),
    };
  }
  if (!Array.isArray(data) || data.length === 0) {
    return {
      ok: false,
      message: "Could not update duty status. Check your connection and try again.",
    };
  }
  return {
    ok: true,
    message: available
      ? "You are online. Nearby website orders will appear as they are placed."
      : "You are offline. Location sharing for new orders has stopped.",
  };
}

// ---------------------------------------------------------------------------
// Dispatch data
// ---------------------------------------------------------------------------

async function fetchPoolOrders(): Promise<{
  orders: RiderPoolOrder[];
  error: string | null;
}> {
  // The rider-first pool is the only source of claimable orders. Proximity is
  // computed in attachDistance() after this snapshot, so the other branch's
  // offer-gated get_nearby_rider_orders RPC must never be used here.
  const pool = await supabase.rpc("get_available_rider_orders");
  if (pool.error) {
    return {
      orders: [],
      error: errorMessage(pool.error, "Could not load available orders."),
    };
  }
  return { orders: parsePoolOrders(pool.data), error: null };
}

export type LiveSnapshot = {
  pool: RiderPoolOrder[];
  mine: RiderMyOrdersPayload;
  payouts: RiderPayouts;
  openTrips: RiderOpenTrip[];
  activeTrip: RiderTrip | null;
  error: string | null;
};

export type SummarySnapshot = {
  /** Null when this call failed so a transient error never wipes shown figures. */
  earnings: RiderEarningsSummary | null;
  stats: RiderStats | null;
  error: string | null;
};

/**
 * Live dispatch data polled every 15 seconds. Open trips stay in this tier so
 * order and trip alerts are never delayed.
 */
export async function loadLiveSnapshot(): Promise<LiveSnapshot> {
  const [
    poolResult,
    mineResult,
    payoutsResult,
    openTripsResult,
    activeTripResult,
  ] = await Promise.all([
    fetchPoolOrders(),
    supabase.rpc("get_rider_my_orders"),
    supabase.rpc("get_rider_payouts"),
    supabase.rpc("get_open_trips"),
    supabase.rpc("get_rider_active_trip"),
  ]);

  const payouts = payoutsResult.error
    ? emptyPayouts()
    : parsePayouts(payoutsResult.data);

  const mine = mineResult.error
    ? emptyMyOrders()
    : parseMyOrders(mineResult.data);

  const openTrips = openTripsResult.error
    ? []
    : parseOpenTrips(openTripsResult.data);

  const tripOrderIds = new Set(
    openTrips.flatMap((trip) => trip.orders.map((order) => order.id)),
  );

  const pool = poolResult.orders
    .filter((order) => !tripOrderIds.has(order.id))
    .map((order) => ({
      ...order,
      rider_cost: payouts.pool.get(order.id) ?? order.rider_cost ?? 0,
    }));

  const activeTrip = activeTripResult.error
    ? null
    : parseRiderTrip(activeTripResult.data);

  const errors = [poolResult.error, mineResult.error].filter(
    (value): value is string => Boolean(value),
  );

  return {
    pool,
    mine: {
      ...mine,
      active: mine.active.map((order) => ({
        ...order,
        rider_cost: payouts.active.get(order.id) ?? order.rider_cost,
      })),
    },
    payouts,
    openTrips,
    activeTrip,
    error: errors.length > 0 ? errors[0] : null,
  };
}

/** Earnings and rating summary refreshed every 60 seconds and on demand. */
export async function loadSummarySnapshot(): Promise<SummarySnapshot> {
  const [earningsResult, statsResult] = await Promise.all([
    supabase.rpc("get_rider_earnings_summary"),
    supabase.rpc("get_rider_stats"),
  ]);
  const firstError = earningsResult.error ?? statsResult.error;
  return {
    earnings: earningsResult.error
      ? null
      : parseEarningsSummary(earningsResult.data),
    stats: statsResult.error ? null : parseStats(statsResult.data),
    error: firstError
      ? errorMessage(firstError, "Could not load rider summary.")
      : null,
  };
}

export async function loadEarningsSummary(): Promise<{
  data: RiderEarningsSummary;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc("get_rider_earnings_summary");
  if (error) {
    return { data: emptyEarningsSummary(), error: errorMessage(error, "Could not load earnings.") };
  }
  return { data: parseEarningsSummary(data), error: null };
}

export async function loadRiderStats(): Promise<{
  data: RiderStats;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc("get_rider_stats");
  if (error) {
    return { data: emptyStats(), error: errorMessage(error, "Could not load rider stats.") };
  }
  return { data: parseStats(data), error: null };
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export async function claimOrder(orderId: string): Promise<{ ok: boolean; message: string }> {
  const { data, error } = await supabase.rpc("claim_order_by_rider", {
    p_order_id: orderId,
  });
  if (error) {
    return { ok: false, message: friendlyClaimError(errorMessage(error, "")) };
  }
  const status = isObject(data) ? asString(data.status) : "";
  if (!status) {
    return { ok: false, message: "The claim did not complete. Refresh and try again." };
  }
  return { ok: true, message: "Order claimed. Check the pickup stops to begin." };
}

export async function claimTrip(tripId: string): Promise<{ ok: boolean; message: string }> {
  const { data, error } = await supabase.rpc("claim_delivery_trip", {
    p_trip_id: tripId,
  });
  if (error) {
    return { ok: false, message: friendlyTripError(errorMessage(error, "")) };
  }
  if (!isObject(data) || typeof data.id !== "string") {
    return { ok: false, message: "The trip claim did not complete. Refresh and try again." };
  }
  return {
    ok: true,
    message: "Trip claimed. Follow the stop list — the next stop is highlighted.",
  };
}

export async function setPickupStopCompleted(
  orderId: string,
  stopKey: string,
  completed: boolean,
): Promise<{ ok: boolean; message: string }> {
  const { error } = await supabase.rpc("set_pickup_stop_completed", {
    p_order_id: orderId,
    p_stop_key: stopKey,
    p_completed: completed,
  });
  if (error) {
    const message = errorMessage(error, "");
    if (isMissingFunction({ message })) {
      return {
        ok: false,
        message: "Pickup ticking is not available yet. Confirm pickup once all items are collected.",
      };
    }
    if (/no longer assigned/i.test(message)) {
      return { ok: false, message: "This delivery is no longer assigned to you. Refresh the list." };
    }
    if (/only be ticked before pickup/i.test(message)) {
      return { ok: false, message: "Pickup stops can no longer be changed for this delivery." };
    }
    return {
      ok: false,
      message: message.length <= 180 ? message : "Could not update this pickup stop. Try again.",
    };
  }
  return { ok: true, message: completed ? "Stop marked as collected." : "Stop unticked." };
}

export async function setOrderItemPickedUp(
  orderId: string,
  itemId: string,
): Promise<{ ok: boolean; message: string }> {
  const { error } = await supabase.rpc("set_order_item_picked_up", {
    p_order_id: orderId,
    p_item_id: itemId,
  });
  if (error) {
    const message = errorMessage(error, "");
    if (/not assigned/i.test(message)) {
      return { ok: false, message: "This delivery is not assigned to you. Refresh the list." };
    }
    if (/only be ticked before pickup/i.test(message)) {
      return { ok: false, message: "Item pickup can only be ticked before pickup." };
    }
    if (/Order item not found/.test(message)) {
      return { ok: false, message: "This order item could not be found." };
    }
    return { ok: false, message: message.length <= 180 ? message : "Could not update the item. Try again." };
  }
  return { ok: true, message: "Item marked as picked up." };
}

export async function markOrderPickedUp(orderId: string): Promise<{ ok: boolean; message: string }> {
  const { data, error } = await supabase.rpc("mark_order_picked_up", {
    p_order_id: orderId,
  });
  if (error) {
    return { ok: false, message: friendlyPickupError(errorMessage(error, "")) };
  }
  const status = isObject(data) ? asString(data.status) : "";
  if (status !== "out_for_delivery") {
    return { ok: false, message: "The pickup did not complete. Refresh and try again." };
  }
  return { ok: true, message: "Pickup confirmed. Head to the customer with the order." };
}

export async function completeDelivery(
  orderId: string,
  collectedAmount: number,
): Promise<{ ok: boolean; message: string }> {
  const { data, error } = await supabase.rpc("complete_rider_delivery", {
    p_order_id: orderId,
    p_collected_amount: collectedAmount,
  });
  if (error) {
    return { ok: false, message: friendlyDeliveryError(errorMessage(error, "")) };
  }
  const status = isObject(data) ? asString(data.status) : "";
  if (status !== "delivered") {
    return { ok: false, message: "The delivery did not complete. Refresh and try again." };
  }
  return { ok: true, message: "Delivered. The cash is now in your COD ledger." };
}

export async function completeTripStop(
  stopId: string,
  completionKey: string,
): Promise<{ ok: boolean; message: string; kind?: string }> {
  const { data, error } = await supabase.rpc("complete_trip_stop", {
    p_stop_id: stopId,
    p_completion_key: completionKey,
  });
  if (error) {
    return { ok: false, message: friendlyTripError(errorMessage(error, "")) };
  }
  if (!isObject(data) || data.status !== "completed") {
    return { ok: false, message: "The stop did not complete. Refresh and try again." };
  }
  const rawKind = asString(data.kind);
  const kind =
    rawKind ||
    (data.order_status === "delivered" || asString(data.order_number) !== ""
      ? "delivery"
      : "");
  return {
    ok: true,
    message:
      kind === "delivery"
        ? "Delivered. Cash added to your COD ledger."
        : "Stop collected. Next stop is ready.",
    kind,
  };
}

const TRIP_EXCEPTIONS: ReadonlySet<string> = new Set([
  "wrong_pin",
  "customer_unavailable",
  "supplier_closed",
  "failed",
]);

export async function recordTripStopException(
  stopId: string,
  exceptionType: TripStopExceptionType,
  detail: string | null,
): Promise<{ ok: boolean; message: string }> {
  if (!TRIP_EXCEPTIONS.has(exceptionType)) {
    return { ok: false, message: "Choose what went wrong at this stop." };
  }
  const trimmed = detail?.trim().slice(0, 300) ?? null;
  const { data, error } = await supabase.rpc("record_trip_stop_exception", {
    p_stop_id: stopId,
    p_exception_type: exceptionType,
    p_detail: trimmed || null,
  });
  if (error) {
    return { ok: false, message: friendlyTripError(errorMessage(error, "")) };
  }
  if (!isObject(data) || data.status !== "failed") {
    return { ok: false, message: "The stop was not marked. Refresh and try again." };
  }
  return {
    ok: true,
    message: "Issue recorded. Admin notified — the next stop is ready.",
  };
}

export async function uploadDeliveryProof(
  orderId: string,
  base64Jpeg: string,
): Promise<{ ok: boolean; message: string }> {
  if (!base64Jpeg) {
    return { ok: false, message: "Take or choose a delivery photo first." };
  }
  // The delivery-proofs bucket limit is 5 MB; base64 expands bytes by ~4/3.
  if (base64Jpeg.length > 6_600_000) {
    return {
      ok: false,
      message: "That photo is too large. Retake it — proof photos must be under 5 MB.",
    };
  }
  const path = `${orderId}/proof.jpg`;
  const bytes = base64ToBytes(base64Jpeg);
  const { error: uploadError } = await supabase.storage
    .from("delivery-proofs")
    .upload(path, bytes, {
      contentType: "image/jpeg",
      upsert: true,
    });
  if (uploadError) {
    return {
      ok: false,
      message: errorMessage(uploadError, "Could not upload the delivery photo."),
    };
  }
  const { error: attachError } = await supabase.rpc("attach_delivery_proof", {
    p_order_id: orderId,
    p_path: path,
  });
  if (attachError) {
    return {
      ok: false,
      message: errorMessage(attachError, "Photo uploaded but could not be attached to the order."),
    };
  }
  return { ok: true, message: "Delivery photo attached." };
}

export async function requestCodDeposit(
  riderId: string,
  amount: number,
  note: string | null,
): Promise<{ ok: boolean; message: string }> {
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
    return { ok: false, message: "Enter the amount you deposited (more than ৳0)." };
  }
  const trimmed = note?.trim() ?? "";
  if (trimmed.length > 300) {
    return { ok: false, message: "Note is too long (300 characters max)." };
  }
  const { error } = await supabase.from("cod_deposit_requests").insert({
    rider_id: riderId,
    amount,
    note: trimmed || null,
    status: "pending",
  });
  if (error) {
    return {
      ok: false,
      message: errorMessage(
        error,
        "Deposit request could not be sent. Please try again shortly.",
      ),
    };
  }
  return {
    ok: true,
    message: "Sent. An admin will verify your deposit and reconcile your COD ledger.",
  };
}

export async function submitPlatformFee(
  riderId: string,
): Promise<{ ok: boolean; message: string; amount?: number }> {
  // Bangladesh is UTC+6 year-round; computing the day from an offset keeps
  // this identical on devices with limited IANA time-zone data.
  const shifted = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const day = shifted.toISOString().slice(0, 10);
  const start = `${day}T00:00:00+06:00`;
  const end = `${day}T23:59:59.999+06:00`;

  const { count, error: countError } = await supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("rider_id", riderId)
    .eq("status", "delivered")
    .gte("delivered_at", start)
    .lte("delivered_at", end);

  if (countError) {
    return {
      ok: false,
      message: errorMessage(
        countError,
        "Today's deliveries could not be counted. Try again shortly.",
      ),
    };
  }

  const deliveredCount = count ?? 0;
  const amount = deliveredCount * 5;
  const { error } = await supabase
    .from("platform_fee_submissions" as never)
    .upsert(
      {
        rider_id: riderId,
        day,
        delivered_count: deliveredCount,
        amount,
        submitted_at: new Date().toISOString(),
      } as never,
      { onConflict: "rider_id,day" },
    );

  if (error) {
    return {
      ok: false,
      message: errorMessage(
        error,
        "Platform fee could not be submitted. Try again shortly.",
      ),
    };
  }

  return {
    ok: true,
    message: `Submitted ৳${amount.toFixed(2)} for ${deliveredCount} ${
      deliveredCount === 1 ? "delivery" : "deliveries"
    } today.`,
    amount,
  };
}

export async function reportDeliveryIssue(
  riderId: string,
  orderId: string,
  category: RiderIssueCategory,
  note: string | null,
): Promise<{ ok: boolean; message: string }> {
  const trimmed = note?.trim() ?? "";
  if (trimmed.length > 500) {
    return { ok: false, message: "Note is too long (500 characters max)." };
  }
  const { error } = await supabase.from("rider_issue_reports").insert({
    rider_id: riderId,
    order_id: orderId,
    category,
    note: trimmed || null,
    status: "open",
  });
  if (error) {
    return {
      ok: false,
      message: errorMessage(
        error,
        "Report could not be sent. Please try again shortly.",
      ),
    };
  }
  return { ok: true, message: "Report sent to the admin team." };
}

export async function loadDepositRequests(
  riderId: string,
): Promise<{ data: CodDepositRequest[]; error: string | null }> {
  const { data, error } = await supabase
    .from("cod_deposit_requests")
    .select("id, amount, note, status, created_at")
    .eq("rider_id", riderId)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) {
    return { data: [], error: errorMessage(error, "Could not load deposit requests.") };
  }
  if (!Array.isArray(data)) {
    return { data: [], error: null };
  }
  const rows: CodDepositRequest[] = [];
  for (const entry of data) {
    if (!isObject(entry)) {
      continue;
    }
    const status = entry.status;
    rows.push({
      id: asString(entry.id),
      amount: asNumber(entry.amount),
      note: asNullableString(entry.note),
      status:
        status === "approved" || status === "rejected" ? status : "pending",
      created_at: asString(entry.created_at),
    });
  }
  return { data: rows, error: null };
}

function parseHistoryRows(data: unknown): RiderHistoryRow[] {
  if (!Array.isArray(data)) {
    return [];
  }
  const rows: RiderHistoryRow[] = [];
  for (const entry of data) {
    if (!isObject(entry)) {
      continue;
    }
    rows.push({
      id: asString(entry.id),
      order_number: asString(entry.order_number),
      total_payable: asNumber(entry.total_payable),
      rider_cost: asNumber(entry.rider_cost),
      created_at: asString(entry.created_at),
      delivered_at: asNullableString(entry.delivered_at),
      delivery_address: asString(entry.delivery_address),
      status: parseOrderStatus(entry.status),
    });
  }
  return rows;
}

const HISTORY_COLUMNS =
  "id, order_number, total_payable, rider_cost, created_at, delivered_at, delivery_address, status";

/** Completed deliveries assigned to this rider (delivered only). */
export async function loadRiderHistory(
  riderId: string,
  limit = 50,
): Promise<{ data: RiderHistoryRow[]; error: string | null }> {
  const { data, error } = await supabase
    .from("orders")
    .select(HISTORY_COLUMNS)
    .eq("rider_id", riderId)
    .eq("status", "delivered")
    .order("delivered_at", { ascending: false })
    .limit(limit);
  if (error) {
    return { data: [], error: errorMessage(error, "Could not load delivery history.") };
  }
  return { data: parseHistoryRows(data), error: null };
}

/**
 * Order history for this rider including cancelled orders. RLS limits rows to
 * orders where rider_id = auth.uid(), so cancelled rows only appear while the
 * order is still linked to this rider account.
 */
export async function loadRiderOrderHistory(
  riderId: string,
  limit = 100,
): Promise<{ data: RiderHistoryRow[]; error: string | null }> {
  const { data, error } = await supabase
    .from("orders")
    .select(HISTORY_COLUMNS)
    .eq("rider_id", riderId)
    .in("status", ["delivered", "cancelled"])
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    return { data: [], error: errorMessage(error, "Could not load order history.") };
  }
  return { data: parseHistoryRows(data), error: null };
}

export async function loadNotifications(
  userId: string,
): Promise<{ data: RiderNotificationRow[]; error: string | null }> {
  const { data, error } = await supabase
    .from("notifications")
    .select("id, type, title, body, order_id, is_read, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(60);
  if (error) {
    return { data: [], error: errorMessage(error, "Could not load notifications.") };
  }
  if (!Array.isArray(data)) {
    return { data: [], error: null };
  }
  const rows: RiderNotificationRow[] = [];
  for (const entry of data) {
    if (!isObject(entry)) {
      continue;
    }
    rows.push({
      id: asString(entry.id),
      type: asString(entry.type),
      title: asString(entry.title),
      body: asString(entry.body),
      order_id: asNullableString(entry.order_id),
      is_read: entry.is_read === true,
      created_at: asString(entry.created_at),
    });
  }
  return { data: rows, error: null };
}

export async function markNotificationRead(
  notificationId: string,
): Promise<{ ok: boolean }> {
  const { error } = await supabase
    .from("notifications")
    .update({ is_read: true })
    .eq("id", notificationId);
  return { ok: !error };
}

export async function markAllNotificationsRead(userId: string): Promise<{ ok: boolean }> {
  const { error } = await supabase
    .from("notifications")
    .update({ is_read: true })
    .eq("user_id", userId)
    .eq("is_read", false);
  return { ok: !error };
}


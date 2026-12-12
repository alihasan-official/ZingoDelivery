import type {
  Json,
  LiveOrderTracking,
  OrderStatus,
  PaymentStatus,
} from "@/types/database";

function isObject(
  value: Json | undefined,
): value is { [key: string]: Json | undefined } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNumber(value: Json | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asString(value: Json | undefined): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function asOrderStatus(value: Json | undefined): OrderStatus | null {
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
      return null;
  }
}

function asPickupState(
  value: Json | undefined,
): LiveOrderTracking["pickup_state"] {
  return value === "not_collected" ||
    value === "collecting" ||
    value === "collected"
    ? value
    : null;
}

function asPaymentStatus(value: Json | undefined): PaymentStatus | null {
  switch (value) {
    case "unpaid":
    case "collected_by_rider":
    case "deposited":
      return value;
    default:
      return null;
  }
}

/**
 * Strictly parses the jsonb returned by get_live_order_tracking. Returns null
 * rather than surfacing malformed data to the map.
 */
export function parseLiveOrderTracking(
  value: Json,
): LiveOrderTracking | null {
  if (!isObject(value)) {
    return null;
  }

  const id = asString(value.id);
  const orderNumber = asString(value.order_number);
  const status = asOrderStatus(value.status);
  const paymentStatus = asPaymentStatus(value.payment_status);
  const hubLat = asNumber(value.hub_lat);
  const hubLng = asNumber(value.hub_lng);
  const createdAt = asString(value.created_at);

  if (
    !id ||
    !orderNumber ||
    !status ||
    !paymentStatus ||
    hubLat === null ||
    hubLng === null ||
    !createdAt
  ) {
    return null;
  }

  const riderName = asString(value.rider_name);
  const riderPhone = asString(value.rider_phone);

  return {
    id,
    order_number: orderNumber,
    status,
    payment_status: paymentStatus,
    total_payable: asNumber(value.total_payable) ?? 0,
    customer_name: asString(value.customer_name) ?? "",
    delivery_address: asString(value.delivery_address) ?? "",
    delivery_lat: asNumber(value.delivery_lat),
    delivery_lng: asNumber(value.delivery_lng),
    zone_name: asString(value.zone_name),
    hub_lat: hubLat,
    hub_lng: hubLng,
    // Older live-tracking functions omit rider_assigned; derive it from the
    // assigned rider's profile details so tracking still works before the
    // migration is re-applied.
    rider_assigned:
      value.rider_assigned === true || riderName !== null || riderPhone !== null,
    rider_id: asString(value.rider_id),
    rider_name: riderName,
    rider_phone: riderPhone,
    rider_lat: asNumber(value.rider_lat),
    rider_lng: asNumber(value.rider_lng),
    rider_location_updated_at: asString(value.rider_location_updated_at),
    rider_accuracy_meters: asNumber(value.rider_accuracy_meters),
    rider_location_source:
      value.rider_location_source === "live" ||
      value.rider_location_source === "legacy"
        ? value.rider_location_source
        : null,
    rider_is_stale: value.rider_is_stale === true,
    // Trip fields (migrations 018/027) are additive; older snapshots omit them.
    trip_id: asString(value.trip_id),
    stops_before_mine: asNumber(value.stops_before_mine),
    eta_minutes: asNumber(value.eta_minutes),
    eta_computed_at: asString(value.eta_computed_at),
    my_stop_status: asString(value.my_stop_status),
    pickup_state: asPickupState(value.pickup_state),
    created_at: createdAt,
    delivered_at: asString(value.delivered_at),
  };
}

export type TrackingErrorCode = "not_found" | "rate_limited";

/**
 * Migration 035 returns a sentinel JSON instead of raising so failed
 * lookup throttling can commit. Recognize it before treating a payload
 * as a malformed snapshot.
 */
export function parseTrackingErrorCode(
  value: Json,
): TrackingErrorCode | null {
  if (!isObject(value)) {
    return null;
  }
  const code = asString(value.tracking_error);
  return code === "not_found" || code === "rate_limited" ? code : null;
}

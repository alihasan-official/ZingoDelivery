import {
  calculateDeliveryFee,
  DH_ERROR_CODES,
  roundBdt,
  validateOrderDraft,
  type DhFeeConfig,
  type DhValidationResult,
} from "@zingodelivery/domain";

import { supabase } from "@/lib/supabase";
import type {
  ComplaintCategory,
  ComplaintRow,
  CustomerAddress,
  CustomerProfile,
  DhOrderRow,
  FeedbackRow,
  OrderHistoryRow,
  PlaceOrderInput,
  PricingConfigRow,
  ServiceAreaRow,
} from "./types";

export const MAX_COD_AMOUNT = 5000;

const ADDRESS_COLUMNS =
  "id, customer_id, service_area_id, label, address_line, landmark, latitude, longitude, contact_name, contact_phone, is_default, created_at, updated_at";

const ORDER_COLUMNS =
  "id, order_code, customer_id, rider_id, status, service_area_id, fee_quote_id, pickup_address_id, dropoff_address_id, pickup_address_text, dropoff_address_text, pickup_lat, pickup_lng, dropoff_lat, dropoff_lng, package_description, package_category, package_weight_kg, delivery_fee, cod_amount, total_collectable, payment_method, customer_notes, cancellation_reason, accepted_at, picked_up_at, delivered_at, cancelled_at, created_at, updated_at";

export async function loadCustomerProfile(
  userId: string,
  metadata: { fullName?: string | null; phone?: string | null },
): Promise<CustomerProfile> {
  const existing = await supabase
    .from("dh_customer_profiles")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (existing.error) {
    throw existing.error;
  }
  if (existing.data) {
    return existing.data as CustomerProfile;
  }
  const created = await supabase
    .from("dh_customer_profiles")
    .insert({
      user_id: userId,
      full_name: metadata.fullName?.trim() || null,
      phone: metadata.phone?.trim() || null,
    })
    .select("*")
    .single();
  if (created.error) {
    throw created.error;
  }
  return created.data as CustomerProfile;
}

export async function updateCustomerProfile(
  userId: string,
  input: {
    full_name: string | null;
    phone: string | null;
    preferred_language: "en" | "bn";
  },
): Promise<CustomerProfile> {
  const { data, error } = await supabase
    .from("dh_customer_profiles")
    .update({
      full_name: input.full_name?.trim() || null,
      phone: input.phone?.trim() || null,
      preferred_language: input.preferred_language,
    })
    .eq("user_id", userId)
    .select("*")
    .single();
  if (error) {
    throw error;
  }
  return data as CustomerProfile;
}

export async function loadCustomerAddresses(
  userId: string,
): Promise<CustomerAddress[]> {
  const { data, error } = await supabase
    .from("dh_customer_addresses")
    .select(ADDRESS_COLUMNS)
    .eq("customer_id", userId)
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) {
    throw error;
  }
  return (data ?? []) as CustomerAddress[];
}

export async function loadServiceAreas(): Promise<ServiceAreaRow[]> {
  const { data, error } = await supabase
    .from("dh_service_areas")
    .select("id, name, city, center_lat, center_lng, radius_km, is_active")
    .eq("is_active", true)
    .order("name", { ascending: true });
  if (error) {
    throw error;
  }
  return (data ?? []) as ServiceAreaRow[];
}

export async function loadPricingConfig(): Promise<DhFeeConfig> {
  const { data, error } = await supabase
    .from("dh_pricing_config")
    .select(
      "id, base_fee, per_km_fee, service_fee, minimum_fee, max_distance_km, currency, is_active",
    )
    .eq("is_active", true)
    .order("id", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error || !data) {
    // Fall back to the shared default config when the pricing table has no
    // active row. The database still validates the quote breakdown on insert.
    return {
      baseFee: 30,
      perKmFee: 15,
      serviceFee: 0,
      minimumFee: 30,
      maxDistanceKm: 50,
      pricingVersion: "phase6a-v1",
    };
  }
  const row = data as PricingConfigRow;
  return {
    baseFee: Number(row.base_fee),
    perKmFee: Number(row.per_km_fee),
    serviceFee: Number(row.service_fee),
    minimumFee: Number(row.minimum_fee),
    maxDistanceKm: Number(row.max_distance_km),
    pricingVersion: row.id,
  };
}

export type AddressInput = {
  label: string;
  address_line: string;
  landmark: string | null;
  latitude: number;
  longitude: number;
  service_area_id: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  is_default: boolean;
};

export async function saveCustomerAddress(
  userId: string,
  input: AddressInput,
  addressId?: string,
): Promise<CustomerAddress> {
  if (input.is_default) {
    await supabase
      .from("dh_customer_addresses")
      .update({ is_default: false })
      .eq("customer_id", userId)
      .eq("is_default", true);
  }
  const payload = {
    label: input.label.trim(),
    address_line: input.address_line.trim(),
    landmark: input.landmark?.trim() || null,
    latitude: input.latitude,
    longitude: input.longitude,
    service_area_id: input.service_area_id,
    contact_name: input.contact_name?.trim() || null,
    contact_phone: input.contact_phone?.trim() || null,
    is_default: input.is_default,
  };
  if (addressId) {
    const { data, error } = await supabase
      .from("dh_customer_addresses")
      .update(payload)
      .eq("id", addressId)
      .eq("customer_id", userId)
      .select(ADDRESS_COLUMNS)
      .single();
    if (error) {
      throw error;
    }
    return data as CustomerAddress;
  }
  const { data, error } = await supabase
    .from("dh_customer_addresses")
    .insert({ ...payload, customer_id: userId })
    .select(ADDRESS_COLUMNS)
    .single();
  if (error) {
    throw error;
  }
  return data as CustomerAddress;
}

export async function setDefaultCustomerAddress(
  userId: string,
  addressId: string,
): Promise<void> {
  const cleared = await supabase
    .from("dh_customer_addresses")
    .update({ is_default: false })
    .eq("customer_id", userId)
    .eq("is_default", true);
  if (cleared.error) {
    throw cleared.error;
  }
  const updated = await supabase
    .from("dh_customer_addresses")
    .update({ is_default: true })
    .eq("id", addressId)
    .eq("customer_id", userId);
  if (updated.error) {
    throw updated.error;
  }
}

export async function deleteCustomerAddress(addressId: string): Promise<void> {
  const { error } = await supabase
    .from("dh_customer_addresses")
    .delete()
    .eq("id", addressId);
  if (error) {
    throw error;
  }
}

export async function loadOrders(
  userId: string,
  limit = 100,
): Promise<DhOrderRow[]> {
  const { data, error } = await supabase
    .from("dh_orders")
    .select(ORDER_COLUMNS)
    .eq("customer_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    throw error;
  }
  return (data ?? []) as DhOrderRow[];
}

export type OrderDetailBundle = {
  order: DhOrderRow;
  history: OrderHistoryRow[];
  feedback: FeedbackRow | null;
};

export async function loadOrderDetail(
  orderId: string,
): Promise<OrderDetailBundle | null> {
  const orderResult = await supabase
    .from("dh_orders")
    .select(ORDER_COLUMNS)
    .eq("id", orderId)
    .maybeSingle();
  if (orderResult.error) {
    throw orderResult.error;
  }
  if (!orderResult.data) {
    return null;
  }
  const [historyResult, feedbackResult] = await Promise.all([
    supabase
      .from("dh_order_status_history")
      .select("id, order_id, from_status, to_status, actor_role, reason, created_at")
      .eq("order_id", orderId)
      .order("created_at", { ascending: true }),
    supabase
      .from("dh_feedback")
      .select("id, order_id, customer_id, rider_id, rating, rider_rating, comment, created_at")
      .eq("order_id", orderId)
      .maybeSingle(),
  ]);
  if (historyResult.error) {
    throw historyResult.error;
  }
  if (feedbackResult.error) {
    throw feedbackResult.error;
  }
  return {
    order: orderResult.data as DhOrderRow,
    history: (historyResult.data ?? []) as OrderHistoryRow[],
    feedback: (feedbackResult.data as FeedbackRow | null) ?? null,
  };
}

export async function cancelOrder(
  orderId: string,
  reason: string | null,
): Promise<void> {
  const { error } = await supabase.rpc("dh_transition_order", {
    p_order_id: orderId,
    p_target_status: "cancelled",
    p_reason: reason?.trim() || null,
  });
  if (error) {
    throw error;
  }
}

export async function submitFeedback(input: {
  orderId: string;
  customerId: string;
  rating: number;
  riderRating: number | null;
  comment: string;
}): Promise<FeedbackRow> {
  const { data, error } = await supabase
    .from("dh_feedback")
    .insert({
      order_id: input.orderId,
      customer_id: input.customerId,
      rating: input.rating,
      rider_rating: input.riderRating,
      comment: input.comment.trim() || null,
    })
    .select(
      "id, order_id, customer_id, rider_id, rating, rider_rating, comment, created_at",
    )
    .single();
  if (error) {
    throw error;
  }
  return data as FeedbackRow;
}

export async function loadComplaints(
  userId: string,
): Promise<ComplaintRow[]> {
  const { data, error } = await supabase
    .from("dh_complaints")
    .select(
      "id, order_id, customer_id, category, description, status, resolution_note, created_at, updated_at",
    )
    .eq("customer_id", userId)
    .order("created_at", { ascending: false });
  if (error) {
    throw error;
  }
  return (data ?? []) as ComplaintRow[];
}

export async function createComplaint(input: {
  customerId: string;
  orderId: string | null;
  category: ComplaintCategory;
  description: string;
}): Promise<ComplaintRow> {
  const { data, error } = await supabase
    .from("dh_complaints")
    .insert({
      customer_id: input.customerId,
      order_id: input.orderId,
      category: input.category,
      description: input.description.trim(),
      status: "open",
    })
    .select(
      "id, order_id, customer_id, category, description, status, resolution_note, created_at, updated_at",
    )
    .single();
  if (error) {
    throw error;
  }
  return data as ComplaintRow;
}

export function validateOrderInput(input: {
  pickupAddress: CustomerAddress;
  dropoffAddress: CustomerAddress;
  packageDescription: string;
  packageCategory: PlaceOrderInput["packageCategory"];
  packageWeightKg: number | null;
  codAmount: number;
  notes?: string;
  distanceKm: number;
  pricing: PlaceOrderInput["pricing"];
  serviceAreaId: string | null;
}): DhValidationResult {
  if (!input.serviceAreaId) {
    return {
      ok: false,
      code: DH_ERROR_CODES.INVALID_ORDER_DRAFT,
      message:
        "Drop-off is outside the active delivery area. Choose another address.",
    };
  }
  if (input.pickupAddress.id === input.dropoffAddress.id) {
    return {
      ok: false,
      code: DH_ERROR_CODES.INVALID_ORDER_DRAFT,
      message: "Pickup and drop-off must be different addresses.",
    };
  }
  if (!Number.isFinite(input.codAmount) || input.codAmount < 0) {
    return {
      ok: false,
      code: DH_ERROR_CODES.INVALID_AMOUNT,
      message: "Cash on delivery amount must be 0 or more.",
    };
  }
  if (input.codAmount > MAX_COD_AMOUNT) {
    return {
      ok: false,
      code: DH_ERROR_CODES.INVALID_AMOUNT,
      message: `Cash on delivery can be up to \u09F3${MAX_COD_AMOUNT.toLocaleString("en-US")}.`,
    };
  }
  if (input.notes && input.notes.trim().length > 1000) {
    return {
      ok: false,
      code: DH_ERROR_CODES.INVALID_ORDER_DRAFT,
      message: "Notes must be 1,000 characters or fewer.",
    };
  }
  const breakdown = calculateDeliveryFee(
    { distanceKm: input.distanceKm },
    input.pricing,
  );
  return validateOrderDraft({
    pickupAddressText: input.pickupAddress.address_line,
    dropoffAddressText: input.dropoffAddress.address_line,
    packageDescription: input.packageDescription,
    deliveryFee: breakdown.totalFee,
    codAmount: input.codAmount,
    packageWeightKg: input.packageWeightKg,
  });
}

function formatAddressText(address: CustomerAddress): string {
  const landmark = address.landmark?.trim();
  return landmark
    ? `${address.address_line.trim()} (${landmark})`
    : address.address_line.trim();
}

export async function placeDeliveryOrder(
  input: PlaceOrderInput,
): Promise<DhOrderRow> {
  const breakdown = calculateDeliveryFee(
    { distanceKm: input.distanceKm },
    input.pricing,
  );
  let distanceFee = breakdown.distanceFee;
  let totalFee = breakdown.totalFee;
  const rawTotal = roundBdt(
    breakdown.baseFee + distanceFee + breakdown.serviceFee - breakdown.discountAmount,
  );
  if (roundBdt(totalFee) !== rawTotal) {
    // minimumFee can lift the total above base + distance when configured
    // differently; fold the top-up into distance fee so the DB constraint
    // (total = base + distance + service - discount) still holds.
    distanceFee = roundBdt(distanceFee + (totalFee - rawTotal));
    totalFee = roundBdt(
      breakdown.baseFee + distanceFee + breakdown.serviceFee - breakdown.discountAmount,
    );
  }
  const roundedDistance = Math.round(breakdown.distanceKm * 100) / 100;
  const codAmount = roundBdt(input.codAmount);
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  const quoteResult = await supabase
    .from("dh_fee_quotes")
    .insert({
      customer_id: input.customerId,
      pickup_address_id: input.pickupAddress.id,
      dropoff_address_id: input.dropoffAddress.id,
      pickup_lat: input.pickupAddress.latitude,
      pickup_lng: input.pickupAddress.longitude,
      dropoff_lat: input.dropoffAddress.latitude,
      dropoff_lng: input.dropoffAddress.longitude,
      distance_km: roundedDistance,
      base_fee: breakdown.baseFee,
      distance_fee: distanceFee,
      service_fee: breakdown.serviceFee,
      discount_amount: breakdown.discountAmount,
      total_fee: totalFee,
      currency: "BDT",
      pricing_version: input.pricing.pricingVersion,
      status: "active",
      expires_at: expiresAt,
    })
    .select("id, total_fee")
    .single();
  if (quoteResult.error) {
    throw quoteResult.error;
  }
  const quote = quoteResult.data as { id: string; total_fee: number };

  const orderResult = await supabase
    .from("dh_orders")
    .insert({
      customer_id: input.customerId,
      status: "pending",
      service_area_id: input.serviceAreaId,
      fee_quote_id: quote.id,
      pickup_address_id: input.pickupAddress.id,
      dropoff_address_id: input.dropoffAddress.id,
      pickup_address_text: formatAddressText(input.pickupAddress),
      dropoff_address_text: formatAddressText(input.dropoffAddress),
      pickup_lat: input.pickupAddress.latitude,
      pickup_lng: input.pickupAddress.longitude,
      dropoff_lat: input.dropoffAddress.latitude,
      dropoff_lng: input.dropoffAddress.longitude,
      package_description: input.packageDescription.trim(),
      package_category: input.packageCategory,
      package_weight_kg: input.packageWeightKg,
      delivery_fee: Number(quote.total_fee),
      cod_amount: codAmount,
      total_collectable: roundBdt(Number(quote.total_fee) + codAmount),
      payment_method: "cod",
      customer_notes: input.customerNotes.trim() || null,
    })
    .select(ORDER_COLUMNS)
    .single();
  if (orderResult.error) {
    throw orderResult.error;
  }
  return orderResult.data as DhOrderRow;
}

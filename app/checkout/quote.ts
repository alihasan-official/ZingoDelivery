"use server";

import { requireUser } from "@/lib/auth/require-user";
import { parseOrderItems, roundMoney } from "@/lib/checkout/items";
import type { QuoteOrderResult } from "@/lib/checkout/quote";
import { getDrivingDistanceKm } from "@/lib/delivery/osrm";
import { isUuid } from "@/lib/forms/parse";

type PromoPreview = {
  ok: boolean;
  code?: string;
  discount?: number;
  error?: string;
};

function parsePromoPreview(value: unknown): PromoPreview | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  if (typeof record.ok !== "boolean") {
    return null;
  }
  return {
    ok: record.ok,
    code: typeof record.code === "string" ? record.code : undefined,
    discount:
      typeof record.discount === "number" && Number.isFinite(record.discount)
        ? record.discount
        : undefined,
    error: typeof record.error === "string" ? record.error : undefined,
  };
}

/**
 * Read-only server quote for checkout. Uses the same live product prices,
 * promo rules, zone fee formula and server-side OSRM driving distance (with
 * the Haversine road-factor fallback) as order placement, so the customer
 * sees the exact cash total before placing the order.
 */
export async function quoteOrder(input: {
  zoneId: string;
  lat: number;
  lng: number;
  items: string;
  promoCode?: string;
}): Promise<QuoteOrderResult> {
  const { supabase } = await requireUser();
  const { zoneId, lat, lng, items: itemsRaw } = input;
  const promoCode = (input.promoCode ?? "").trim().toUpperCase();

  if (!isUuid(zoneId)) {
    return { ok: false, error: "Choose a delivery zone." };
  }

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return { ok: false, error: "Pin your delivery location on the map." };
  }

  const items = parseOrderItems(itemsRaw);
  if (!items) {
    return {
      ok: false,
      error: "Your cart is empty or contains invalid quantities.",
    };
  }

  const { data: zone, error: zoneError } = await supabase
    .from("zones")
    .select(
      "id, is_open, hub_lat, hub_lng, base_fee, per_km_rate, free_delivery_min",
    )
    .eq("id", zoneId)
    .maybeSingle();

  if (zoneError) {
    return {
      ok: false,
      error: "Could not calculate delivery right now. Please try again.",
    };
  }

  if (!zone || !zone.is_open) {
    return {
      ok: false,
      error: "That delivery zone is closed. Choose another open zone.",
    };
  }

  const productIds = items.map((item) => item.product_id);
  const { data: productRows, error: productsError } = await supabase
    .from("public_products_view")
    .select("id, selling_price, available_stock, merchant_id")
    .in("id", productIds);

  if (productsError) {
    return {
      ok: false,
      error: "Could not check product prices right now. Please try again.",
    };
  }

  const byId = new Map(
    (productRows ?? []).map((product) => [product.id, product]),
  );

  let subtotal = 0;
  let merchantIds = new Set<string>();
  let hasPlatformItem = false;
  for (const item of items) {
    const product = byId.get(item.product_id);
    if (!product) {
      return {
        ok: false,
        error: "Some items are no longer available. Update your cart and try again.",
      };
    }
    const availableStock = Math.max(
      0,
      Math.floor(Number(product.available_stock)),
    );
    if (availableStock < item.quantity) {
      return {
        ok: false,
        error:
          "Some items do not have enough stock. Update your cart and try again.",
      };
    }
    if (product.merchant_id) {
      merchantIds.add(product.merchant_id);
    } else {
      hasPlatformItem = true;
    }
    subtotal += Number(product.selling_price) * item.quantity;
  }

  if (merchantIds.size > 1 || (merchantIds.size === 1 && hasPlatformItem)) {
    return {
      ok: false,
      error:
        "Please order from one merchant at a time (or separate merchant items from platform items).",
    };
  }

  subtotal = roundMoney(subtotal);
  if (subtotal <= 0) {
    return {
      ok: false,
      error: "Your cart total is invalid. Update your cart and try again.",
    };
  }

  const merchantId = merchantIds.size === 1 ? [...merchantIds][0] : null;
  let discount = 0;
  let appliedPromo: string | null = null;
  let promoMessage: string | null = null;

  if (promoCode) {
    const { data: previewData, error: previewError } = await supabase.rpc(
      "preview_promo",
      {
        p_code: promoCode,
        p_subtotal: subtotal,
        p_merchant_id: merchantId,
      },
    );
    const preview = previewError ? null : parsePromoPreview(previewData);
    if (previewError) {
      promoMessage = "Promo codes are unavailable right now. Try again.";
    } else if (!preview) {
      promoMessage = "That promo code could not be checked.";
    } else if (!preview.ok) {
      promoMessage = preview.error ?? "That promo code is not valid.";
    } else {
      discount = roundMoney(Math.min(subtotal, preview.discount ?? 0));
      appliedPromo = preview.code ?? promoCode;
    }
  }

  const distance = await getDrivingDistanceKm(
    Number(zone.hub_lat),
    Number(zone.hub_lng),
    lat,
    lng,
  );

  const freeThreshold =
    zone.free_delivery_min === null ? null : Number(zone.free_delivery_min);
  const freeDelivery = freeThreshold !== null && subtotal >= freeThreshold;
  const baseFee = roundMoney(Number(zone.base_fee));
  const surcharge = roundMoney(distance.distanceKm * Number(zone.per_km_rate));
  const deliveryFee = freeDelivery ? 0 : roundMoney(baseFee + surcharge);
  const total = roundMoney(subtotal - discount + deliveryFee);

  return {
    ok: true,
    quote: {
      subtotal,
      discount,
      deliveryFee,
      total,
      distanceKm: distance.distanceKm,
      distanceMethod: distance.method,
      freeDelivery: freeDelivery && deliveryFee === 0,
      promoCode: appliedPromo,
      promoMessage,
    },
  };
}

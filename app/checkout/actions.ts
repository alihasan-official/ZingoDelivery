"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireUser } from "@/lib/auth/require-user";
import { parseOrderItems } from "@/lib/checkout/items";
import { getDrivingDistanceKm } from "@/lib/delivery/osrm";
import { isUuid, readDecimal, readString } from "@/lib/forms/parse";
import type { FormState } from "@/lib/forms/types";
import { friendlyDbError } from "@/lib/supabase/errors";
import { normalizeBdPhone } from "@/lib/validation/phone";
import type { Json } from "@/types/database";

function orderErrorMessage(message: string | undefined): string {
  if (!message) {
    return "The order could not be placed. Please try again.";
  }

  if (/active customer profile|authentication required/i.test(message)) {
    return "Your session expired. Log in again and retry checkout.";
  }

  if (/zone is currently closed/i.test(message)) {
    return "That delivery zone just closed. Pick another open zone.";
  }

  if (/insufficient stock/i.test(message)) {
    return `${message}. Update your cart and try again.`;
  }

  if (/not available/i.test(message)) {
    return `${message}. It may have gone out of stock — refresh your cart.`;
  }

  if (/minimum order/i.test(message)) {
    return message;
  }

  return message.length <= 180
    ? message
    : "The order could not be placed. Please try again.";
}

function readOrderId(result: Json): string | null {
  if (typeof result !== "object" || result === null || Array.isArray(result)) {
    return null;
  }

  const value = result.order_id;
  return typeof value === "string" && isUuid(value) ? value : null;
}

export async function placeOrder(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireUser();

  const customerName = readString(formData, "customer_name");
  const phoneInput = readString(formData, "customer_phone");
  const address = readString(formData, "delivery_address");
  const deliveryNote = readString(formData, "delivery_note");
  const promoInput = readString(formData, "promo_code").toUpperCase();
  const zoneId = readString(formData, "zone_id");
  const items = parseOrderItems(readString(formData, "items"));

  if (customerName.length < 2 || customerName.length > 120) {
    return { error: "Enter the recipient's full name.", success: null };
  }

  const phone = normalizeBdPhone(phoneInput);
  if (!phone) {
    return {
      error: "Enter a valid Bangladeshi mobile number (e.g. 01712345678).",
      success: null,
    };
  }

  if (address.length < 5 || address.length > 500) {
    return {
      error: "Enter a delivery address between 5 and 500 characters.",
      success: null,
    };
  }

  if (deliveryNote.length > 300) {
    return {
      error: "Keep the delivery note under 300 characters.",
      success: null,
    };
  }

  if (!isUuid(zoneId)) {
    return { error: "Choose a delivery zone.", success: null };
  }

  if (!items) {
    return {
      error: "Your cart is empty or contains invalid quantities.",
      success: null,
    };
  }

  if (promoInput) {
    const productIds = items.map((item) => item.product_id);
    const { data: productRows, error: productsError } = await supabase
      .from("public_products_view")
      .select("id, selling_price, merchant_id")
      .in("id", productIds);

    if (productsError || !productRows) {
      return {
        error: "Could not validate the promo code right now. Try again.",
        success: null,
      };
    }

    const byId = new Map(productRows.map((row) => [row.id, row]));
    let subtotal = 0;
    const merchants = new Set<string>();
    let hasPlatform = false;
    for (const item of items) {
      const row = byId.get(item.product_id);
      if (!row) {
        return {
          error: "Some items are no longer available. Update your cart and try again.",
          success: null,
        };
      }
      subtotal += Number(row.selling_price) * item.quantity;
      if (row.merchant_id) {
        merchants.add(row.merchant_id);
      } else {
        hasPlatform = true;
      }
    }

    if (merchants.size > 1 || (merchants.size === 1 && hasPlatform)) {
      return {
        error: "Order from one merchant at a time to use a promo code.",
        success: null,
      };
    }

    const merchantId = merchants.size === 1 ? [...merchants][0] : null;
    const { data: preview, error: previewError } = await supabase.rpc(
      "preview_promo",
      {
        p_code: promoInput,
        p_subtotal: subtotal,
        p_merchant_id: merchantId,
      },
    );

    const previewRecord =
      preview && typeof preview === "object" && !Array.isArray(preview)
        ? preview
        : null;
    const previewOk = previewRecord?.ok === true;
    if (previewError || !previewOk) {
      const message =
        previewError
          ? "Promo codes are unavailable right now. Try again."
          : typeof previewRecord?.error === "string"
            ? previewRecord.error
            : "That promo code is not valid.";
      return { error: message, success: null };
    }
  }

  const latRaw = readString(formData, "delivery_lat");
  const lngRaw = readString(formData, "delivery_lng");
  const hasLat = latRaw !== "";
  const hasLng = lngRaw !== "";

  if (hasLat !== hasLng) {
    return {
      error: "Pin your delivery point on the map, or clear the location.",
      success: null,
    };
  }

  let deliveryLat: number | null = null;
  let deliveryLng: number | null = null;

  if (hasLat && hasLng) {
    deliveryLat = readDecimal(formData, "delivery_lat");
    deliveryLng = readDecimal(formData, "delivery_lng");

    if (
      deliveryLat === null ||
      deliveryLng === null ||
      deliveryLat < -90 ||
      deliveryLat > 90 ||
      deliveryLng < -180 ||
      deliveryLng > 180
    ) {
      return {
        error: "The pinned delivery location is invalid. Tap the map again.",
        success: null,
      };
    }
  }

  const { data: zone, error: zoneError } = await supabase
    .from("zones")
    .select("id, is_open, hub_lat, hub_lng")
    .eq("id", zoneId)
    .maybeSingle();

  if (zoneError) {
    return { error: friendlyDbError(zoneError), success: null };
  }

  if (!zone || !zone.is_open) {
    return {
      error: "That delivery zone is closed. Choose another open zone.",
      success: null,
    };
  }

  let distanceKm = 0;
  let distanceMethod: "osrm" | "haversine" = "osrm";

  if (deliveryLat !== null && deliveryLng !== null) {
    const distance = await getDrivingDistanceKm(
      Number(zone.hub_lat),
      Number(zone.hub_lng),
      deliveryLat,
      deliveryLng,
    );

    distanceKm = distance.distanceKm;
    distanceMethod = distance.method;
  }

  const { data: result, error } = await supabase.rpc("place_cod_order", {
    p_customer_name: customerName,
    p_customer_phone: phone,
    p_zone_id: zoneId,
    p_delivery_address: address,
    p_items: items,
    p_delivery_lat: deliveryLat,
    p_delivery_lng: deliveryLng,
    p_distance_km: distanceKm,
    p_distance_method: distanceMethod,
  });

  if (error) {
    return { error: orderErrorMessage(error.message), success: null };
  }

  const orderId = readOrderId(result);

  if (!orderId) {
    return {
      error: "The order was placed but we could not open it. Check My Orders.",
      success: null,
    };
  }

  let promoApplied = true;
  if (promoInput) {
    const { error: promoError } = await supabase.rpc("apply_order_promo", {
      p_order_id: orderId,
      p_code: promoInput,
    });
    promoApplied = !promoError;
  }

  let noteSaved = true;
  if (deliveryNote.length > 0) {
    // The note is attached after the stock/COD transaction so a missing
    // migration never blocks a paid-for order from being placed.
    const { error: noteError } = await supabase.rpc(
      "attach_order_delivery_note",
      {
        p_order_id: orderId,
        p_note: deliveryNote,
      },
    );
    noteSaved = !noteError;
  }

  revalidatePath("/");
  revalidatePath("/orders");
  revalidatePath("/admin");

  redirect(
    `/orders/${orderId}?placed=1${noteSaved ? "" : "&note=failed"}${promoApplied ? "" : "&promo=failed"}`,
  );
}

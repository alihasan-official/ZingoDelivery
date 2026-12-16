"use server";

import { revalidatePath } from "next/cache";

import { requireMerchant } from "@/lib/auth/require-merchant";
import {
  isUuid,
  readInteger,
  readOptionalString,
  readString,
} from "@/lib/forms/parse";
import type { FormState } from "@/lib/forms/types";

function slugError(message: string | undefined, fallback: string): string {
  if (!message) return fallback;
  if (/not found for your store/i.test(message)) {
    return "That order is no longer available for your store.";
  }
  if (/store is not active/i.test(message)) {
    return "Your store is not active yet. Contact the Zingo admin team.";
  }
  if (/only pending orders/i.test(message)) {
    return "This order was already handled. Refresh the page.";
  }
  if (/illegal status transition/i.test(message)) {
    return "This order moved to another step. Refresh the page.";
  }
  if (/not allowed to cancel/i.test(message)) {
    return "This order can no longer be cancelled by the store.";
  }
  if (/preparation time/i.test(message)) {
    return "Preparation time must be between 0 and 240 minutes.";
  }
  if (/reason/i.test(message)) {
    return "Give a short rejection reason (3–300 characters).";
  }
  return message.length <= 180 ? message : fallback;
}

function revalidateOrder(orderId: string) {
  revalidatePath("/merchant");
  revalidatePath("/merchant/orders");
  revalidatePath(`/merchant/orders/${orderId}`);
  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${orderId}`);
}

export async function acceptMerchantOrder(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireMerchant();
  const orderId = readString(formData, "order_id");
  const prepMinutes = readInteger(formData, "prep_minutes");
  const note = readOptionalString(formData, "note");

  if (!isUuid(orderId)) {
    return { error: "Invalid order.", success: null };
  }
  if (prepMinutes === null || prepMinutes < 0 || prepMinutes > 240) {
    return { error: "Preparation time must be between 0 and 240 minutes.", success: null };
  }
  if (note && note.length > 300) {
    return { error: "Keep the kitchen note under 300 characters.", success: null };
  }

  const { error } = await supabase.rpc("merchant_accept_order", {
    p_order_id: orderId,
    p_prep_minutes: prepMinutes,
    p_note: note,
  });

  if (error) {
    return { error: slugError(error.message, "The order could not be accepted."), success: null };
  }

  revalidateOrder(orderId);
  return { error: null, success: "Order accepted and sent to preparation." };
}

export async function advanceMerchantOrder(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireMerchant();
  const orderId = readString(formData, "order_id");
  const toStatus = readString(formData, "to_status");

  if (!isUuid(orderId)) {
    return { error: "Invalid order.", success: null };
  }
  if (toStatus !== "preparing" && toStatus !== "ready_for_pickup") {
    return { error: "Invalid order step.", success: null };
  }

  const { error } = await supabase.rpc("set_order_status", {
    p_order_id: orderId,
    p_to_status: toStatus,
  });

  if (error) {
    return { error: slugError(error.message, "The order status could not be updated."), success: null };
  }

  revalidateOrder(orderId);
  revalidatePath("/rider");
  return {
    error: null,
    success:
      toStatus === "ready_for_pickup"
        ? "Marked ready for pickup. Riders can now be assigned."
        : "Order is now being prepared.",
  };
}

export async function rejectMerchantOrder(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireMerchant();
  const orderId = readString(formData, "order_id");
  const reason = readString(formData, "reason");

  if (!isUuid(orderId)) {
    return { error: "Invalid order.", success: null };
  }
  if (reason.length < 3 || reason.length > 300) {
    return { error: "Give a rejection reason (3–300 characters).", success: null };
  }

  const { error } = await supabase.rpc("cancel_order_and_release_stock", {
    p_order_id: orderId,
    p_reason: reason,
  });

  if (error) {
    return { error: slugError(error.message, "The order could not be rejected."), success: null };
  }

  revalidateOrder(orderId);
  return { error: null, success: "Order rejected and stock released." };
}

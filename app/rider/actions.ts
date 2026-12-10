"use server";

import { revalidatePath } from "next/cache";

import { requireRider } from "@/lib/auth/require-rider";
import { isUuid, readDecimal, readString } from "@/lib/forms/parse";
import type { FormState } from "@/lib/forms/types";
import type { Json } from "@/types/database";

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

function revalidateOrder(orderId: string) {
  revalidatePath("/rider");
  revalidatePath(`/rider/orders/${orderId}`);
  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath("/admin/cod");
  revalidatePath("/admin");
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

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireUser } from "@/lib/auth/require-user";
import { isUuid, readString } from "@/lib/forms/parse";
import type { FormState } from "@/lib/forms/types";
import type { Json } from "@/types/database";

function cancelled(result: Json): boolean {
  return (
    typeof result === "object" &&
    result !== null &&
    !Array.isArray(result) &&
    result.status === "cancelled"
  );
}

function cancelErrorMessage(message: string | undefined): string {
  if (!message) {
    return "The order could not be cancelled. Please try again.";
  }

  if (/not allowed to cancel/i.test(message)) {
    return "This order can no longer be cancelled online. Contact support.";
  }

  if (/authentication required/i.test(message)) {
    return "Your session expired. Log in again and retry.";
  }

  if (/cancellation reason is required/i.test(message)) {
    return "Add a reason before cancelling.";
  }

  return message.length <= 180
    ? message
    : "The order could not be cancelled. Please try again.";
}

export async function cancelOrder(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireUser();
  const orderId = readString(formData, "order_id");
  const reason = readString(formData, "reason");

  if (!isUuid(orderId)) {
    return { error: "Invalid order.", success: null };
  }

  if (reason.length < 3 || reason.length > 300) {
    return {
      error: "Give a short reason (3–300 characters) for cancelling.",
      success: null,
    };
  }

  const { data, error } = await supabase.rpc(
    "cancel_order_and_release_stock",
    {
      p_order_id: orderId,
      p_reason: reason,
    },
  );

  if (error) {
    return { error: cancelErrorMessage(error.message), success: null };
  }

  if (!cancelled(data)) {
    return {
      error: "The cancellation did not complete. Refresh and try again.",
      success: null,
    };
  }

  revalidatePath("/orders");
  revalidatePath(`/orders/${orderId}`);
  revalidatePath("/admin");
  redirect(`/orders/${orderId}?cancelled=1`);
}

export async function requestReturn(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, user } = await requireUser();
  const orderId = readString(formData, "order_id");
  const reason = readString(formData, "reason");

  if (!isUuid(orderId)) {
    return { error: "Invalid order.", success: null };
  }

  if (reason.length < 5 || reason.length > 500) {
    return {
      error: "Describe the issue in 5–500 characters.",
      success: null,
    };
  }

  const { data: order, error: orderError } = await supabase
    .from("orders")
    .select("id, status")
    .eq("id", orderId)
    .eq("customer_id", user.id)
    .maybeSingle();

  if (orderError) {
    return {
      error: "The return request could not be checked. Please try again.",
      success: null,
    };
  }

  if (!order) {
    return {
      error: "That order was not found on your account.",
      success: null,
    };
  }

  if (order.status !== "delivered") {
    return {
      error: "Returns can only be requested after an order is delivered.",
      success: null,
    };
  }

  const { data: existing, error: existingError } = await supabase
    .from("returns_refunds")
    .select("id, status")
    .eq("order_id", orderId)
    .eq("type", "return")
    .in("status", ["requested", "approved"])
    .limit(1)
    .maybeSingle();

  if (existingError) {
    return {
      error: "The return request could not be checked. Please try again.",
      success: null,
    };
  }

  if (existing) {
    return {
      error: "A return request is already open for this order.",
      success: null,
    };
  }

  const { error: insertError } = await supabase.from("returns_refunds").insert({
    order_id: orderId,
    customer_id: user.id,
    type: "return",
    reason,
    status: "requested",
    refund_amount: 0,
  });

  if (insertError) {
    return {
      error: "The return request could not be saved. Please try again.",
      success: null,
    };
  }

  revalidatePath("/orders");
  revalidatePath(`/orders/${orderId}`);

  return {
    error: null,
    success: "Return requested. Our team will review it within 24 hours.",
  };
}

export async function submitReview(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, user } = await requireUser();
  const orderId = readString(formData, "order_id");
  const overallRaw = readString(formData, "overall_rating");
  const riderRaw = readString(formData, "rider_rating");
  const comment = readString(formData, "comment");

  if (!isUuid(orderId)) {
    return { error: "Invalid order.", success: null };
  }

  const overall = Number(overallRaw);
  if (!Number.isInteger(overall) || overall < 1 || overall > 5) {
    return { error: "Choose an overall rating from 1 to 5 stars.", success: null };
  }

  let riderRating: number | null = null;
  if (riderRaw !== "") {
    const parsed = Number(riderRaw);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 5) {
      return { error: "Rider rating must be 1 to 5 stars, or leave it blank.", success: null };
    }
    riderRating = parsed;
  }

  if (comment.length > 500) {
    return { error: "Comment is too long (500 characters max).", success: null };
  }

  const { data: order, error: orderError } = await supabase
    .from("orders")
    .select("id, status")
    .eq("id", orderId)
    .eq("customer_id", user.id)
    .maybeSingle();

  if (orderError || !order) {
    return { error: "That order was not found on your account.", success: null };
  }

  if (order.status !== "delivered") {
    return { error: "You can rate this order once it is delivered.", success: null };
  }

  const { error: insertError } = await supabase.from("order_reviews").insert({
    order_id: orderId,
    customer_id: user.id,
    overall_rating: overall,
    rider_rating: riderRating,
    comment: comment.length > 0 ? comment : null,
  });

  if (insertError) {
    if (/duplicate|unique/i.test(insertError.message)) {
      return { error: "You already rated this order. Thank you!", success: null };
    }
    return {
      error: "Your rating could not be saved yet. Please try again shortly.",
      success: null,
    };
  }

  revalidatePath(`/orders/${orderId}`);

  return { error: null, success: "Thank you! Your rating was saved." };
}

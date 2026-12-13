"use server";

import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/auth/require-admin";
import {
  isUuid,
  readDecimal,
  readOptionalString,
  readString,
} from "@/lib/forms/parse";
import type { FormState } from "@/lib/forms/types";
import {
  FULFILLMENT_LABEL,
  NEXT_FULFILLMENT_STATUS,
} from "@/lib/orders/fulfillment";
import { sendPushToUsers } from "@/lib/push/send";
import { friendlyDbError } from "@/lib/supabase/errors";
import type { OrderStatus } from "@/types/database";

function orderIdFrom(formData: FormData): string | null {
  const id = readString(formData, "order_id");
  return isUuid(id) ? id : null;
}

function revalidateOrder(orderId: string) {
  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath("/admin");
  revalidatePath("/admin/cod");
  revalidatePath("/rider");
}

type AdminSupabase = Awaited<ReturnType<typeof requireAdmin>>["supabase"];

/**
 * Best-effort push: only an already-assigned rider is notified here.
 * Unassigned ready orders are announced by the auto-dispatch engine
 * (migrations 019/021): as a trip push when grouped, or a one-time legacy
 * pool push when left single — immediately in quiet zones, otherwise once
 * the batching window passes — so riders are not spammed with orders that
 * are about to be batched.
 */
async function notifyOrderReady(
  supabase: AdminSupabase,
  orderId: string,
): Promise<void> {
  const { data: order } = await supabase
    .from("orders")
    .select("order_number, rider_id")
    .eq("id", orderId)
    .maybeSingle();

  if (!order?.rider_id) {
    return;
  }

  await sendPushToUsers(supabase, [order.rider_id], {
    title: "Order ready for pickup",
    body: `Order ${order.order_number} is packed and waiting. Open Zingo to see pickup stops.`,
    url: `/rider/orders/${orderId}`,
    tag: `order-${orderId}`,
  });
}

async function transitionOrder(
  orderId: string,
  from: OrderStatus[],
  to:
    | "confirmed"
    | "preparing"
    | "ready_for_pickup"
    | "out_for_delivery"
    | "delivered",
): Promise<FormState> {
  const { supabase } = await requireAdmin();

  const { data: order, error } = await supabase
    .from("orders")
    .select("id, status")
    .eq("id", orderId)
    .maybeSingle();

  if (error) {
    return { error: friendlyDbError(error), success: null };
  }

  if (!order) {
    return { error: "Order not found.", success: null };
  }

  if (!from.includes(order.status)) {
    return {
      error: "This order has already moved past that step. Refresh to retry.",
      success: null,
    };
  }

  // Single canonical status transition: the RPC enforces the legal
  // transition graph and fires the status-event/notification side effects.
  const { data: updated, error: rpcError } = await supabase.rpc("set_order_status", {
    p_order_id: orderId,
    p_to_status: to,
  });

  if (rpcError) {
    return { error: friendlyDbError(rpcError), success: null };
  }
  if (!updated) {
    return { error: "Order status update failed.", success: null };
  }

  revalidateOrder(orderId);
  return { error: null, success: "Order status updated." };
}

export async function confirmOrder(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const orderId = orderIdFrom(formData);
  if (!orderId) {
    return { error: "Invalid order.", success: null };
  }

  return transitionOrder(orderId, ["pending"], "confirmed");
}

export async function startPreparing(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const orderId = orderIdFrom(formData);
  if (!orderId) {
    return { error: "Invalid order.", success: null };
  }

  return transitionOrder(orderId, ["confirmed"], "preparing");
}

export async function markReadyForPickup(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireAdmin();
  const orderId = orderIdFrom(formData);

  if (!orderId) {
    return { error: "Invalid order.", success: null };
  }

  const { data: tasks, error: tasksError } = await supabase
    .from("fulfillment_tasks")
    .select("status")
    .eq("order_id", orderId);

  if (tasksError) {
    return { error: friendlyDbError(tasksError), success: null };
  }

  if ((tasks ?? []).length === 0) {
    return {
      error: "This order has no fulfillment tasks to pack.",
      success: null,
    };
  }

  if ((tasks ?? []).some((task) => task.status !== "packed")) {
    return {
      error: "Every fulfillment task must be packed first.",
      success: null,
    };
  }

  const result = await transitionOrder(
    orderId,
    ["confirmed", "preparing"],
    "ready_for_pickup",
  );

  if (!result.error) {
    await notifyOrderReady(supabase, orderId);
  }

  return result;
}

export async function advanceTask(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireAdmin();
  const taskId = readString(formData, "task_id");

  if (!isUuid(taskId)) {
    return { error: "Invalid fulfillment task.", success: null };
  }

  const { data: task, error } = await supabase
    .from("fulfillment_tasks")
    .select("id, order_id, status")
    .eq("id", taskId)
    .maybeSingle();

  if (error) {
    return { error: friendlyDbError(error), success: null };
  }

  if (!task) {
    return { error: "Fulfillment task not found.", success: null };
  }

  const next = NEXT_FULFILLMENT_STATUS[task.status];

  if (!next) {
    return { error: "This task is already packed.", success: null };
  }

  const { data: updatedRows, error: updateError } = await supabase
    .from("fulfillment_tasks")
    .update({ status: next })
    .eq("id", taskId)
    .eq("status", task.status)
    .select("id");

  if (updateError) {
    return { error: friendlyDbError(updateError), success: null };
  }

  if (!updatedRows || updatedRows.length === 0) {
    return {
      error: "This task has already moved. Refresh to see the latest status.",
      success: null,
    };
  }

  const { data: remaining, error: remainingError } = await supabase
    .from("fulfillment_tasks")
    .select("status")
    .eq("order_id", task.order_id);

  if (!remainingError && (remaining ?? []).length > 0) {
    const allPacked = remaining.every((row) => row.status === "packed");

    if (allPacked) {
      // Same canonical transition RPC as transitionOrder.
      const { data: readyOrder } = await supabase
        .from("orders")
        .select("id, status")
        .eq("id", task.order_id)
        .maybeSingle();

      if (readyOrder && ["confirmed", "preparing"].includes(readyOrder.status)) {
        const { data: setResult, error: setError } = await supabase.rpc("set_order_status", {
          p_order_id: task.order_id,
          p_to_status: "ready_for_pickup",
        });

        if (!setError && setResult) {
          await notifyOrderReady(supabase, task.order_id);
        }
      } else if (readyOrder) {
        await notifyOrderReady(supabase, task.order_id);
      }
    }
  }

  revalidateOrder(task.order_id);
  return {
    error: null,
    success: `Task moved to ${FULFILLMENT_LABEL[next]}.`,
  };
}

export async function saveOrderCosts(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireAdmin();
  const orderId = orderIdFrom(formData);

  if (!orderId) {
    return { error: "Invalid order.", success: null };
  }

  const packaging = readDecimal(formData, "packaging_cost");
  const riderCost = readDecimal(formData, "rider_cost");

  if (
    packaging === null ||
    packaging < 0 ||
    packaging > 100_000 ||
    riderCost === null ||
    riderCost < 0 ||
    riderCost > 100_000
  ) {
    return {
      error: "Packaging and rider costs must be amounts between ৳0 and ৳100,000.",
      success: null,
    };
  }

  const { error } = await supabase
    .from("orders")
    .update({ packaging_cost: packaging, rider_cost: riderCost })
    .eq("id", orderId);

  if (error) {
    return { error: friendlyDbError(error), success: null };
  }

  revalidateOrder(orderId);
  return { error: null, success: "Costs saved." };
}

export async function assignRider(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireAdmin();
  const orderId = orderIdFrom(formData);
  const riderId = readOptionalString(formData, "rider_id");

  if (!orderId) {
    return { error: "Invalid order.", success: null };
  }

  if (riderId && !isUuid(riderId)) {
    return { error: "Choose a valid rider.", success: null };
  }

  const { data: order, error: orderError } = await supabase
    .from("orders")
    .select("id, status, order_number, trip_id")
    .eq("id", orderId)
    .maybeSingle();

  if (orderError) {
    return { error: friendlyDbError(orderError), success: null };
  }

  if (!order) {
    return { error: "Order not found.", success: null };
  }

  if (order.trip_id) {
    return {
      error:
        "This order is part of a delivery trip. Cancel the trip on Trip dispatch first, then assign it singly.",
      success: null,
    };
  }

  if (order.status !== "ready_for_pickup") {
    return {
      error: "Assign a rider once the order is ready for pickup.",
      success: null,
    };
  }

  if (riderId) {
    const { data: rider, error: riderError } = await supabase
      .from("profiles")
      .select("id, role, is_active")
      .eq("id", riderId)
      .maybeSingle();

    if (riderError) {
      return { error: friendlyDbError(riderError), success: null };
    }

    if (!rider || rider.role !== "rider" || !rider.is_active) {
      return {
        error: "That account is not an active rider.",
        success: null,
      };
    }
  }

  const { data: updatedRows, error } = await supabase
    .from("orders")
    .update({ rider_id: riderId })
    .eq("id", orderId)
    .eq("status", "ready_for_pickup")
    .is("trip_id", null)
    .select("id");

  if (error) {
    return { error: friendlyDbError(error), success: null };
  }

  if (!updatedRows || updatedRows.length === 0) {
    return {
      error:
        "This order has changed since you opened it (status moved or it joined a trip). Refresh and try again.",
      success: null,
    };
  }

  if (riderId) {
    await sendPushToUsers(supabase, [riderId], {
      title: "New delivery assigned",
      body: `Order ${order.order_number} was assigned to you and is ready for pickup.`,
      url: `/rider/orders/${orderId}`,
      tag: `order-${orderId}`,
    });
  }

  revalidateOrder(orderId);
  return {
    error: null,
    success: riderId ? "Rider assigned." : "Rider unassigned.",
  };
}

function cancelErrorMessage(message: string | undefined): string {
  if (!message) {
    return "The order could not be cancelled. Please try again.";
  }

  if (/not allowed to cancel/i.test(message)) {
    return "This order can no longer be cancelled.";
  }

  return message.length <= 180 ? message : "The order could not be cancelled.";
}

export async function cancelOrderAdmin(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireAdmin();
  const orderId = orderIdFrom(formData);
  const reason = readString(formData, "reason");

  if (!orderId) {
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

  const ok =
    typeof data === "object" &&
    data !== null &&
    !Array.isArray(data) &&
    data.status === "cancelled";

  if (!ok) {
    return {
      error: "The cancellation did not complete. Refresh and try again.",
      success: null,
    };
  }

  revalidateOrder(orderId);
  return { error: null, success: "Order cancelled and stock released." };
}

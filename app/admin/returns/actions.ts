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
import { friendlyDbError } from "@/lib/supabase/errors";
import { formatBdt } from "@/lib/utils/format";
import type { ReturnRequestUpdate } from "@/types/database";

const NOTE_MAX_LENGTH = 500;

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function revalidateReturn(orderId: string | null) {
  revalidatePath("/admin/returns");
  revalidatePath("/admin/orders");
  revalidatePath("/admin/reports");
  revalidatePath("/admin");

  if (orderId) {
    revalidatePath(`/admin/orders/${orderId}`);
  }
}

export async function decideReturn(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireAdmin();
  const returnId = readString(formData, "return_id");
  const orderId = readString(formData, "order_id");
  const decision = readString(formData, "decision");
  const note = readOptionalString(formData, "note");

  if (!isUuid(returnId) || !isUuid(orderId)) {
    return { error: "Invalid return request.", success: null };
  }

  if (decision !== "approve" && decision !== "reject") {
    return { error: "Choose approve or reject.", success: null };
  }

  if (note && note.length > NOTE_MAX_LENGTH) {
    return {
      error: `Keep the decision note under ${NOTE_MAX_LENGTH} characters.`,
      success: null,
    };
  }

  const { data: request, error: requestError } = await supabase
    .from("returns_refunds")
    .select("id, order_id, type, status, refund_amount")
    .eq("id", returnId)
    .maybeSingle();

  if (requestError) {
    return { error: friendlyDbError(requestError), success: null };
  }

  if (!request || request.order_id !== orderId) {
    return {
      error: "That return request no longer exists. Refresh the page.",
      success: null,
    };
  }

  if (request.status !== "requested") {
    return {
      error: "This request has already been reviewed. Refresh the page.",
      success: null,
    };
  }

  let refund = 0;

  if (decision === "approve") {
    const amount = readDecimal(formData, "refund_amount");

    if (amount === null || amount < 0 || amount > 10_000_000) {
      return {
        error: "Enter a refund amount between ৳0 and the order total.",
        success: null,
      };
    }

    const { data: order, error: orderError } = await supabase
      .from("orders")
      .select("total_payable")
      .eq("id", request.order_id)
      .maybeSingle();

    if (orderError) {
      return { error: friendlyDbError(orderError), success: null };
    }

    if (!order) {
      return {
        error: "The linked order no longer exists. Refresh the page.",
        success: null,
      };
    }

    if (amount > Number(order.total_payable)) {
      return {
        error: `The refund cannot exceed the order total of ${formatBdt(
          Number(order.total_payable),
        )}.`,
        success: null,
      };
    }

    refund = round2(amount);
  }

  const nextStatus = decision === "approve" ? "approved" : "rejected";
  const defaultNote =
    decision === "approve" ? "Approved by admin." : "Rejected by admin.";

  const { data: updated, error: updateError } = await supabase
    .from("returns_refunds")
    .update({
      status: nextStatus,
      refund_amount: refund,
      admin_decision_note: note ?? defaultNote,
    })
    .eq("id", returnId)
    .eq("status", "requested")
    .select("id")
    .maybeSingle();

  if (updateError) {
    return { error: friendlyDbError(updateError), success: null };
  }

  if (!updated) {
    return {
      error: "This request was reviewed by someone else. Refresh the page.",
      success: null,
    };
  }

  revalidateReturn(request.order_id);

  return {
    error: null,
    success:
      decision === "approve"
        ? refund > 0
          ? `Return approved. Refund of ${formatBdt(
              refund,
            )} is queued for cash handover.`
          : "Return approved with no cash refund. Mark it refunded once closed."
        : "Return request rejected. No refund will be issued.",
  };
}

export async function markReturnRefunded(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireAdmin();
  const returnId = readString(formData, "return_id");
  const orderId = readString(formData, "order_id");
  const note = readOptionalString(formData, "note");

  if (!isUuid(returnId) || !isUuid(orderId)) {
    return { error: "Invalid return request.", success: null };
  }

  if (note && note.length > NOTE_MAX_LENGTH) {
    return {
      error: `Keep the handover note under ${NOTE_MAX_LENGTH} characters.`,
      success: null,
    };
  }

  const { data: request, error: requestError } = await supabase
    .from("returns_refunds")
    .select("id, order_id, status, refund_amount")
    .eq("id", returnId)
    .maybeSingle();

  if (requestError) {
    return { error: friendlyDbError(requestError), success: null };
  }

  if (!request || request.order_id !== orderId) {
    return {
      error: "That return request no longer exists. Refresh the page.",
      success: null,
    };
  }

  if (request.status !== "approved") {
    return {
      error: "Only approved returns can be marked as refunded.",
      success: null,
    };
  }

  const patch: ReturnRequestUpdate = { status: "refunded" };

  if (note) {
    patch.admin_decision_note = note;
  }

  const { data: updated, error: updateError } = await supabase
    .from("returns_refunds")
    .update(patch)
    .eq("id", returnId)
    .eq("status", "approved")
    .select("id")
    .maybeSingle();

  if (updateError) {
    return { error: friendlyDbError(updateError), success: null };
  }

  if (!updated) {
    return {
      error: "This return was updated by someone else. Refresh the page.",
      success: null,
    };
  }

  revalidateReturn(request.order_id);

  const refundAmount = Number(request.refund_amount);

  return {
    error: null,
    success:
      refundAmount > 0
        ? `COD refund of ${formatBdt(
            round2(refundAmount),
          )} marked as handed back to the customer.`
        : "Return marked as refunded with no cash payout.",
  };
}

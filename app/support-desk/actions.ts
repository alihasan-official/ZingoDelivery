"use server";

import { revalidatePath } from "next/cache";

import { requireSupport } from "@/lib/auth/require-support";
import {
  isUuid,
  readDecimal,
  readOptionalString,
  readString,
} from "@/lib/forms/parse";
import type { FormState } from "@/lib/forms/types";
import { friendlyDbError } from "@/lib/supabase/errors";
import type {
  SupportPriority,
  SupportTicketStatus,
} from "@/types/database";

const TICKET_STATUSES: readonly SupportTicketStatus[] = [
  "open",
  "in_progress",
  "resolved",
  "closed",
];
const PRIORITIES: readonly SupportPriority[] = [
  "low",
  "normal",
  "high",
  "urgent",
];
const CATEGORIES = [
  "general",
  "order",
  "delivery",
  "refund",
  "payment",
  "account",
] as const;

function rpcMessage(
  error: { message?: string; code?: string },
  fallback: string,
): string {
  if (error.code === "42501") {
    return "You do not have permission for that action.";
  }
  const message = error.message?.trim();
  if (message && message.length <= 180 && !/^[A-Z0-9_]+$/.test(message)) {
    return message;
  }
  return fallback;
}

function revalidateTicket(ticketId: string) {
  revalidatePath("/support-desk");
  revalidatePath("/support-desk/tickets");
  revalidatePath(`/support-desk/tickets/${ticketId}`);
  revalidatePath("/admin/support");
  revalidatePath(`/admin/support/${ticketId}`);
}

export async function supportReplyTicket(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, user } = await requireSupport();
  const ticketId = readString(formData, "ticket_id");
  const body = readString(formData, "body");
  const internal =
    readString(formData, "is_internal") === "true" ||
    readString(formData, "is_internal") === "on";
  const statusRaw = readString(formData, "status");
  const priorityRaw = readString(formData, "priority");
  const assignedRaw = readOptionalString(formData, "assigned_to");

  if (!isUuid(ticketId)) {
    return { error: "Invalid ticket.", success: null };
  }
  if (body.length < 1 || body.length > 2000) {
    return { error: "Message must be 1–2000 characters.", success: null };
  }
  if (assignedRaw && !isUuid(assignedRaw)) {
    return { error: "Invalid assignee.", success: null };
  }

  const { data: ticket, error: ticketError } = await supabase
    .from("support_tickets")
    .select("id, customer_id, subject, status, priority, assigned_to")
    .eq("id", ticketId)
    .maybeSingle();

  if (ticketError || !ticket) {
    return { error: "Ticket not found.", success: null };
  }

  const status = (TICKET_STATUSES as readonly string[]).includes(statusRaw)
    ? (statusRaw as SupportTicketStatus)
    : ticket.status;
  const priority = (PRIORITIES as readonly string[]).includes(priorityRaw)
    ? (priorityRaw as SupportPriority)
    : ticket.priority;
  const assignedTo = assignedRaw ?? null;

  if (assignedTo) {
    const { data: assignee } = await supabase
      .from("profiles")
      .select("id, role, is_active")
      .eq("id", assignedTo)
      .maybeSingle();
    if (
      !assignee ||
      !assignee.is_active ||
      (assignee.role !== "support" && assignee.role !== "admin")
    ) {
      return {
        error: "Choose an active support agent or admin.",
        success: null,
      };
    }
  }

  const { error: messageError } = await supabase
    .from("support_messages")
    .insert({
      ticket_id: ticketId,
      sender_id: user.id,
      sender_role: "support",
      body,
      is_internal: internal,
    });

  if (messageError) {
    return { error: friendlyDbError(messageError), success: null };
  }

  const { error: updateError } = await supabase
    .from("support_tickets")
    .update({ status, priority, assigned_to: assignedTo })
    .eq("id", ticketId);

  if (updateError) {
    return {
      error:
        "Message saved, but ticket status or assignment could not be updated. Refresh and retry.",
      success: null,
    };
  }

  if (!internal) {
    const { error: notifyError } = await supabase.from("notifications").insert({
      user_id: ticket.customer_id,
      type: "support_reply",
      title: "Zingo support replied",
      body: `We replied to “${ticket.subject.slice(0, 80)}”.`,
      ticket_id: ticketId,
    });
    if (notifyError) {
      revalidateTicket(ticketId);
      return {
        error: null,
        success:
          "Public reply sent. The customer's in-app alert could not be queued.",
      };
    }
  }

  revalidateTicket(ticketId);
  return {
    error: null,
    success: internal ? "Internal note added." : "Reply sent to the customer.",
  };
}

export async function updateSupportTicket(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireSupport();
  const ticketId = readString(formData, "ticket_id");
  const statusRaw = readString(formData, "status");
  const priorityRaw = readString(formData, "priority");
  const categoryRaw = readString(formData, "category");
  const assignedRaw = readOptionalString(formData, "assigned_to");

  if (!isUuid(ticketId)) {
    return { error: "Invalid ticket.", success: null };
  }
  if (!TICKET_STATUSES.includes(statusRaw as SupportTicketStatus)) {
    return { error: "Choose a valid ticket status.", success: null };
  }
  if (!PRIORITIES.includes(priorityRaw as SupportPriority)) {
    return { error: "Choose a valid priority.", success: null };
  }
  if (!(CATEGORIES as readonly string[]).includes(categoryRaw)) {
    return { error: "Choose a valid category.", success: null };
  }
  if (assignedRaw && !isUuid(assignedRaw)) {
    return { error: "Invalid assignee.", success: null };
  }

  if (assignedRaw) {
    const { data: assignee } = await supabase
      .from("profiles")
      .select("id, role, is_active")
      .eq("id", assignedRaw)
      .maybeSingle();
    if (
      !assignee ||
      !assignee.is_active ||
      (assignee.role !== "support" && assignee.role !== "admin")
    ) {
      return {
        error: "Choose an active support agent or admin.",
        success: null,
      };
    }
  }

  const { data: updated, error } = await supabase
    .from("support_tickets")
    .update({
      status: statusRaw as SupportTicketStatus,
      priority: priorityRaw as SupportPriority,
      category: categoryRaw,
      assigned_to: assignedRaw ?? null,
    })
    .eq("id", ticketId)
    .select("id");

  if (error) {
    return { error: friendlyDbError(error), success: null };
  }
  if (!updated || updated.length === 0) {
    return { error: "Ticket not found.", success: null };
  }

  revalidateTicket(ticketId);
  return { error: null, success: "Ticket updated." };
}

function revalidateOrder(orderId: string) {
  revalidatePath("/support-desk");
  revalidatePath("/support-desk/queue");
  revalidatePath(`/support-desk/orders/${orderId}`);
  revalidatePath("/admin");
  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath("/admin/returns");
  revalidatePath("/admin/cod");
  revalidatePath("/rider");
}

export async function supportReassignOrder(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireSupport();
  const orderId = readString(formData, "order_id");
  const riderId = readOptionalString(formData, "rider_id");

  if (!isUuid(orderId)) {
    return { error: "Invalid order.", success: null };
  }
  if (riderId && !isUuid(riderId)) {
    return { error: "Choose a valid rider.", success: null };
  }

  const { error } = await supabase.rpc("support_reassign_order", {
    p_order_id: orderId,
    p_rider_id: riderId,
  });

  if (error) {
    return {
      error: rpcMessage(error, "The delivery could not be reassigned."),
      success: null,
    };
  }

  revalidateOrder(orderId);
  return {
    error: null,
    success: riderId
      ? "Order reassigned. The new rider will see it in their queue."
      : "Rider unassigned. The order is back in the dispatch pool.",
  };
}

export async function supportCancelOrder(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireSupport();
  const orderId = readString(formData, "order_id");
  const reason = readString(formData, "reason");

  if (!isUuid(orderId)) {
    return { error: "Invalid order.", success: null };
  }
  if (reason.length < 3 || reason.length > 300) {
    return {
      error: "Give a cancellation reason (3–300 characters).",
      success: null,
    };
  }

  const { error } = await supabase.rpc("cancel_order_and_release_stock", {
    p_order_id: orderId,
    p_reason: reason,
  });

  if (error) {
    return {
      error: rpcMessage(error, "The order could not be cancelled."),
      success: null,
    };
  }

  revalidateOrder(orderId);
  return {
    error: null,
    success: "Order cancelled and reserved stock released.",
  };
}

export async function supportResolveReturn(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireSupport();
  const returnId = readString(formData, "return_id");
  const orderId = readString(formData, "order_id");
  const decision = readString(formData, "decision");
  const note = readString(formData, "note");
  const amountRaw = readString(formData, "refund_amount");
  const amount = amountRaw ? readDecimal(formData, "refund_amount") : null;

  if (!isUuid(returnId) || !isUuid(orderId)) {
    return { error: "Invalid return request.", success: null };
  }
  if (decision !== "approve" && decision !== "reject" && decision !== "refund") {
    return { error: "Choose approve, reject or refund.", success: null };
  }
  if (note.length < 3 || note.length > 500) {
    return { error: "Add a decision note (3–500 characters).", success: null };
  }
  if (decision !== "reject" && amountRaw && (amount === null || amount < 0)) {
    return { error: "Enter a valid refund amount.", success: null };
  }
  if (decision === "refund" && (amount === null || amount <= 0)) {
    return { error: "Enter the refund amount being handed back.", success: null };
  }

  const { error } = await supabase.rpc("support_resolve_return", {
    p_return_id: returnId,
    p_decision: decision,
    p_note: note,
    p_refund_amount: amount,
  });

  if (error) {
    return {
      error: rpcMessage(error, "The return request could not be updated."),
      success: null,
    };
  }

  revalidateOrder(orderId);
  revalidatePath("/merchant");
  return {
    error: null,
    success:
      decision === "reject"
        ? "Return request rejected."
        : decision === "refund"
          ? "Refund recorded as handed back."
          : "Return approved. Refund amount is queued for handover.",
  };
}

export async function supportGrantCredit(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireSupport();
  const customerId = readString(formData, "customer_id");
  const orderId = readOptionalString(formData, "order_id");
  const amount = readDecimal(formData, "amount");
  const reason = readString(formData, "reason");

  if (!isUuid(customerId)) {
    return { error: "Invalid customer.", success: null };
  }
  if (orderId && !isUuid(orderId)) {
    return { error: "Invalid order.", success: null };
  }
  if (amount === null || amount <= 0 || amount > 2000) {
    return {
      error: "Credit must be greater than ৳0 and at most ৳2,000.",
      success: null,
    };
  }
  if (reason.length < 3 || reason.length > 300) {
    return { error: "Add a credit reason (3–300 characters).", success: null };
  }

  const { error } = await supabase.rpc("support_grant_credit", {
    p_customer_id: customerId,
    p_order_id: orderId,
    p_amount: amount,
    p_reason: reason,
  });

  if (error) {
    return {
      error: rpcMessage(error, "The store credit could not be granted."),
      success: null,
    };
  }

  if (orderId) revalidateOrder(orderId);
  revalidatePath("/support-desk/lookup");
  return {
    error: null,
    success: "Store credit granted and written to the audit trail.",
  };
}

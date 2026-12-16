"use server";

import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/auth/require-admin";
import {
  isUuid,
  readOptionalString,
  readString,
} from "@/lib/forms/parse";
import type { FormState } from "@/lib/forms/types";
import { friendlyDbError } from "@/lib/supabase/errors";
import type {
  SupportPriority,
  SupportTicketStatus,
} from "@/types/database";

const STATUSES: readonly SupportTicketStatus[] = [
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

function revalidateTicket(ticketId: string) {
  revalidatePath("/admin/support");
  revalidatePath(`/admin/support/${ticketId}`);
  revalidatePath("/support-desk");
  revalidatePath("/support-desk/tickets");
  revalidatePath(`/support-desk/tickets/${ticketId}`);
  revalidatePath("/support");
  revalidatePath(`/support/${ticketId}`);
}

async function validAssignee(
  supabase: Awaited<ReturnType<typeof requireAdmin>>["supabase"],
  assignedTo: string | null,
): Promise<boolean> {
  if (!assignedTo) return true;
  const { data: assignee } = await supabase
    .from("profiles")
    .select("id, role, is_active")
    .eq("id", assignedTo)
    .maybeSingle();
  return Boolean(
    assignee &&
      assignee.is_active &&
      (assignee.role === "support" || assignee.role === "admin"),
  );
}

export async function adminReply(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, user } = await requireAdmin();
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

  if (ticketError) {
    return { error: friendlyDbError(ticketError), success: null };
  }
  if (!ticket) {
    return { error: "Ticket not found.", success: null };
  }

  const status = (STATUSES as readonly string[]).includes(statusRaw)
    ? (statusRaw as SupportTicketStatus)
    : ticket.status;
  const priority = (PRIORITIES as readonly string[]).includes(priorityRaw)
    ? (priorityRaw as SupportPriority)
    : ticket.priority;
  const assignedTo = assignedRaw ?? null;

  if (!(await validAssignee(supabase, assignedTo))) {
    return {
      error: "Choose an active support agent or admin.",
      success: null,
    };
  }

  const { error: messageError } = await supabase
    .from("support_messages")
    .insert({
      ticket_id: ticketId,
      sender_id: user.id,
      sender_role: "admin",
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
    revalidateTicket(ticketId);
    return {
      error:
        "Message saved, but ticket status or assignment could not be updated. Refresh and retry.",
      success: null,
    };
  }

  if (!internal) {
    const { error: notifyError } = await supabase
      .from("notifications")
      .insert({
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
    success: internal
      ? "Internal note added. Customer was not notified."
      : "Reply sent to the customer.",
  };
}

export async function updateSupportTicket(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireAdmin();
  const ticketId = readString(formData, "ticket_id");
  const statusRaw = readString(formData, "status");
  const priorityRaw = readString(formData, "priority");
  const categoryRaw = readString(formData, "category");
  const assignedRaw = readOptionalString(formData, "assigned_to");

  if (!isUuid(ticketId)) {
    return { error: "Invalid ticket.", success: null };
  }
  if (!STATUSES.includes(statusRaw as SupportTicketStatus)) {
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
  if (!(await validAssignee(supabase, assignedRaw))) {
    return {
      error: "Choose an active support agent or admin.",
      success: null,
    };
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
  return { error: null, success: "Ticket fields saved." };
}

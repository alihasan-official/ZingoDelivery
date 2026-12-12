"use server";

import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/auth/require-admin";
import { isUuid, readString } from "@/lib/forms/parse";
import type { FormState } from "@/lib/forms/types";
import type { SupportTicketStatus } from "@/types/database";

const STATUSES: SupportTicketStatus[] = ["open", "in_progress", "resolved", "closed"];

export async function adminReply(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, user } = await requireAdmin();
  const ticketId = readString(formData, "ticket_id");
  const body = readString(formData, "body");
  const statusRaw = readString(formData, "status");

  if (!isUuid(ticketId)) {
    return { error: "Invalid ticket.", success: null };
  }

  if (body.length < 1 || body.length > 2000) {
    return { error: "Message must be 1–2000 characters.", success: null };
  }

  const { data: ticket } = await supabase
    .from("support_tickets")
    .select("id, customer_id, subject, status")
    .eq("id", ticketId)
    .maybeSingle();

  if (!ticket) {
    return { error: "Ticket not found.", success: null };
  }

  const { error } = await supabase.from("support_messages").insert({
    ticket_id: ticketId,
    sender_id: user.id,
    sender_role: "admin",
    body,
  });

  if (error) {
    return { error: "Reply could not be sent. Please try again.", success: null };
  }

  const nextStatus = (STATUSES as string[]).includes(statusRaw)
    ? (statusRaw as SupportTicketStatus)
    : ticket.status === "open"
      ? "in_progress"
      : ticket.status;

  await supabase
    .from("support_tickets")
    .update({ status: nextStatus })
    .eq("id", ticketId);

  await supabase.from("notifications").insert({
    user_id: ticket.customer_id,
    type: "support_reply",
    title: "Support replied",
    body: `We replied to “${ticket.subject.slice(0, 80)}”.`,
    ticket_id: ticketId,
  });

  revalidatePath(`/admin/support/${ticketId}`);
  revalidatePath("/admin/support");
  revalidatePath("/support");
  revalidatePath(`/support/${ticketId}`);

  return { error: null, success: "Reply sent." };
}

export async function setTicketStatus(formData: FormData): Promise<void> {
  const { supabase } = await requireAdmin();
  const ticketId = readString(formData, "ticket_id");
  const statusRaw = readString(formData, "status");

  if (!isUuid(ticketId) || !(STATUSES as string[]).includes(statusRaw)) {
    return;
  }

  await supabase
    .from("support_tickets")
    .update({ status: statusRaw as SupportTicketStatus })
    .eq("id", ticketId);

  revalidatePath(`/admin/support/${ticketId}`);
  revalidatePath("/admin/support");
  revalidatePath("/support");
}

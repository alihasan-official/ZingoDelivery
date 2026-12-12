"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireUser } from "@/lib/auth/require-user";
import { isUuid, readOptionalString, readString } from "@/lib/forms/parse";
import type { FormState } from "@/lib/forms/types";

async function notifyAdmins(
  supabase: Awaited<ReturnType<typeof requireUser>>["supabase"],
  title: string,
  body: string,
  ticketId: string,
) {
  const { data: admins } = await supabase
    .from("profiles")
    .select("id")
    .eq("role", "admin")
    .eq("is_active", true);

  if (!admins || admins.length === 0) {
    return;
  }

  await supabase.from("notifications").insert(
    admins.map((admin) => ({
      user_id: admin.id,
      type: "support_new" as const,
      title,
      body,
      ticket_id: ticketId,
    })),
  );
}

export async function createTicket(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, user } = await requireUser();
  const subject = readString(formData, "subject");
  const body = readString(formData, "body");
  const orderId = readOptionalString(formData, "order_id");

  if (subject.length < 3 || subject.length > 120) {
    return { error: "Subject must be 3–120 characters.", success: null };
  }

  if (body.length < 1 || body.length > 2000) {
    return { error: "Describe the issue in up to 2000 characters.", success: null };
  }

  if (orderId && !isUuid(orderId)) {
    return { error: "Invalid order.", success: null };
  }

  if (orderId) {
    const { data: order } = await supabase
      .from("orders")
      .select("id")
      .eq("id", orderId)
      .eq("customer_id", user.id)
      .maybeSingle();

    if (!order) {
      return { error: "That order was not found on your account.", success: null };
    }
  }

  const { data: ticket, error: ticketError } = await supabase
    .from("support_tickets")
    .insert({
      customer_id: user.id,
      order_id: orderId,
      subject,
      status: "open",
    })
    .select("id")
    .single();

  if (ticketError || !ticket) {
    return {
      error: "Support is not available yet. Please try again shortly.",
      success: null,
    };
  }

  const { error: messageError } = await supabase.from("support_messages").insert({
    ticket_id: ticket.id,
    sender_id: user.id,
    sender_role: "customer",
    body,
  });

  if (messageError) {
    return { error: "Your message could not be sent. Please try again.", success: null };
  }

  await notifyAdmins(
    supabase,
    "New support ticket",
    `“${subject.slice(0, 80)}” needs attention.`,
    ticket.id,
  );

  revalidatePath("/support");
  redirect(`/support/${ticket.id}`);
}

export async function addSupportMessage(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, user } = await requireUser();
  const ticketId = readString(formData, "ticket_id");
  const body = readString(formData, "body");

  if (!isUuid(ticketId)) {
    return { error: "Invalid ticket.", success: null };
  }

  if (body.length < 1 || body.length > 2000) {
    return { error: "Message must be 1–2000 characters.", success: null };
  }

  const { data: ticket } = await supabase
    .from("support_tickets")
    .select("id, status, subject")
    .eq("id", ticketId)
    .eq("customer_id", user.id)
    .maybeSingle();

  if (!ticket) {
    return { error: "That ticket was not found on your account.", success: null };
  }

  const { error } = await supabase.from("support_messages").insert({
    ticket_id: ticketId,
    sender_id: user.id,
    sender_role: "customer",
    body,
  });

  if (error) {
    return { error: "Your message could not be sent. Please try again.", success: null };
  }

  if (ticket.status === "resolved" || ticket.status === "closed") {
    await supabase
      .from("support_tickets")
      .update({ status: "open" })
      .eq("id", ticketId);
  }

  await notifyAdmins(
    supabase,
    "Customer replied",
    `“${ticket.subject.slice(0, 80)}” has a new reply.`,
    ticketId,
  );

  revalidatePath(`/support/${ticketId}`);
  revalidatePath("/support");

  return { error: null, success: "Message sent." };
}

import {
  ArrowLeft,
  Clock3,
  LifeBuoy,
  MessageSquareText,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import PageHeader from "@/components/admin/PageHeader";
import StatusPill, { type StatusTone } from "@/components/admin/StatusPill";
import {
  AdminTicketMetaForm,
  AdminTicketReplyForm,
} from "@/components/admin/support/AdminTicketForms";
import { requireAdmin } from "@/lib/auth/require-admin";
import { isUuid } from "@/lib/forms/parse";
import { adminCard } from "@/lib/ui/admin";
import { formatDhakaDateTime } from "@/lib/utils/format";
import type {
  SupportPriority,
  SupportTicketStatus,
} from "@/types/database";

export const metadata: Metadata = { title: "Ticket · Zingo Admin" };

const SENDER_LABEL: Record<string, string> = {
  customer: "Customer",
  support: "Support agent",
  admin: "Admin",
  rider: "Rider",
  merchant: "Merchant",
};

function statusTone(status: SupportTicketStatus): StatusTone {
  if (status === "open") return "amber";
  if (status === "in_progress") return "brand";
  if (status === "resolved") return "emerald";
  return "slate";
}

function priorityTone(priority: SupportPriority): StatusTone {
  if (priority === "urgent") return "red";
  if (priority === "high") return "amber";
  if (priority === "low") return "slate";
  return "brand";
}

export default async function AdminTicketPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  if (!isUuid(id)) {
    notFound();
  }

  const { supabase } = await requireAdmin();

  const { data: ticket, error: ticketError } = await supabase
    .from("support_tickets")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (ticketError) {
    throw new Error("Ticket could not be loaded. Refresh to retry.");
  }
  if (!ticket) {
    notFound();
  }

  const [
    messagesResult,
    customerResult,
    orderResult,
    agentsResult,
    assigneeResult,
  ] = await Promise.all([
    supabase
      .from("support_messages")
      .select("*")
      .eq("ticket_id", ticket.id)
      .order("created_at", { ascending: true }),
    supabase
      .from("profiles")
      .select("id, full_name, phone, role, is_active")
      .eq("id", ticket.customer_id)
      .maybeSingle(),
    ticket.order_id
      ? supabase
          .from("orders")
          .select("id, order_number, status, total_payable")
          .eq("id", ticket.order_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase
      .from("profiles")
      .select("id, full_name, phone")
      .in("role", ["support", "admin"])
      .eq("is_active", true)
      .order("full_name", { ascending: true }),
    ticket.assigned_to
      ? supabase
          .from("profiles")
          .select("id, full_name, phone")
          .eq("id", ticket.assigned_to)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  const messages = messagesResult.data ?? [];
  const customer = customerResult.data;
  const order = orderResult.data;
  const assignee = assigneeResult.data;
  const agents = (agentsResult.data ?? []).map((agent) => ({
    id: agent.id,
    label: agent.full_name?.trim() || agent.phone?.trim() || agent.id.slice(0, 8),
  }));
  const loadFailed = [
    messagesResult,
    customerResult,
    orderResult,
    agentsResult,
    assigneeResult,
  ].some((result) => Boolean(result.error));

  const customerLabel =
    customer?.full_name?.trim() || customer?.phone?.trim() || "Customer";
  const assigneeLabel = assignee
    ? assignee.full_name?.trim() || assignee.phone?.trim() || "Staff"
    : null;

  return (
    <div>
      <Link
        href="/admin/support"
        className="inline-flex items-center gap-1 text-xs font-bold text-muted transition hover:text-brand-700 dark:hover:text-brand-300"
      >
        <ArrowLeft size={13} aria-hidden="true" />
        All tickets
      </Link>

      <div className="mt-3">
        <PageHeader
          eyebrow="Support ticket"
          title={ticket.subject}
          description={`${customerLabel}${customer?.phone ? ` · ${customer.phone}` : ""} · Opened ${formatDhakaDateTime(ticket.created_at)}`}
          action={
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusPill tone={priorityTone(ticket.priority)}>
                {ticket.priority} priority
              </StatusPill>
              <StatusPill tone={statusTone(ticket.status)}>
                {ticket.status.replace("_", " ")}
              </StatusPill>
            </div>
          }
        />
      </div>

      <p className="mt-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1">
          <UserRound size={12} aria-hidden="true" />
          {customerLabel}
        </span>
        <span className="inline-flex items-center gap-1">
          <Clock3 size={12} aria-hidden="true" />
          Opened {formatDhakaDateTime(ticket.created_at)}
        </span>
        <span>
          {assigneeLabel ? `Assigned to ${assigneeLabel}` : "Unassigned"}
        </span>
        <span className="capitalize">{ticket.category}</span>
      </p>

      {loadFailed && (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
        >
          Some ticket details could not be loaded. Refresh to retry.
        </p>
      )}

      {order && (
        <div
          className={`${adminCard} mt-4 flex flex-wrap items-center justify-between gap-3 p-3 text-sm`}
        >
          <span>
            Linked order{" "}
            <strong className="text-content">{order.order_number}</strong> ·{" "}
            {order.status.replace(/_/g, " ")}
          </span>
          <Link
            href={`/admin/orders/${order.id}`}
            className="text-xs font-bold text-brand-700 hover:text-brand-800 dark:text-brand-300"
          >
            Open order
          </Link>
        </div>
      )}

      <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="space-y-3">
          {messages.length === 0 ? (
            <div className={`${adminCard} p-8 text-center`}>
              <MessageSquareText
                size={26}
                className="mx-auto text-subtle"
                aria-hidden="true"
              />
              <p className="mt-2 text-sm font-bold text-content">
                No messages yet
              </p>
              <p className="mt-1 text-xs text-muted">
                Reply to the customer or leave an internal note.
              </p>
            </div>
          ) : (
            messages.map((message) => {
              const staffSender =
                message.sender_role === "support" ||
                message.sender_role === "admin";
              return (
                <article
                  key={message.id}
                  className={`rounded-2xl border p-4 shadow-sm ${
                    message.is_internal
                      ? "border-amber-300 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/30"
                      : staffSender
                        ? "border-brand-200 bg-brand-50/70 dark:border-brand-900 dark:bg-brand-950/30"
                        : "border-line bg-surface"
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-black uppercase tracking-wide text-content">
                      {SENDER_LABEL[message.sender_role] ??
                        message.sender_role}
                    </span>
                    {message.is_internal && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-200/70 px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-amber-900 dark:bg-amber-900/60 dark:text-amber-100">
                        <ShieldCheck size={11} aria-hidden="true" />
                        Internal note · customer cannot see this
                      </span>
                    )}
                    <span className="ml-auto text-[11px] text-muted">
                      {formatDhakaDateTime(message.created_at)}
                    </span>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-content">
                    {message.body}
                  </p>
                </article>
              );
            })
          )}
        </div>

        <aside className="space-y-4">
          <AdminTicketReplyForm
            ticketId={ticket.id}
            status={ticket.status}
            priority={ticket.priority}
            assignedTo={ticket.assigned_to}
            agents={agents}
          />
          <AdminTicketMetaForm
            ticketId={ticket.id}
            status={ticket.status}
            priority={ticket.priority}
            category={ticket.category}
            assignedTo={ticket.assigned_to}
            agents={agents}
          />
          <div className={`${adminCard} p-4 text-xs text-muted`}>
            <p className="flex items-center gap-1.5 font-bold text-content">
              <LifeBuoy size={14} aria-hidden="true" />
              Support desk
            </p>
            <p className="mt-1">
              Support agents can triage tickets, reassign orders, cancel, resolve
              returns and grant bounded credits. Internal notes are audited and
              never included in customer notifications.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

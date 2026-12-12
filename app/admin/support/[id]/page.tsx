import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { adminReply, setTicketStatus } from "@/app/admin/support/actions";
import ReplyForm from "@/components/support/SupportForms";
import { requireAdmin } from "@/lib/auth/require-admin";
import { isUuid } from "@/lib/forms/parse";
import {
  SUPPORT_STATUS_BADGE,
  SUPPORT_STATUS_LABEL,
} from "@/lib/support/status";
import { formatDhakaDateTime } from "@/lib/utils/format";
import type { SupportTicketStatus } from "@/types/database";

export const metadata: Metadata = { title: "Ticket · Zingo Admin" };

const STATUSES: SupportTicketStatus[] = [
  "open",
  "in_progress",
  "resolved",
  "closed",
];

export default async function AdminTicketPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  if (!isUuid(id)) {
    notFound();
  }

  const { supabase, user } = await requireAdmin();

  const { data: ticket } = await supabase
    .from("support_tickets")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!ticket) {
    notFound();
  }

  const [messagesResult, customerResult, orderResult] = await Promise.all([
    supabase
      .from("support_messages")
      .select("*")
      .eq("ticket_id", ticket.id)
      .order("created_at", { ascending: true }),
    supabase
      .from("profiles")
      .select("id, full_name, phone")
      .eq("id", ticket.customer_id)
      .maybeSingle(),
    ticket.order_id
      ? supabase
          .from("orders")
          .select("order_number")
          .eq("id", ticket.order_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  const messages = messagesResult.data ?? [];
  const customer = customerResult.data;

  return (
    <div>
      <Link
        href="/admin/support"
        className="inline-flex items-center gap-1 text-xs font-bold text-muted transition hover:text-brand-700"
      >
        <ArrowLeft size={13} aria-hidden="true" />
        All tickets
      </Link>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-2xl font-black tracking-tight text-content">
            {ticket.subject}
          </h1>
          <p className="mt-1 text-xs text-muted">
            {customer?.full_name?.trim() || "Customer"}
            {customer?.phone ? ` · ${customer.phone}` : ""} · Opened{" "}
            {formatDhakaDateTime(ticket.created_at)}
          </p>
          {orderResult.data?.order_number && (
            <Link
              href={`/admin/orders/${ticket.order_id}`}
              className="mt-1 inline-block text-xs font-bold text-brand-700 hover:text-brand-800"
            >
              Order {orderResult.data.order_number}
            </Link>
          )}
        </div>
        <span
          className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide ${SUPPORT_STATUS_BADGE[ticket.status]}`}
        >
          {SUPPORT_STATUS_LABEL[ticket.status]}
        </span>
      </div>

      <form
        action={setTicketStatus}
        className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface p-3 shadow-sm"
      >
        <input type="hidden" name="ticket_id" value={ticket.id} />
        <label htmlFor="ticket-status" className="text-xs font-bold text-muted">
          Status
        </label>
        <select
          id="ticket-status"
          name="status"
          defaultValue={ticket.status}
          className="min-h-10 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-sm font-semibold text-content"
        >
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {SUPPORT_STATUS_LABEL[status]}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="inline-flex min-h-10 items-center rounded-xl bg-content px-3.5 py-1.5 text-xs font-bold text-canvas shadow-sm transition hover:bg-content/90"
        >
          Update status
        </button>
      </form>

      <ul className="mt-4 space-y-2.5">
        {messages.map((message) => {
          const mine = message.sender_id === user.id;
          const isAdmin = message.sender_role === "admin";

          return (
            <li
              key={message.id}
              className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 ${
                mine
                  ? "ml-auto bg-content text-canvas"
                  : isAdmin
                    ? "border border-brand-200 bg-brand-50 text-content dark:border-brand-900 dark:bg-brand-950/50"
                    : "border border-line bg-surface text-content shadow-sm"
              }`}
            >
              <p className="text-[10px] font-bold uppercase tracking-wide opacity-70">
                {isAdmin ? "Support (you)" : "Customer"}
              </p>
              <p className="mt-0.5 whitespace-pre-wrap text-sm leading-relaxed">
                {message.body}
              </p>
              <p className="mt-1 text-[10px] opacity-60">
                {formatDhakaDateTime(message.created_at)}
              </p>
            </li>
          );
        })}
      </ul>

      <section className="mt-4 rounded-2xl border border-line bg-surface p-4 shadow-sm">
        <h2 className="text-sm font-black text-content">Reply to customer</h2>
        <ReplyForm
          action={adminReply}
          ticketId={ticket.id}
          pendingLabel="Sending…"
          submitLabel="Send reply"
        >
          <div>
            <label htmlFor="admin-ticket-status" className="label">
              Set status after replying
            </label>
            <select
              id="admin-ticket-status"
              name="status"
              defaultValue={ticket.status === "open" ? "in_progress" : ticket.status}
              className="field"
            >
              {STATUSES.map((status) => (
                <option key={status} value={status}>
                  {SUPPORT_STATUS_LABEL[status]}
                </option>
              ))}
            </select>
          </div>
        </ReplyForm>
      </section>
    </div>
  );
}

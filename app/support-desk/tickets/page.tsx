import { MessageSquareText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import PageHeader from "@/components/admin/PageHeader";
import StatusPill from "@/components/admin/StatusPill";
import { requireSupport } from "@/lib/auth/require-support";
import { adminCard } from "@/lib/ui/admin";
import { formatDhakaDateTime } from "@/lib/utils/format";
import type { SupportTicketStatus } from "@/types/database";

export const metadata: Metadata = { title: "Ticket inbox · Zingo Support" };

const STATUS_TABS: Array<SupportTicketStatus | "all"> = [
  "all",
  "open",
  "in_progress",
  "resolved",
  "closed",
];

const TAB_LABEL: Record<SupportTicketStatus | "all", string> = {
  all: "All",
  open: "Open",
  in_progress: "In progress",
  resolved: "Resolved",
  closed: "Closed",
};

function statusTone(status: string): "amber" | "brand" | "emerald" | "slate" {
  if (status === "open") return "amber";
  if (status === "in_progress") return "brand";
  if (status === "resolved") return "emerald";
  return "slate";
}

function priorityTone(priority: string): "red" | "amber" | "slate" | "brand" {
  if (priority === "urgent") return "red";
  if (priority === "high") return "amber";
  if (priority === "low") return "slate";
  return "brand";
}

export default async function SupportTicketsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const activeStatus = (STATUS_TABS as string[]).includes(status ?? "") && status !== "all"
    ? (status as SupportTicketStatus)
    : null;
  const { supabase } = await requireSupport();

  let query = supabase
    .from("support_tickets")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);
  if (activeStatus) {
    query = query.eq("status", activeStatus);
  }
  const { data: tickets, error } = await query;
  const rows = tickets ?? [];

  const customerIds = [...new Set(rows.map((ticket) => ticket.customer_id))];
  const { data: customers } =
    customerIds.length > 0
      ? await supabase
          .from("profiles")
          .select("id, full_name, phone")
          .in("id", customerIds)
      : { data: [] };
  const customerById = new Map((customers ?? []).map((customer) => [customer.id, customer]));

  const agentIds = [...new Set(rows.map((ticket) => ticket.assigned_to).filter((value): value is string => Boolean(value)))];
  const { data: agents } =
    agentIds.length > 0
      ? await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", agentIds)
      : { data: [] };
  const agentById = new Map((agents ?? []).map((agent) => [agent.id, agent]));

  return (
    <div>
      <PageHeader
        eyebrow="Support desk"
        title="Ticket inbox"
        description="Customer questions, disputes and order issues. Internal notes stay hidden from customers."
      />

      <div className="hide-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-2">
        {STATUS_TABS.map((tab) => {
          const active = tab === (activeStatus ?? "all");
          return (
            <Link
              key={tab}
              href={tab === "all" ? "/support-desk/tickets" : `/support-desk/tickets?status=${tab}`}
              aria-current={active ? "page" : undefined}
              className={`inline-flex min-h-9 shrink-0 items-center rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                active
                  ? "border-brand-600 bg-brand-600 text-white shadow-sm"
                  : "border-line bg-surface text-muted hover:bg-surface-2"
              }`}
            >
              {TAB_LABEL[tab]}
            </Link>
          );
        })}
      </div>

      {error ? (
        <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          Tickets could not be loaded. Refresh to retry.
        </p>
      ) : rows.length === 0 ? (
        <div className={`${adminCard} mt-4 p-8 text-center`}>
          <MessageSquareText size={26} className="mx-auto text-subtle" aria-hidden="true" />
          <p className="mt-2 text-sm font-bold text-content">No tickets in this view</p>
          <p className="mt-1 text-xs text-muted">New customer conversations appear here immediately.</p>
        </div>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {rows.map((ticket) => {
            const customer = customerById.get(ticket.customer_id);
            const assignee = ticket.assigned_to ? agentById.get(ticket.assigned_to) : null;
            return (
              <li key={ticket.id}>
                <Link
                  href={`/support-desk/tickets/${ticket.id}`}
                  className={`${adminCard} flex flex-wrap items-center gap-3 p-4 transition hover:border-brand-300`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-content">{ticket.subject}</span>
                    <span className="mt-0.5 block truncate text-[11px] text-muted">
                      {customer?.full_name?.trim() || "Customer"}
                      {customer?.phone ? ` · ${customer.phone}` : ""} · {ticket.category}
                      {assignee?.full_name ? ` · Assigned to ${assignee.full_name}` : " · Unassigned"}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-muted">
                      Opened {formatDhakaDateTime(ticket.created_at)}
                    </span>
                  </span>
                  {ticket.priority !== "normal" && (
                    <StatusPill tone={priorityTone(ticket.priority)}>{ticket.priority}</StatusPill>
                  )}
                  <StatusPill tone={statusTone(ticket.status)}>
                    {ticket.status.replace("_", " ")}
                  </StatusPill>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

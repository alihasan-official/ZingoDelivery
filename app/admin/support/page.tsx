import { LifeBuoy, MessageSquareText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import PageHeader from "@/components/admin/PageHeader";
import StatusPill, { type StatusTone } from "@/components/admin/StatusPill";
import { requireAdmin } from "@/lib/auth/require-admin";
import { adminCard } from "@/lib/ui/admin";
import { formatDhakaDateTime } from "@/lib/utils/format";
import type {
  SupportPriority,
  SupportTicketStatus,
} from "@/types/database";

export const metadata: Metadata = { title: "Support · Zingo Admin" };

const STATUS_TABS: Array<SupportTicketStatus | "all"> = [
  "all",
  "open",
  "in_progress",
  "resolved",
  "closed",
];

const STATUS_LABEL: Record<SupportTicketStatus | "all", string> = {
  all: "All",
  open: "Open",
  in_progress: "In progress",
  resolved: "Resolved",
  closed: "Closed",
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

export default async function AdminSupportPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const activeStatus =
    (STATUS_TABS as string[]).includes(status ?? "") && status !== "all"
      ? (status as SupportTicketStatus)
      : null;

  const { supabase } = await requireAdmin();

  let query = supabase
    .from("support_tickets")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);

  if (activeStatus) {
    query = query.eq("status", activeStatus);
  }

  const { data, error } = await query;
  const tickets = data ?? [];

  const customerIds = [...new Set(tickets.map((ticket) => ticket.customer_id))];
  const assigneeIds = [
    ...new Set(
      tickets
        .map((ticket) => ticket.assigned_to)
        .filter((id): id is string => Boolean(id)),
    ),
  ];

  const [customersResult, assigneesResult] = await Promise.all([
    customerIds.length > 0
      ? supabase
          .from("profiles")
          .select("id, full_name, phone")
          .in("id", customerIds)
      : Promise.resolve({ data: [], error: null }),
    assigneeIds.length > 0
      ? supabase
          .from("profiles")
          .select("id, full_name, phone")
          .in("id", assigneeIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const customerById = new Map(
    (customersResult.data ?? []).map((customer) => [customer.id, customer]),
  );
  const assigneeById = new Map(
    (assigneesResult.data ?? []).map((assignee) => [assignee.id, assignee]),
  );

  const filterHref = (value: SupportTicketStatus | "all") =>
    value === "all" ? "/admin/support" : `/admin/support?status=${value}`;

  return (
    <div>
      <PageHeader
        eyebrow="Customer support"
        title="Tickets"
        description="Customer questions, disputes and order issues. Public replies notify the customer in-app; internal notes stay hidden from customers."
      />

      <div className="hide-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-2">
        {STATUS_TABS.map((value) => {
          const selected = value === (activeStatus ?? "all");
          return (
            <Link
              key={value}
              href={filterHref(value)}
              aria-current={selected ? "page" : undefined}
              className={`inline-flex min-h-9 shrink-0 items-center rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                selected
                  ? "border-brand-600 bg-brand-600 text-white shadow-sm"
                  : "border-line bg-surface text-muted hover:bg-surface-2"
              }`}
            >
              {STATUS_LABEL[value]}
            </Link>
          );
        })}
      </div>

      {error ? (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
        >
          Tickets could not be loaded. Refresh to retry.
        </p>
      ) : tickets.length === 0 ? (
        <div className={`${adminCard} mt-4 p-8 text-center`}>
          <MessageSquareText
            size={26}
            className="mx-auto text-subtle"
            aria-hidden="true"
          />
          <p className="mt-2 text-sm font-bold text-content">
            No tickets in this view
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-muted">
            New customer conversations appear here immediately. Try another status
            tab or refresh.
          </p>
        </div>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {tickets.map((ticket) => {
            const customer = customerById.get(ticket.customer_id);
            const assignee = ticket.assigned_to
              ? assigneeById.get(ticket.assigned_to)
              : undefined;
            return (
              <li key={ticket.id}>
                <Link
                  href={`/admin/support/${ticket.id}`}
                  className={`${adminCard} flex flex-wrap items-start gap-3 p-4 transition hover:border-brand-300 dark:hover:border-brand-900`}
                >
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300">
                    <LifeBuoy size={18} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-content">
                      {ticket.subject}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-muted">
                      {customer?.full_name?.trim() || "Customer"}
                      {customer?.phone ? ` · ${customer.phone}` : ""} ·{" "}
                      {ticket.category}
                      {assignee
                        ? ` · Assigned to ${assignee.full_name?.trim() || assignee.phone?.trim() || "staff"}`
                        : " · Unassigned"}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-subtle">
                      Opened {formatDhakaDateTime(ticket.created_at)}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {ticket.priority !== "normal" && (
                      <StatusPill tone={priorityTone(ticket.priority)}>
                        {ticket.priority}
                      </StatusPill>
                    )}
                    <StatusPill tone={statusTone(ticket.status)}>
                      {ticket.status.replace("_", " ")}
                    </StatusPill>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

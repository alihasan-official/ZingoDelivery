import { LifeBuoy, MessageSquareText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { requireAdmin } from "@/lib/auth/require-admin";
import {
  SUPPORT_STATUS_BADGE,
  SUPPORT_STATUS_LABEL,
} from "@/lib/support/status";
import { formatDhakaDateTime } from "@/lib/utils/format";
import type { SupportTicketStatus } from "@/types/database";

export const metadata: Metadata = { title: "Support · Zingo Admin" };

export default async function AdminSupportPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const validStatuses: SupportTicketStatus[] = [
    "open",
    "in_progress",
    "resolved",
    "closed",
  ];
  const activeStatus = (validStatuses as string[]).includes(status ?? "")
    ? (status as SupportTicketStatus)
    : null;

  const { supabase } = await requireAdmin();

  let query = supabase
    .from("support_tickets")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(50);

  if (activeStatus) {
    query = query.eq("status", activeStatus);
  }

  const { data, error } = await query;
  const tickets = data ?? [];

  const customerIds = [...new Set(tickets.map((ticket) => ticket.customer_id))];
  const { data: customers } =
    customerIds.length > 0
      ? await supabase
          .from("profiles")
          .select("id, full_name, phone")
          .in("id", customerIds)
      : { data: [] };

  const customerById = new Map(
    (customers ?? []).map((customer) => [customer.id, customer]),
  );

  const filterHref = (value: SupportTicketStatus | null) =>
    value ? `/admin/support?status=${value}` : "/admin/support";

  return (
    <div>
      <div className="mb-4">
        <p className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.16em] text-brand-600">
          <LifeBuoy size={13} aria-hidden="true" />
          Customer support
        </p>
        <h1 className="mt-1 text-2xl font-black tracking-tight text-content">
          Tickets
        </h1>
        <p className="mt-0.5 text-sm text-muted">
          Replies notify the customer in-app instantly.
        </p>
      </div>

      <div className="hide-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {([null, "open", "in_progress", "resolved", "closed"] as const).map(
          (value) => {
            const selected = activeStatus === value;
            return (
              <Link
                key={value ?? "all"}
                href={filterHref(value)}
                aria-current={selected ? "page" : undefined}
                className={`inline-flex min-h-9 shrink-0 items-center rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                  selected
                    ? "border-brand-600 bg-brand-600 text-white shadow-sm"
                    : "border-line bg-surface text-muted hover:bg-surface-2"
                }`}
              >
                {value ? SUPPORT_STATUS_LABEL[value] : "All"}
              </Link>
            );
          },
        )}
      </div>

      {error ? (
        <div className="mt-4 rounded-2xl border border-dashed border-line bg-surface-2 p-6 text-center">
          <p className="text-sm font-semibold text-muted">
            Support inbox is not available yet
          </p>
          <p className="mt-1 text-sm text-muted">
            It appears once migration 011 is applied.
          </p>
        </div>
      ) : tickets.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-dashed border-line bg-surface-2 p-6 text-center">
          <MessageSquareText
            size={24}
            className="mx-auto text-subtle"
            aria-hidden="true"
          />
          <p className="mt-2 text-sm font-semibold text-muted">
            No tickets here
          </p>
        </div>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {tickets.map((ticket) => {
            const customer = customerById.get(ticket.customer_id);
            return (
              <li key={ticket.id}>
                <Link
                  href={`/admin/support/${ticket.id}`}
                  className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 shadow-sm transition hover:border-brand-300 dark:border-brand-900"
                >
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300">
                    <MessageSquareText size={18} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-content">
                      {ticket.subject}
                    </span>
                    <span className="block truncate text-[11px] text-muted">
                      {customer?.full_name?.trim() || "Customer"}
                      {customer?.phone ? ` · ${customer.phone}` : ""} ·{" "}
                      {formatDhakaDateTime(ticket.created_at)}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${SUPPORT_STATUS_BADGE[ticket.status]}`}
                  >
                    {SUPPORT_STATUS_LABEL[ticket.status]}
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

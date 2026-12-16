import {
  AlertTriangle,
  ArrowRight,
  Clock3,
  LifeBuoy,
  MessageSquareText,
  RotateCcw,
  Search,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import PageHeader from "@/components/admin/PageHeader";
import StatusPill from "@/components/admin/StatusPill";
import { requireSupport } from "@/lib/auth/require-support";
import { adminButton, adminCard } from "@/lib/ui/admin";
import { formatBdt, formatDhakaDateTime, formatNumber } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Support overview · ZingoDelivery" };

function ticketTone(status: string): "amber" | "brand" | "emerald" | "slate" {
  if (status === "open") return "amber";
  if (status === "in_progress") return "brand";
  if (status === "resolved") return "emerald";
  return "slate";
}

export default async function SupportOverviewPage() {
  const { supabase } = await requireSupport();

  const [
    openTickets,
    urgentTickets,
    activeOrders,
    requestedReturns,
    openIssues,
    recentTickets,
    priorityOrders,
  ] = await Promise.all([
    supabase
      .from("support_tickets")
      .select("id", { count: "exact", head: true })
      .in("status", ["open", "in_progress"]),
    supabase
      .from("support_tickets")
      .select("id", { count: "exact", head: true })
      .in("status", ["open", "in_progress"])
      .in("priority", ["high", "urgent"]),
    supabase
      .from("orders")
      .select("id", { count: "exact", head: true })
      .in("status", [
        "pending",
        "confirmed",
        "preparing",
        "ready_for_pickup",
        "out_for_delivery",
      ]),
    supabase
      .from("returns_refunds")
      .select("id", { count: "exact", head: true })
      .eq("status", "requested"),
    supabase
      .from("rider_issue_reports")
      .select("id", { count: "exact", head: true })
      .eq("status", "open"),
    supabase
      .from("support_tickets")
      .select("id, subject, status, priority, created_at")
      .in("status", ["open", "in_progress"])
      .order("created_at", { ascending: false })
      .limit(6),
    supabase
      .from("orders")
      .select("id, order_number, customer_name, status, total_payable, created_at")
      .in("status", [
        "pending",
        "confirmed",
        "preparing",
        "ready_for_pickup",
        "out_for_delivery",
      ])
      .order("created_at", { ascending: true })
      .limit(6),
  ]);

  const loadFailed = [
    openTickets,
    urgentTickets,
    activeOrders,
    requestedReturns,
    openIssues,
    recentTickets,
    priorityOrders,
  ].some((result) => Boolean(result.error));

  const kpis = [
    {
      label: "Open tickets",
      value: formatNumber(openTickets.count ?? 0),
      hint: `${formatNumber(urgentTickets.count ?? 0)} high or urgent`,
      href: "/support-desk/tickets",
      icon: MessageSquareText,
      tone: "bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-300",
    },
    {
      label: "Active orders",
      value: formatNumber(activeOrders.count ?? 0),
      hint: "In the delivery pipeline",
      href: "/support-desk/queue",
      icon: Clock3,
      tone: "bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300",
    },
    {
      label: "Return requests",
      value: formatNumber(requestedReturns.count ?? 0),
      hint: "Waiting for a decision",
      href: "/support-desk/queue",
      icon: RotateCcw,
      tone: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300",
    },
    {
      label: "Rider issue reports",
      value: formatNumber(openIssues.count ?? 0),
      hint: "Open field exceptions",
      href: "/support-desk/queue",
      icon: AlertTriangle,
      tone: "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300",
    },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Support desk"
        title="Customer care overview"
        description="Look up orders, resolve bounded delivery exceptions and answer customer tickets. Payouts, pricing and staff changes stay admin-only."
        action={
          <Link href="/support-desk/lookup" className={adminButton}>
            <Search size={15} aria-hidden="true" />
            Customer lookup
          </Link>
        }
      />

      {loadFailed && (
        <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          Some support figures could not be loaded. Refresh to retry.
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map(({ label, value, hint, href, icon: Icon, tone }) => (
          <Link key={label} href={href} className={`${adminCard} p-4 transition hover:border-brand-300`}>
            <span className={`inline-flex h-9 w-9 items-center justify-center rounded-xl ${tone}`}>
              <Icon size={17} aria-hidden="true" />
            </span>
            <p className="mt-3 text-[11px] font-bold uppercase tracking-wide text-muted">{label}</p>
            <p className="mt-0.5 text-2xl font-black tracking-tight text-content">{value}</p>
            <p className="mt-0.5 text-xs text-muted">{hint}</p>
          </Link>
        ))}
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <section className={`${adminCard} p-4 sm:p-5`}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-1.5 text-sm font-black uppercase tracking-wide text-muted">
              <LifeBuoy size={15} aria-hidden="true" />
              Open tickets
            </h2>
            <Link href="/support-desk/tickets" className="text-xs font-bold text-brand-700 hover:text-brand-800 dark:text-brand-300">
              View all
            </Link>
          </div>
          {(recentTickets.data ?? []).length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-line bg-surface-2 p-4 text-center text-xs text-muted">
              No open customer tickets. The inbox is clear.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {(recentTickets.data ?? []).map((ticket) => (
                <li key={ticket.id}>
                  <Link
                    href={`/support-desk/tickets/${ticket.id}`}
                    className="flex items-center gap-3 py-2.5 text-sm transition hover:text-brand-700 dark:hover:text-brand-300"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold text-content">{ticket.subject}</span>
                      <span className="block text-[11px] text-muted">{formatDhakaDateTime(ticket.created_at)}</span>
                    </span>
                    {ticket.priority !== "normal" && (
                      <StatusPill tone={ticket.priority === "urgent" ? "red" : ticket.priority === "high" ? "amber" : "slate"}>
                        {ticket.priority}
                      </StatusPill>
                    )}
                    <StatusPill tone={ticketTone(ticket.status)}>{ticket.status.replace("_", " ")}</StatusPill>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={`${adminCard} p-4 sm:p-5`}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-1.5 text-sm font-black uppercase tracking-wide text-muted">
              <Clock3 size={15} aria-hidden="true" />
              Oldest active orders
            </h2>
            <Link href="/support-desk/queue" className="text-xs font-bold text-brand-700 hover:text-brand-800 dark:text-brand-300">
              Exception queue
            </Link>
          </div>
          {(priorityOrders.data ?? []).length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-line bg-surface-2 p-4 text-center text-xs text-muted">
              No active orders in the pipeline.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {(priorityOrders.data ?? []).map((order) => (
                <li key={order.id}>
                  <Link
                    href={`/support-desk/orders/${order.id}`}
                    className="flex items-center gap-3 py-2.5 text-sm transition hover:text-brand-700 dark:hover:text-brand-300"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold text-content">{order.order_number}</span>
                      <span className="block text-[11px] text-muted">
                        {order.customer_name} · {formatDhakaDateTime(order.created_at)}
                      </span>
                    </span>
                    <span className="text-xs font-bold tabular-nums text-content">{formatBdt(Number(order.total_payable))}</span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-muted">
                      {order.status.replace(/_/g, " ")}
                      <ArrowRight size={12} aria-hidden="true" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

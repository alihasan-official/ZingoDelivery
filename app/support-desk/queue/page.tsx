import {
  AlertTriangle,
  ArrowRight,
  ClipboardList,
  RotateCcw,
  Timer,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import PageHeader from "@/components/admin/PageHeader";
import StatusPill from "@/components/admin/StatusPill";
import { requireSupport } from "@/lib/auth/require-support";
import { adminCard } from "@/lib/ui/admin";
import { formatBdt, formatDhakaDateTime, formatNumber } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Exception queue · Zingo Support" };

function ageLabel(iso: string): string {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 60) return `${minutes}m old`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m old`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h old`;
}

function orderTone(status: string): "amber" | "brand" | "emerald" | "red" | "slate" {
  if (status === "pending") return "amber";
  if (status === "delivered") return "emerald";
  if (status === "cancelled") return "red";
  if (status === "ready_for_pickup" || status === "out_for_delivery") return "brand";
  return "slate";
}

const ISSUE_LABEL: Record<string, string> = {
  customer_unavailable: "Customer unavailable",
  wrong_address: "Wrong address",
  item_issue: "Item issue",
  payment_issue: "Payment issue",
  accident: "Accident",
  other: "Other",
};

export default async function SupportQueuePage() {
  const { supabase } = await requireSupport();

  const [ordersResult, returnsResult, issuesResult, pendingTicketsResult] =
    await Promise.all([
      supabase
        .from("orders")
        .select("id, order_number, customer_name, customer_phone, status, total_payable, rider_id, created_at, trip_id")
        .in("status", [
          "pending",
          "confirmed",
          "preparing",
          "ready_for_pickup",
          "out_for_delivery",
        ])
        .order("created_at", { ascending: true })
        .limit(60),
      supabase
        .from("returns_refunds")
        .select("id, order_id, customer_id, type, reason, status, refund_amount, created_at")
        .eq("status", "requested")
        .order("created_at", { ascending: true })
        .limit(30),
      supabase
        .from("rider_issue_reports")
        .select("id, order_id, rider_id, category, note, status, created_at")
        .eq("status", "open")
        .order("created_at", { ascending: true })
        .limit(30),
      supabase
        .from("support_tickets")
        .select("id, subject, priority, created_at", { count: "exact" })
        .in("status", ["open", "in_progress"])
        .order("created_at", { ascending: true })
        .limit(5),
    ]);

  const orders = ordersResult.data ?? [];
  const returnRequests = returnsResult.data ?? [];
  const issueReports = issuesResult.data ?? [];

  const extraOrderIds = [
    ...new Set([
      ...returnRequests.map((request) => request.order_id),
      ...issueReports.map((report) => report.order_id),
    ]),
  ].filter((id) => !orders.some((order) => order.id === id));

  const { data: extraOrders, error: extraError } =
    extraOrderIds.length > 0
      ? await supabase
          .from("orders")
          .select("id, order_number, customer_name, status, total_payable")
          .in("id", extraOrderIds)
      : { data: [], error: null };

  const orderById = new Map(
    [...orders, ...(extraOrders ?? [])].map((order) => [order.id, order]),
  );

  const loadFailed = [ordersResult, returnsResult, issuesResult, pendingTicketsResult, { error: extraError }].some(
    (result) => Boolean(result.error),
  );

  return (
    <div>
      <PageHeader
        eyebrow="Support desk"
        title="Exception queue"
        description="Active orders, return requests and rider field reports that may need a support decision."
      />

      {loadFailed && (
        <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          Some queue data could not be loaded. Refresh to retry.
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className={`${adminCard} p-3`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Active orders</p>
          <p className="text-xl font-black text-content">{formatNumber(orders.length)}</p>
        </div>
        <div className={`${adminCard} p-3`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Returns waiting</p>
          <p className="text-xl font-black text-amber-700 dark:text-amber-300">{formatNumber(returnRequests.length)}</p>
        </div>
        <div className={`${adminCard} p-3`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Open issue reports</p>
          <p className="text-xl font-black text-red-700 dark:text-red-300">{formatNumber(issueReports.length)}</p>
        </div>
      </div>

      <section className={`${adminCard} mt-5 p-4 sm:p-5`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-sm font-black uppercase tracking-wide text-muted">
            <ClipboardList size={15} aria-hidden="true" />
            Orders in progress
          </h2>
          <span className="text-[11px] text-muted">Oldest first</span>
        </div>
        {orders.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-line bg-surface-2 p-4 text-center text-xs text-muted">
            No active orders right now.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {orders.map((order) => (
              <li key={order.id}>
                <Link
                  href={`/support-desk/orders/${order.id}`}
                  className="flex flex-wrap items-center gap-3 py-3 text-sm transition hover:text-brand-700 dark:hover:text-brand-300"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold text-content">{order.order_number}</span>
                    <span className="block text-[11px] text-muted">
                      {order.customer_name} · {order.customer_phone} · {formatDhakaDateTime(order.created_at)}
                    </span>
                  </span>
                  <span className="text-xs font-bold tabular-nums text-content">{formatBdt(Number(order.total_payable))}</span>
                  <StatusPill tone={orderTone(order.status)}>{order.status.replace(/_/g, " ")}</StatusPill>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted">
                    <Timer size={12} aria-hidden="true" />
                    {ageLabel(order.created_at)}
                  </span>
                  <ArrowRight size={14} className="text-subtle" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <section className={`${adminCard} p-4 sm:p-5`}>
          <h2 className="flex items-center gap-1.5 text-sm font-black uppercase tracking-wide text-muted">
            <RotateCcw size={15} aria-hidden="true" />
            Return requests
          </h2>
          {returnRequests.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-line bg-surface-2 p-4 text-center text-xs text-muted">
              No return requests waiting.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {returnRequests.map((request) => {
                const order = orderById.get(request.order_id);
                return (
                  <li key={request.id}>
                    <Link
                      href={`/support-desk/orders/${request.order_id}#returns`}
                      className="flex flex-wrap items-center gap-2 py-3 text-sm transition hover:text-brand-700 dark:hover:text-brand-300"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold text-content">
                          {order?.order_number ?? `Order ${request.order_id.slice(0, 8)}`}
                        </span>
                        <span className="block truncate text-[11px] text-muted">
                          {request.type === "return" ? "Return" : "Cancellation"} · {request.reason}
                        </span>
                      </span>
                      <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                        {formatBdt(Number(request.refund_amount))}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className={`${adminCard} p-4 sm:p-5`}>
          <h2 className="flex items-center gap-1.5 text-sm font-black uppercase tracking-wide text-muted">
            <AlertTriangle size={15} aria-hidden="true" />
            Rider issue reports
          </h2>
          {issueReports.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-line bg-surface-2 p-4 text-center text-xs text-muted">
              No open rider issue reports.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {issueReports.map((report) => {
                const order = orderById.get(report.order_id);
                return (
                  <li key={report.id}>
                    <Link
                      href={`/support-desk/orders/${report.order_id}`}
                      className="flex flex-wrap items-center gap-2 py-3 text-sm transition hover:text-brand-700 dark:hover:text-brand-300"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold text-content">
                          {order?.order_number ?? `Order ${report.order_id.slice(0, 8)}`} ·{" "}
                          {ISSUE_LABEL[report.category] ?? report.category}
                        </span>
                        <span className="block truncate text-[11px] text-muted">
                          {report.note || "No extra note"} · {formatDhakaDateTime(report.created_at)}
                        </span>
                      </span>
                      <StatusPill tone="red">open</StatusPill>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <section className={`${adminCard} mt-5 flex flex-wrap items-center justify-between gap-3 p-4`}>
        <div>
          <p className="text-sm font-bold text-content">Tickets waiting for a first response</p>
          <p className="mt-0.5 text-xs text-muted">
            {formatNumber(pendingTicketsResult.count ?? 0)} open or in-progress customer conversations.
          </p>
        </div>
        <Link
          href="/support-desk/tickets"
          className="text-xs font-bold text-brand-700 hover:text-brand-800 dark:text-brand-300"
        >
          Open ticket inbox
        </Link>
      </section>
    </div>
  );
}

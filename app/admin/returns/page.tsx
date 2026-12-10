import {
  Banknote,
  CheckCircle2,
  ClipboardList,
  ImageIcon,
  RotateCcw,
  XCircle,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import {
  ApproveReturnForm,
  MarkRefundedForm,
  RejectReturnForm,
} from "@/components/admin/returns/ReturnReviewActions";
import PageHeader from "@/components/admin/PageHeader";
import StatusPill, { type StatusTone } from "@/components/admin/StatusPill";
import OrderStatusPill from "@/components/storefront/OrderStatusPill";
import { requireAdmin } from "@/lib/auth/require-admin";
import { adminButtonSecondary, adminCard } from "@/lib/ui/admin";
import {
  formatBdt,
  formatDhakaDateTime,
  formatNumber,
} from "@/lib/utils/format";
import type {
  OrderRow,
  ReturnRequestRow,
  ReturnRequestStatus,
} from "@/types/database";

export const metadata: Metadata = { title: "Returns · Zingo Admin" };

type Filter = "all" | ReturnRequestStatus;

type OrderSummary = Pick<
  OrderRow,
  | "id"
  | "order_number"
  | "customer_name"
  | "customer_phone"
  | "total_payable"
  | "status"
  | "delivered_at"
>;

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All requests" },
  { value: "requested", label: "Awaiting review" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "refunded", label: "Refunded" },
];

const STATUS_META: Record<
  ReturnRequestStatus,
  { label: string; tone: StatusTone }
> = {
  requested: { label: "Awaiting review", tone: "amber" },
  approved: { label: "Approved", tone: "blue" },
  rejected: { label: "Rejected", tone: "red" },
  refunded: { label: "Refunded", tone: "emerald" },
};

function parseFilter(value: string | undefined): Filter {
  return value === "requested" ||
    value === "approved" ||
    value === "rejected" ||
    value === "refunded"
    ? value
    : "all";
}

function chunk<T>(values: T[], size: number): T[][] {
  const output: T[][] = [];

  for (let index = 0; index < values.length; index += size) {
    output.push(values.slice(index, index + size));
  }

  return output;
}

function isHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value);
}

function sumRefunds(rows: ReturnRequestRow[]): number {
  return rows.reduce((sum, row) => sum + Number(row.refund_amount), 0);
}

export default async function AdminReturnsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const filter = parseFilter(status);
  const { supabase } = await requireAdmin();

  const { data: requestRows, error: requestsError } = await supabase
    .from("returns_refunds")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);

  const allRows = requestRows ?? [];
  const orderIds = [...new Set(allRows.map((row) => row.order_id))];

  const orders: OrderSummary[] = [];
  let ordersError: string | null = null;

  for (const ids of chunk(orderIds, 100)) {
    const { data, error } = await supabase
      .from("orders")
      .select(
        "id, order_number, customer_name, customer_phone, total_payable, status, delivered_at",
      )
      .in("id", ids);

    if (error) {
      ordersError = error.message;
      break;
    }

    orders.push(...(data ?? []));
  }

  const orderById = new Map(orders.map((order) => [order.id, order]));
  const loadError = requestsError?.message ?? ordersError;

  const requestedRows = allRows.filter((row) => row.status === "requested");
  const approvedRows = allRows.filter((row) => row.status === "approved");
  const refundedRows = allRows.filter((row) => row.status === "refunded");
  const rejectedRows = allRows.filter((row) => row.status === "rejected");

  const approvedTotal = sumRefunds(approvedRows);
  const refundedTotal = sumRefunds(refundedRows);

  const counts: Record<Filter, number> = {
    all: allRows.length,
    requested: requestedRows.length,
    approved: approvedRows.length,
    rejected: rejectedRows.length,
    refunded: refundedRows.length,
  };

  const rows =
    filter === "all" ? allRows : allRows.filter((row) => row.status === filter);

  return (
    <div>
      <PageHeader
        eyebrow="Operations"
        title="Returns desk"
        description="Review return and cancellation requests, inspect proof, and control COD refunds."
        action={
          <Link href="/admin/orders" className={adminButtonSecondary}>
            <ClipboardList size={15} aria-hidden="true" />
            Orders
          </Link>
        }
      />

      {loadError && (
        <p
          role="alert"
          className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          Some return requests could not be fully loaded. Refresh to retry.
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className={`${adminCard} p-4`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Awaiting review
          </p>
          <p className="mt-1 text-2xl font-black tracking-tight text-amber-700">
            {formatNumber(requestedRows.length)}
          </p>
          <p className="text-xs text-slate-500">
            Requests needing an approve or reject decision
          </p>
        </div>
        <div className={`${adminCard} p-4`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Approved · cash pending
          </p>
          <p className="mt-1 text-2xl font-black tracking-tight text-sky-700">
            {formatBdt(approvedTotal)}
          </p>
          <p className="text-xs text-slate-500">
            {formatNumber(approvedRows.length)} approved request
            {approvedRows.length === 1 ? "" : "s"} awaiting handover
          </p>
        </div>
        <div className={`${adminCard} p-4`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Refunded to date
          </p>
          <p className="mt-1 text-2xl font-black tracking-tight text-emerald-700">
            {formatBdt(refundedTotal)}
          </p>
          <p className="text-xs text-slate-500">
            {formatNumber(refundedRows.length)} completed ·{" "}
            {formatNumber(rejectedRows.length)} rejected
          </p>
        </div>
      </div>

      <div className="mt-5 -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {FILTERS.map((tab) => {
          const active = filter === tab.value;
          const href =
            tab.value === "all"
              ? "/admin/returns"
              : `/admin/returns?status=${tab.value}`;

          return (
            <Link
              key={tab.value}
              href={href}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                active
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:border-brand-300 hover:text-brand-700"
              }`}
            >
              {tab.label} · {counts[tab.value]}
            </Link>
          );
        })}
      </div>

      {rows.length === 0 ? (
        <div className={`${adminCard} mt-3 px-6 py-14 text-center`}>
          <RotateCcw
            size={30}
            className="mx-auto text-slate-400"
            aria-hidden="true"
          />
          <p className="mt-3 text-sm font-semibold text-slate-900">
            {filter === "all"
              ? "No return requests yet"
              : "Nothing in this bucket"}
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
            Cancelled orders land here automatically. Customer return requests
            appear as soon as they are submitted.
          </p>
        </div>
      ) : (
        <ul className="mt-3 space-y-3">
          {rows.map((row) => {
            const order = orderById.get(row.order_id);
            const meta = STATUS_META[row.status];
            const refund = Number(row.refund_amount);
            const maxAmount = order ? Number(order.total_payable) : 0;

            return (
              <li key={row.id} className={`${adminCard} p-4`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {order ? (
                        <Link
                          href={`/admin/orders/${order.id}`}
                          className="text-sm font-black tracking-tight text-slate-900 hover:text-brand-700"
                        >
                          {order.order_number}
                        </Link>
                      ) : (
                        <span className="text-sm font-black text-slate-900">
                          Order removed
                        </span>
                      )}
                      <StatusPill
                        tone={row.type === "return" ? "brand" : "slate"}
                      >
                        {row.type === "return" ? "Return" : "Cancellation"}
                      </StatusPill>
                      <StatusPill tone={meta.tone}>{meta.label}</StatusPill>
                      {order && <OrderStatusPill status={order.status} />}
                    </div>

                    <p className="mt-1 text-xs text-slate-500">
                      {order?.customer_name ?? "Customer"} ·{" "}
                      {order?.customer_phone ?? "No phone"} · Requested{" "}
                      {formatDhakaDateTime(row.created_at)}
                    </p>
                    {order?.delivered_at && (
                      <p className="text-[11px] text-slate-400">
                        Delivered {formatDhakaDateTime(order.delivered_at)}
                      </p>
                    )}
                  </div>

                  <div className="text-right">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                      Refund
                    </p>
                    <p className="text-lg font-black text-slate-900">
                      {refund > 0 ? formatBdt(refund) : "No cash"}
                    </p>
                    {order && (
                      <p className="text-[11px] text-slate-400">
                        Order total {formatBdt(Number(order.total_payable))}
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    Customer reason
                  </p>
                  <p className="mt-0.5 text-sm text-slate-700">{row.reason}</p>
                </div>

                {row.proof_image_url && (
                  <div className="mt-2 flex items-center gap-2">
                    {isHttpUrl(row.proof_image_url) ? (
                      <a
                        href={row.proof_image_url}
                        target="_blank"
                        rel="noreferrer"
                        className="group inline-flex items-center gap-2"
                      >
                        <img
                          src={row.proof_image_url}
                          alt={`Proof for ${order?.order_number ?? "return request"}`}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="h-20 w-20 rounded-xl border border-slate-200 object-cover transition group-hover:opacity-90"
                        />
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 group-hover:text-brand-800">
                          <ImageIcon size={13} aria-hidden="true" />
                          Open proof photo
                        </span>
                      </a>
                    ) : (
                      <a
                        href={row.proof_image_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <ImageIcon size={13} aria-hidden="true" />
                        Open proof attachment
                      </a>
                    )}
                  </div>
                )}

                {row.admin_decision_note && (
                  <p className="mt-2 flex items-start gap-1.5 text-xs text-slate-600">
                    <CheckCircle2
                      size={13}
                      className="mt-0.5 shrink-0 text-slate-400"
                      aria-hidden="true"
                    />
                    {row.admin_decision_note}
                  </p>
                )}

                {row.status === "requested" && (
                  <div className="mt-3 grid gap-3 border-t border-slate-100 pt-3 md:grid-cols-2">
                    <div>
                      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-emerald-700">
                        Approve return
                      </p>
                      <ApproveReturnForm
                        returnId={row.id}
                        orderId={row.order_id}
                        maxAmount={maxAmount}
                      />
                    </div>
                    <div>
                      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-red-700">
                        Reject return
                      </p>
                      <RejectReturnForm
                        returnId={row.id}
                        orderId={row.order_id}
                      />
                      <p className="mt-2 flex items-start gap-1 text-[11px] text-slate-500">
                        <XCircle
                          size={12}
                          className="mt-0.5 shrink-0"
                          aria-hidden="true"
                        />
                        Rejecting closes the request with no refund.
                      </p>
                    </div>
                  </div>
                )}

                {row.status === "approved" && (
                  <div className="mt-3 border-t border-slate-100 pt-3">
                    <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-amber-700">
                      <Banknote size={13} aria-hidden="true" />
                      Hand back the cash
                    </p>
                    <MarkRefundedForm
                      returnId={row.id}
                      orderId={row.order_id}
                    />
                  </div>
                )}

                {(row.status === "rejected" || row.status === "refunded") && (
                  <p className="mt-3 flex items-center gap-1.5 border-t border-slate-100 pt-2 text-xs font-semibold text-slate-500">
                    {row.status === "refunded" ? (
                      <CheckCircle2
                        size={14}
                        className="text-emerald-600"
                        aria-hidden="true"
                      />
                    ) : (
                      <XCircle
                        size={14}
                        className="text-red-500"
                        aria-hidden="true"
                      />
                    )}
                    {row.status === "refunded"
                      ? "Closed · cash handed back to the customer."
                      : "Closed · no refund issued."}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

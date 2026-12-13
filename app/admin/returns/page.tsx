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

function sumRefunds(rows: { refund_amount: number }[]): number {
  return rows.reduce((sum, row) => sum + Number(row.refund_amount), 0);
}

const PAGE_SIZE = 50;

export default async function AdminReturnsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  const { status, page: pageParam } = await searchParams;
  const filter = parseFilter(status);
  const page = Math.max(
    1,
    Number.parseInt(pageParam ?? "1", 10) || 1,
  );
  const { supabase } = await requireAdmin();

  // Exact tab counts (head queries) instead of counting a capped fetch.
  const countFor = async (value: Filter) => {
    let query = supabase
      .from("returns_refunds")
      .select("*", { count: "exact", head: true });
    if (value !== "all") {
      query = query.eq("status", value);
    }
    return query;
  };
  const [allCount, requestedCount, approvedCount, rejectedCount, refundedCount] =
    await Promise.all([
      countFor("all"),
      countFor("requested"),
      countFor("approved"),
      countFor("rejected"),
      countFor("refunded"),
    ]);
  const countsError =
    allCount.error ??
    requestedCount.error ??
    approvedCount.error ??
    rejectedCount.error ??
    refundedCount.error;
  const counts: Record<Filter, number> = {
    all: allCount.count ?? 0,
    requested: requestedCount.count ?? 0,
    approved: approvedCount.count ?? 0,
    rejected: rejectedCount.count ?? 0,
    refunded: refundedCount.count ?? 0,
  };

  // KPI sums need every row: page through lightweight columns in
  // 1000-row ranges so totals stay exact past the PostgREST cap.
  const lightweight: { status: ReturnRequestStatus; refund_amount: number }[] =
    [];
  let sumsError: string | null = null;
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase
      .from("returns_refunds")
      .select("status, refund_amount")
      .range(offset, offset + 999);
    if (error) {
      sumsError = error.message;
      break;
    }
    lightweight.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  const approvedTotal = sumRefunds(
    lightweight.filter((row) => row.status === "approved"),
  );
  const refundedTotal = sumRefunds(
    lightweight.filter((row) => row.status === "refunded"),
  );

  // Rendered page: server-side status filter + range pagination.
  let pageQuery = supabase
    .from("returns_refunds")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false });
  if (filter !== "all") {
    pageQuery = pageQuery.eq("status", filter);
  }
  const {
    data: rowsData,
    count: totalCount,
    error: pageError,
  } = await pageQuery.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  const rows: ReturnRequestRow[] = rowsData ?? [];
  const totalPages = Math.max(
    1,
    Math.ceil((totalCount ?? 0) / PAGE_SIZE),
  );

  const orderIds = [...new Set(rows.map((row) => row.order_id))];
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
  const loadError =
    countsError?.message ?? sumsError ?? pageError?.message ?? ordersError;

  const hrefForPage = (target: number): string => {
    const params = new URLSearchParams();
    if (filter !== "all") params.set("status", filter);
    if (target > 1) params.set("page", String(target));
    const queryString = params.toString();
    return queryString ? `/admin/returns?${queryString}` : "/admin/returns";
  };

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
          className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-200 dark:border-red-900"
        >
          Some return requests could not be fully loaded. Refresh to retry.
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className={`${adminCard} p-4`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
            Awaiting review
          </p>
          <p className="mt-1 text-2xl font-black tracking-tight text-amber-700">
            {formatNumber(counts.requested)}
          </p>
          <p className="text-xs text-muted">
            Requests needing an approve or reject decision
          </p>
        </div>
        <div className={`${adminCard} p-4`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
            Approved · cash pending
          </p>
          <p className="mt-1 text-2xl font-black tracking-tight text-sky-700">
            {formatBdt(approvedTotal)}
          </p>
          <p className="text-xs text-muted">
            {formatNumber(counts.approved)} approved request
            {counts.approved === 1 ? "" : "s"} awaiting handover
          </p>
        </div>
        <div className={`${adminCard} p-4`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
            Refunded to date
          </p>
          <p className="mt-1 text-2xl font-black tracking-tight text-emerald-700">
            {formatBdt(refundedTotal)}
          </p>
          <p className="text-xs text-muted">
            {formatNumber(counts.refunded)} completed ·{" "}
            {formatNumber(counts.rejected)} rejected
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
                  ? "border-content bg-content text-canvas"
                  : "border-line bg-surface text-muted hover:border-brand-300 hover:text-brand-700 dark:border-brand-900"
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
            className="mx-auto text-subtle"
            aria-hidden="true"
          />
          <p className="mt-3 text-sm font-semibold text-content">
            {filter === "all"
              ? "No return requests yet"
              : "Nothing in this bucket"}
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">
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
                          className="text-sm font-black tracking-tight text-content hover:text-brand-700"
                        >
                          {order.order_number}
                        </Link>
                      ) : (
                        <span className="text-sm font-black text-content">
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

                    <p className="mt-1 text-xs text-muted">
                      {order?.customer_name ?? "Customer"} ·{" "}
                      {order?.customer_phone ?? "No phone"} · Requested{" "}
                      {formatDhakaDateTime(row.created_at)}
                    </p>
                    {order?.delivered_at && (
                      <p className="text-[11px] text-subtle">
                        Delivered {formatDhakaDateTime(order.delivered_at)}
                      </p>
                    )}
                  </div>

                  <div className="text-right">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
                      Refund
                    </p>
                    <p className="text-lg font-black text-content">
                      {refund > 0 ? formatBdt(refund) : "No cash"}
                    </p>
                    {order && (
                      <p className="text-[11px] text-subtle">
                        Order total {formatBdt(Number(order.total_payable))}
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-3 rounded-xl bg-surface-2 px-3 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
                    Customer reason
                  </p>
                  <p className="mt-0.5 text-sm text-muted">{row.reason}</p>
                </div>

                {row.proof_image_url && (
                  <div className="mt-2 flex items-center gap-2">
                    {isHttpUrl(row.proof_image_url) ? (
                      <a
                        href={row.proof_image_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group inline-flex items-center gap-2"
                      >
                        <img
                          src={row.proof_image_url}
                          alt={`Proof for ${order?.order_number ?? "return request"}`}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="h-20 w-20 rounded-xl border border-line object-cover transition group-hover:opacity-90"
                        />
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 group-hover:text-brand-800">
                          <ImageIcon size={13} aria-hidden="true" />
                          Open proof photo
                        </span>
                      </a>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-semibold text-muted">
                        <ImageIcon size={13} aria-hidden="true" />
                        Proof attachment on file (link unavailable)
                      </span>
                    )}
                  </div>
                )}

                {row.admin_decision_note && (
                  <p className="mt-2 flex items-start gap-1.5 text-xs text-muted">
                    <CheckCircle2
                      size={13}
                      className="mt-0.5 shrink-0 text-subtle"
                      aria-hidden="true"
                    />
                    {row.admin_decision_note}
                  </p>
                )}

                {row.status === "requested" && (
                  <div className="mt-3 grid gap-3 border-t border-line pt-3 md:grid-cols-2">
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
                      <p className="mt-2 flex items-start gap-1 text-[11px] text-muted">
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
                  <div className="mt-3 border-t border-line pt-3">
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
                  <p className="mt-3 flex items-center gap-1.5 border-t border-line pt-2 text-xs font-semibold text-muted">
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

      {totalPages > 1 && (
        <nav
          aria-label="Return requests pages"
          className="mt-5 flex items-center justify-between gap-3"
        >
          <p className="text-xs text-muted">
            Page {page} of {totalPages} · {formatNumber(totalCount ?? 0)}{" "}
            requests
          </p>
          <div className="flex gap-2">
            {page > 1 ? (
              <Link href={hrefForPage(page - 1)} className={adminButtonSecondary}>
                Previous
              </Link>
            ) : (
              <span className="inline-flex cursor-not-allowed items-center rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs font-semibold text-subtle">
                Previous
              </span>
            )}
            {page < totalPages ? (
              <Link href={hrefForPage(page + 1)} className={adminButtonSecondary}>
                Next
              </Link>
            ) : (
              <span className="inline-flex cursor-not-allowed items-center rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs font-semibold text-subtle">
                Next
              </span>
            )}
          </div>
        </nav>
      )}
    </div>
  );
}

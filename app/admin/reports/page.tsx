import {
  Bike,
  Boxes,
  Layers,
  Package,
  ReceiptText,
  RotateCcw,
  ShoppingBag,
  Store,
  TrendingUp,
  Truck,
  type LucideIcon,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import PageHeader from "@/components/admin/PageHeader";
import ReportsCsvExport from "@/components/admin/reports/ReportsCsvExport";
import { requireAdmin, type AdminContext } from "@/lib/auth/require-admin";
import { resolveReportRange } from "@/lib/reports/range";
import {
  EMPTY_SOURCE_BREAKDOWN,
  type ReportCsvPayload,
  type ReportMetricRow,
  type ReportSourceRow,
  type SourceBreakdown,
} from "@/lib/reports/types";
import { adminButton, adminCard, adminInput } from "@/lib/ui/admin";
import {
  addDaysIso,
  formatBdt,
  formatDhakaDate,
  formatNumber,
} from "@/lib/utils/format";
import type {
  FulfillmentTaskRow,
  OrderItemRow,
  OrderRow,
  ReturnRequestRow,
} from "@/types/database";

export const metadata: Metadata = { title: "Reports · Zingo Admin" };

type Supabase = AdminContext["supabase"];

type DeliveredOrder = Pick<
  OrderRow,
  | "id"
  | "zone_base_fee"
  | "distance_surcharge"
  | "rider_cost"
  | "packaging_cost"
  | "delivered_at"
>;

type DeliveredItem = Pick<
  OrderItemRow,
  "id" | "order_id" | "quantity" | "unit_price"
>;

type DeliveredTask = Pick<
  FulfillmentTaskRow,
  | "id"
  | "order_id"
  | "order_item_id"
  | "quantity"
  | "unit_purchase_cost"
  | "source_type"
>;

type RefundRow = Pick<
  ReturnRequestRow,
  "id" | "order_id" | "refund_amount" | "status"
>;

type QueryPage<T> = {
  data: T[] | null;
  error: { message: string } | null;
};

const PAGE_SIZE = 1000;
const ID_CHUNK_SIZE = 150;

type MetricTone = "revenue" | "cost" | "refund";

const METRIC_TONES: Record<MetricTone, string> = {
  revenue: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200",
  cost: "bg-surface-2 text-muted",
  refund: "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-200",
};

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function chunk<T>(values: T[], size: number): T[][] {
  const output: T[][] = [];

  for (let index = 0; index < values.length; index += size) {
    output.push(values.slice(index, index + size));
  }

  return output;
}

async function collectPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<QueryPage<T>>,
): Promise<{ rows: T[]; error: string | null }> {
  const rows: T[] = [];
  let start = 0;

  for (;;) {
    const { data, error } = await fetchPage(start, start + PAGE_SIZE - 1);

    if (error) {
      return { rows, error: error.message };
    }

    const batch = data ?? [];
    rows.push(...batch);

    if (batch.length < PAGE_SIZE) {
      return { rows, error: null };
    }

    start += PAGE_SIZE;
  }
}

async function loadDeliveredOrders(
  supabase: Supabase,
  fromIso: string,
  toIso: string,
) {
  return collectPages<DeliveredOrder>((from, to) =>
    supabase
      .from("orders")
      .select(
        "id, zone_base_fee, distance_surcharge, rider_cost, packaging_cost, delivered_at",
      )
      .eq("status", "delivered")
      .gte("delivered_at", fromIso)
      .lt("delivered_at", toIso)
      .order("id", { ascending: true })
      .range(from, to),
  );
}

function sourceRow(label: string, data: SourceBreakdown): ReportSourceRow {
  const revenue = round2(data.revenue);
  const cogs = round2(data.cogs);

  return {
    label,
    units: data.units,
    revenue,
    cogs,
    gross: round2(revenue - cogs),
  };
}

export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}) {
  const params = await searchParams;
  const range = resolveReportRange(params);
  const { supabase } = await requireAdmin();

  const orderResult = await loadDeliveredOrders(
    supabase,
    range.fromIso,
    range.toIso,
  );
  const orders = orderResult.rows;
  const orderIds = orders.map((order) => order.id);

  const items: DeliveredItem[] = [];
  const tasks: DeliveredTask[] = [];
  const refunds: RefundRow[] = [];
  let detailError: string | null = null;

  for (const ids of chunk(orderIds, ID_CHUNK_SIZE)) {
    const [itemBatch, taskBatch, refundBatch] = await Promise.all([
      collectPages<DeliveredItem>((from, to) =>
        supabase
          .from("order_items")
          .select("id, order_id, quantity, unit_price")
          .in("order_id", ids)
          .order("id", { ascending: true })
          .range(from, to),
      ),
      collectPages<DeliveredTask>((from, to) =>
        supabase
          .from("fulfillment_tasks")
          .select(
            "id, order_id, order_item_id, quantity, unit_purchase_cost, source_type",
          )
          .in("order_id", ids)
          .order("id", { ascending: true })
          .range(from, to),
      ),
      collectPages<RefundRow>((from, to) =>
        supabase
          .from("returns_refunds")
          .select("id, order_id, refund_amount, status")
          .in("order_id", ids)
          .in("status", ["approved", "refunded"])
          .order("id", { ascending: true })
          .range(from, to),
      ),
    ]);

    items.push(...itemBatch.rows);
    tasks.push(...taskBatch.rows);
    refunds.push(...refundBatch.rows);
    detailError ??=
      itemBatch.error ?? taskBatch.error ?? refundBatch.error;
  }

  const loadError = orderResult.error ?? detailError;
  const orderCount = orders.length;

  const { data: platformFeeRowsRaw } = await supabase
    .from("platform_fee_submissions" as never)
    .select("rider_id, day, delivered_count, amount, submitted_at")
    .gte("day", range.fromIso.slice(0, 10))
    .lte("day", range.toIso.slice(0, 10))
    .order("day", { ascending: false });
  const platformFeeRows = (platformFeeRowsRaw ?? []) as unknown as Array<{
    rider_id: string;
    day: string;
    delivered_count: number;
    amount: number;
    submitted_at: string;
  }>;
  const riderIds = Array.from(new Set(platformFeeRows.map((r) => r.rider_id)));
  const { data: riderProfiles } = riderIds.length > 0
    ? await supabase.from("profiles").select("id, full_name, phone").in("id", riderIds)
    : { data: [] as Array<{ id: string; full_name: string | null; phone: string | null }> };
  const riderNameById = new Map(
    (riderProfiles ?? []).map((p) => [p.id, p.full_name || p.phone || p.id.slice(0, 8)]),
  );

  let productRevenue = 0;
  let productCogs = 0;
  let deliveryRevenue = 0;
  let riderCost = 0;
  let packagingCost = 0;
  let approvedRefunds = 0;

  for (const order of orders) {
    deliveryRevenue +=
      Number(order.zone_base_fee) + Number(order.distance_surcharge);
    riderCost += Number(order.rider_cost);
    packagingCost += Number(order.packaging_cost);
  }

  const priceByItemId = new Map<string, number>();

  for (const item of items) {
    const unitPrice = Number(item.unit_price);
    priceByItemId.set(item.id, unitPrice);
    productRevenue += Number(item.quantity) * unitPrice;
  }

  const sourceTotals: Record<"own" | "supplier", SourceBreakdown> = {
    own: { ...EMPTY_SOURCE_BREAKDOWN },
    supplier: { ...EMPTY_SOURCE_BREAKDOWN },
  };

  for (const task of tasks) {
    const quantity = Number(task.quantity);
    const unitCost = Number(task.unit_purchase_cost);
    const unitPrice = priceByItemId.get(task.order_item_id) ?? 0;
    const bucket = sourceTotals[task.source_type];

    productCogs += quantity * unitCost;
    bucket.units += quantity;
    bucket.revenue += quantity * unitPrice;
    bucket.cogs += quantity * unitCost;
  }

  for (const refund of refunds) {
    approvedRefunds += Number(refund.refund_amount);
  }

  const totals = {
    productRevenue: round2(productRevenue),
    productCogs: round2(productCogs),
    deliveryRevenue: round2(deliveryRevenue),
    riderCost: round2(riderCost),
    packagingCost: round2(packagingCost),
    approvedRefunds: round2(approvedRefunds),
  };

  const grossContribution = round2(
    totals.productRevenue +
      totals.deliveryRevenue -
      totals.productCogs -
      totals.riderCost -
      totals.packagingCost -
      totals.approvedRefunds,
  );

  const totalRevenue = totals.productRevenue + totals.deliveryRevenue;
  const netMargin =
    totalRevenue > 0 ? (grossContribution / totalRevenue) * 100 : 0;

  const sourceRows: ReportSourceRow[] = [
    sourceRow("Own stock", sourceTotals.own),
    sourceRow("Supplier stock", sourceTotals.supplier),
  ];

  const metrics: ReportMetricRow[] = [
    { label: "Product revenue", value: totals.productRevenue },
    { label: "Product COGS", value: totals.productCogs },
    { label: "Delivery revenue", value: totals.deliveryRevenue },
    { label: "Rider cost", value: totals.riderCost },
    { label: "Packaging cost", value: totals.packagingCost },
    { label: "Approved refunds", value: totals.approvedRefunds },
    { label: "Gross contribution", value: grossContribution },
  ];

  const metricCards: {
    label: string;
    value: number;
    hint: string;
    tone: MetricTone;
    icon: LucideIcon;
  }[] = [
    {
      label: "Product revenue",
      value: totals.productRevenue,
      hint: "Item value on delivered orders",
      tone: "revenue",
      icon: ShoppingBag,
    },
    {
      label: "Product COGS",
      value: totals.productCogs,
      hint: "Purchase cost of stock fulfilled",
      tone: "cost",
      icon: Boxes,
    },
    {
      label: "Delivery revenue",
      value: totals.deliveryRevenue,
      hint: "Zone fees plus distance surcharges",
      tone: "revenue",
      icon: Truck,
    },
    {
      label: "Rider cost",
      value: totals.riderCost,
      hint: "Delivery payout recorded per order",
      tone: "cost",
      icon: Bike,
    },
    {
      label: "Packaging cost",
      value: totals.packagingCost,
      hint: "Packing materials per order",
      tone: "cost",
      icon: Layers,
    },
    {
      label: "Approved refunds",
      value: totals.approvedRefunds,
      hint: "Approved and refunded returns",
      tone: "refund",
      icon: RotateCcw,
    },
  ];

  const rangeDetail = `${formatDhakaDate(range.fromIso)} – ${formatDhakaDate(
    addDaysIso(range.toIso, -1),
  )}`;

  const csvPayload: ReportCsvPayload = {
    rangeLabel: range.label,
    rangeDetail,
    orderCount,
    metrics,
    sources: sourceRows,
  };

  const presets: { key: "today" | "7d" | "30d"; label: string }[] = [
    { key: "today", label: "Today" },
    { key: "7d", label: "Last 7 days" },
    { key: "30d", label: "Last 30 days" },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Insights"
        title="Financial report"
        description="Delivered-order revenue, sourcing costs, delivery costs, and refunds in one place."
        action={<ReportsCsvExport payload={csvPayload} />}
      />

      <section className={`${adminCard} p-3`}>
        <div className="flex flex-wrap items-end gap-2">
          {presets.map((preset) => {
            const active = range.key === preset.key;

            return (
              <Link
                key={preset.key}
                href={`/admin/reports?range=${preset.key}`}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "border-content bg-content text-canvas"
                    : "border-line bg-surface text-muted hover:border-brand-300 hover:text-brand-700 dark:border-brand-900"
                }`}
              >
                {preset.label}
              </Link>
            );
          })}

          <form
            method="get"
            action="/admin/reports"
            className="flex flex-wrap items-end gap-2 sm:ml-auto"
          >
            <input type="hidden" name="range" value="custom" />
            <div className="w-36">
              <label
                htmlFor="report-from"
                className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted"
              >
                From
              </label>
              <input
                id="report-from"
                type="date"
                name="from"
                required
                defaultValue={range.fromDate ?? ""}
                className={adminInput}
              />
            </div>
            <div className="w-36">
              <label
                htmlFor="report-to"
                className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted"
              >
                To
              </label>
              <input
                id="report-to"
                type="date"
                name="to"
                required
                defaultValue={range.toDate ?? ""}
                className={adminInput}
              />
            </div>
            <button type="submit" className={adminButton}>
              Apply custom
            </button>
          </form>
        </div>

        <p className="mt-2 text-xs text-muted">
          {rangeDetail} · {formatNumber(orderCount)} delivered order
          {orderCount === 1 ? "" : "s"} · Times shown in Asia/Dhaka
        </p>
      </section>

      {range.invalidCustom && (
        <p
          role="alert"
          className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-900"
        >
          Pick a valid custom range with the start date on or before the end
          date. Showing the last 30 days instead.
        </p>
      )}

      {loadError && (
        <p
          role="alert"
          className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-200 dark:border-red-900"
        >
          Some report figures could not be loaded. Refresh to retry.
        </p>
      )}

      <section
        className={`${adminCard} mt-3 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between`}
      >
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-muted">
            <TrendingUp size={14} aria-hidden="true" />
            Gross contribution
          </p>
          <p
            className={`mt-1 text-3xl font-black tracking-tight ${
              grossContribution >= 0 ? "text-emerald-700" : "text-red-700"
            }`}
          >
            {formatBdt(grossContribution)}
          </p>
          <p className="mt-1 max-w-xl text-xs text-muted">
            Product and delivery revenue, minus product COGS, rider cost,
            packaging cost, and approved refunds.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:shrink-0">
          <div className="rounded-xl bg-surface-2 px-3 py-2">
            <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
              Orders
            </p>
            <p className="text-xl font-black tracking-tight text-content">
              {formatNumber(orderCount)}
            </p>
          </div>
          <div className="rounded-xl bg-surface-2 px-3 py-2">
            <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
              Net margin
            </p>
            <p className="text-xl font-black tracking-tight text-content">
              {formatNumber(round2(netMargin))}%
            </p>
          </div>
        </div>
      </section>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {metricCards.map(({ label, value, hint, tone, icon: Icon }) => (
          <div key={label} className={`${adminCard} p-4`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
                  {label}
                </p>
                <p className="mt-1 text-xl font-black tracking-tight text-content">
                  {formatBdt(value)}
                </p>
              </div>
              <span
                className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${METRIC_TONES[tone]}`}
              >
                <Icon size={17} aria-hidden="true" />
              </span>
            </div>
            <p className="mt-1 text-xs text-muted">{hint}</p>
          </div>
        ))}
      </div>

      <section className={`${adminCard} mt-5 p-5`}>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wide text-muted">
              Own stock vs supplier sales
            </h2>
            <p className="mt-1 max-w-2xl text-xs text-muted">
              Revenue and purchase cost split by the stock source actually used
              to fulfill delivered orders. This sourcing split is admin-only and
              never reaches customers or riders.
            </p>
          </div>
          <p className="inline-flex items-center gap-1 text-xs font-semibold text-muted">
            <ReceiptText size={13} aria-hidden="true" />
            {formatNumber(orderCount)} orders in range
          </p>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {sourceRows.map((source) => {
            const share =
              totals.productRevenue > 0
                ? (source.revenue / totals.productRevenue) * 100
                : 0;
            const own = source.label === "Own stock";
            const Icon = own ? Package : Store;

            return (
              <div
                key={source.label}
                className="rounded-2xl border border-line bg-surface-2/60 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-sm font-bold text-content">
                    <Icon size={15} aria-hidden="true" />
                    {source.label}
                  </p>
                  <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-bold text-muted ring-1 ring-inset ring-line">
                    {formatNumber(round2(share))}% of sales
                  </span>
                </div>

                <div className="mt-3 h-2 overflow-hidden rounded-full bg-line">
                  <div
                    className={`h-full rounded-full ${
                      own ? "bg-brand-600" : "bg-sky-500"
                    }`}
                    style={{ width: `${Math.min(100, Math.max(0, share))}%` }}
                  />
                </div>

                <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                  <div className="rounded-xl bg-surface px-3 py-2">
                    <dt className="text-[10px] font-bold uppercase tracking-wide text-muted">
                      Units sold
                    </dt>
                    <dd className="font-bold text-content">
                      {formatNumber(source.units)}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-surface px-3 py-2">
                    <dt className="text-[10px] font-bold uppercase tracking-wide text-muted">
                      Revenue
                    </dt>
                    <dd className="font-bold text-content">
                      {formatBdt(source.revenue)}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-surface px-3 py-2">
                    <dt className="text-[10px] font-bold uppercase tracking-wide text-muted">
                      COGS
                    </dt>
                    <dd className="font-bold text-content">
                      {formatBdt(source.cogs)}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-surface px-3 py-2">
                    <dt className="text-[10px] font-bold uppercase tracking-wide text-muted">
                      Gross
                    </dt>
                    <dd className="font-bold text-content">
                      {formatBdt(source.gross)}
                    </dd>
                  </div>
                </dl>
              </div>
            );
          })}
        </div>
      </section>

      <section className="mt-4 rounded-2xl border border-line bg-surface p-4 shadow-soft sm:p-5">
        <h2 className="text-base font-bold text-content">Platform fee submissions</h2>
        <p className="mt-0.5 text-xs text-muted">
          5 taka per delivered order. Rider submissions for the selected window.
        </p>
        {platformFeeRows.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No platform fee submissions in this window.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                  <th className="px-2 py-2">Rider</th>
                  <th className="px-2 py-2">Day</th>
                  <th className="px-2 py-2">Delivered</th>
                  <th className="px-2 py-2">Total (5×)</th>
                  <th className="px-2 py-2">Submitted</th>
                </tr>
              </thead>
              <tbody>
                {platformFeeRows.map((row) => (
                  <tr key={`${row.rider_id}-${row.day}`} className="border-b border-line/60">
                    <td className="px-2 py-2 font-medium text-content">{riderNameById.get(row.rider_id) ?? row.rider_id.slice(0, 8)}</td>
                    <td className="px-2 py-2 text-muted">{row.day}</td>
                    <td className="px-2 py-2 text-content">{row.delivered_count}</td>
                    <td className="px-2 py-2 font-semibold text-content">{formatBdt(row.amount)}</td>
                    <td className="px-2 py-2 text-emerald-700">Submitted</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="mt-4 rounded-2xl bg-surface-2 px-3 py-2.5 text-xs text-muted">
        Reports use orders with status <strong>delivered</strong> and a delivery
        timestamp inside the selected window. Refunds count rows marked approved
        or refunded. Revenue and costs are derived from order snapshots, so later
        product price changes do not rewrite history.
      </p>
    </div>
  );
}

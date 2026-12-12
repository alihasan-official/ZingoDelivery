import { AlertTriangle, ClipboardList, Phone, Search, X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import PageHeader from "@/components/admin/PageHeader";
import OrderStatusPill from "@/components/storefront/OrderStatusPill";
import { requireAdmin } from "@/lib/auth/require-admin";
import { ORDER_STATUS } from "@/lib/orders/status";
import { adminCard } from "@/lib/ui/admin";
import { formatBdt, formatDhakaDateTime, formatNumber } from "@/lib/utils/format";
import type { OrderStatus } from "@/types/database";

export const metadata: Metadata = { title: "Orders · Zingo Admin" };

const STATUS_TABS: OrderStatus[] = [
  "pending",
  "confirmed",
  "preparing",
  "ready_for_pickup",
  "out_for_delivery",
  "delivered",
  "cancelled",
];

function parseStatus(value: string | undefined): OrderStatus | null {
  return value && (STATUS_TABS as string[]).includes(value)
    ? (value as OrderStatus)
    : null;
}

const PAYMENT_LABEL: Record<string, string> = {
  unpaid: "Unpaid",
  collected_by_rider: "Collected",
  deposited: "Deposited",
};

function minutesSince(iso: string): number {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) {
    return 0;
  }
  return Math.floor(ms / 60000);
}

function ageLabel(minutes: number): string {
  if (minutes < 60) {
    return `${minutes}m`;
  }
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem > 0 ? `${hours}h ${rem}m` : `${hours}h`;
}

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string }>;
}) {
  const { status: statusParam, q: qParam } = await searchParams;
  const selectedStatus = parseStatus(statusParam);
  const searchQuery = (qParam ?? "").trim().slice(0, 60);
  // Strip PostgREST filter syntax so the value is safe inside .or().
  const safeQuery = searchQuery.replace(/[^a-zA-Z0-9 _-]/g, "").trim();
  const { supabase } = await requireAdmin();

  const ordersBase = supabase
    .from("orders")
    .select(
      "id, order_number, customer_name, customer_phone, status, payment_status, total_payable, created_at, rider_id, zone_id",
    );

  const [ordersResult, ridersResult] = await Promise.all([
    (safeQuery
      ? ordersBase.or(
          `order_number.ilike.%${safeQuery}%,customer_name.ilike.%${safeQuery}%,customer_phone.ilike.%${safeQuery}%`,
        )
      : ordersBase
    )
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("profiles")
      .select("id, full_name, phone")
      .eq("role", "rider")
      .order("full_name", { ascending: true }),
  ]);

  const allOrders = ordersResult.data ?? [];
  const riders = ridersResult.data ?? [];
  const riderName = new Map(
    riders.map((rider) => [
      rider.id,
      rider.full_name?.trim() || rider.phone || "Rider",
    ]),
  );

  // Time in the current status, from the migration 009 history. Additive:
  // without the table or policy this stays empty and ages fall back to
  // the order creation time.
  const statusById = new Map(allOrders.map((order) => [order.id, order.status]));
  const activeOrderIds = allOrders
    .filter((order) => order.status !== "delivered" && order.status !== "cancelled")
    .map((order) => order.id);
  const enteredStatusAt = new Map<string, string>();

  if (activeOrderIds.length > 0) {
    const { data: events } = await supabase
      .from("order_status_events")
      .select("order_id, to_status, created_at")
      .in("order_id", activeOrderIds)
      .order("created_at", { ascending: true });

    for (const event of events ?? []) {
      if (event.to_status === statusById.get(event.order_id)) {
        enteredStatusAt.set(event.order_id, event.created_at);
      }
    }
  }

  const statusAgeMinutes = (orderId: string, fallbackIso: string): number =>
    minutesSince(enteredStatusAt.get(orderId) ?? fallbackIso);

  const hrefForStatus = (status: OrderStatus | null): string => {
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    if (searchQuery) params.set("q", searchQuery);
    const queryString = params.toString();
    return queryString ? `/admin/orders?${queryString}` : "/admin/orders";
  };

  const unclaimedOld = allOrders.filter(
    (order) =>
      order.rider_id === null &&
      ["confirmed", "preparing", "ready_for_pickup"].includes(order.status) &&
      statusAgeMinutes(order.id, order.created_at) >= 10,
  );

  const counts = new Map<OrderStatus, number>();
  for (const order of allOrders) {
    counts.set(order.status, (counts.get(order.status) ?? 0) + 1);
  }

  const orders = selectedStatus
    ? allOrders.filter((order) => order.status === selectedStatus)
    : allOrders;

  const loadError = Boolean(ordersResult.error) || Boolean(ridersResult.error);

  return (
    <div>
      <PageHeader
        eyebrow="Operations"
        title="Orders"
        description="Confirm, source, pack, dispatch, or manually assign cash-on-delivery orders."
      />

      <form action="/admin/orders" method="get" className="mb-4 flex gap-2">
        {selectedStatus && (
          <input type="hidden" name="status" value={selectedStatus} />
        )}
        <div className="relative min-w-0 flex-1">
          <Search
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            name="q"
            defaultValue={searchQuery}
            placeholder="Search order no., customer name or phone"
            aria-label="Search orders by order number, customer name or phone"
            className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-3 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
          />
        </div>
        <button
          type="submit"
          className="inline-flex shrink-0 items-center rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-slate-700"
        >
          Search
        </button>
        {searchQuery && (
          <Link
            href={hrefForStatus(selectedStatus)}
            aria-label="Clear search"
            title="Clear search"
            className="inline-flex shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-slate-600 shadow-sm transition hover:bg-slate-50"
          >
            <X size={16} aria-hidden="true" />
          </Link>
        )}
      </form>

      {searchQuery && (
        <p className="mb-3 text-xs text-slate-500">
          {formatNumber(allOrders.length)} result
          {allOrders.length === 1 ? "" : "s"} for{" "}
          <strong className="text-slate-800">“{searchQuery}”</strong>
        </p>
      )}

      {loadError && (
        <p
          role="alert"
          className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          Orders could not be fully loaded. Refresh to retry.
        </p>
      )}

      {unclaimedOld.length > 0 && (
        <section className="mb-4 rounded-2xl border border-red-200 bg-red-50 p-4">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700">
              <AlertTriangle size={18} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-black text-red-900">
                Unclaimed &gt; 10 mins · Needs attention
              </p>
              <p className="mt-0.5 text-xs text-red-800">
                {formatNumber(unclaimedOld.length)} order{unclaimedOld.length === 1 ? "" : "s"} waiting without a rider. Riders can self-claim from the dispatch pool, but you can still assign one manually.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {unclaimedOld.slice(0, 6).map((order) => (
                  <Link
                    key={order.id}
                    href={`/admin/orders/${order.id}`}
                    className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-900 hover:bg-red-100"
                  >
                    <span className="font-black">{order.order_number}</span>
                    <span className="text-red-700">{ageLabel(minutesSince(order.created_at))}</span>
                    <span className="text-slate-500">{formatBdt(Number(order.total_payable))}</span>
                  </Link>
                ))}
                {unclaimedOld.length > 6 && (
                  <span className="inline-flex items-center rounded-xl px-2 py-2 text-xs font-semibold text-red-800">
                    +{unclaimedOld.length - 6} more
                  </span>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      <div className="-mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <Link
          href={hrefForStatus(null)}
          className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
            selectedStatus === null
              ? "border-slate-900 bg-slate-900 text-white"
              : "border-slate-200 bg-white text-slate-600 hover:border-brand-300 hover:text-brand-700"
          }`}
        >
          All · {allOrders.length}
        </Link>
        {STATUS_TABS.map((status) => {
          const { label } = ORDER_STATUS[status];
          const active = selectedStatus === status;
          const count = counts.get(status) ?? 0;

          return (
            <Link
              key={status}
              href={hrefForStatus(status)}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                active
                  ? "border-brand-600 bg-brand-600 text-white"
                  : count > 0
                    ? "border-slate-200 bg-white text-slate-700 hover:border-brand-300 hover:text-brand-700"
                    : "border-slate-200 bg-slate-50 text-slate-400 hover:text-slate-600"
              }`}
            >
              {label} · {count}
            </Link>
          );
        })}
      </div>

      {orders.length === 0 ? (
        <div className={`${adminCard} px-6 py-14 text-center`}>
          <ClipboardList
            size={28}
            className="mx-auto text-slate-400"
            aria-hidden="true"
          />
          <p className="mt-3 text-sm font-semibold text-slate-900">
            {searchQuery
              ? `No orders match “${searchQuery}”`
              : selectedStatus
                ? `No ${ORDER_STATUS[selectedStatus].label.toLowerCase()} orders`
                : "No orders yet"}
          </p>
          <p className="mt-1 text-sm text-slate-600">
            {searchQuery
              ? "Try a different order number, customer name, or phone."
              : "New cash-on-delivery orders will appear here automatically."}
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {orders.map((order) => {
            const inStatusMinutes = statusAgeMinutes(order.id, order.created_at);
            const unclaimedMinutes =
              order.rider_id === null &&
              ["confirmed", "preparing", "ready_for_pickup"].includes(order.status)
                ? inStatusMinutes
                : 0;
            const pendingConfirmMinutes =
              order.status === "pending" ? inStatusMinutes : 0;
            const longTripMinutes =
              order.status === "out_for_delivery" ? inStatusMinutes : 0;
            const needsAttention =
              unclaimedMinutes >= 10 || pendingConfirmMinutes >= 30;

            return (
              <li key={order.id}>
                <Link
                  href={`/admin/orders/${order.id}`}
                  className={`${adminCard} block p-4 transition hover:border-brand-300 hover:shadow-md ${
                    needsAttention ? "border-red-200 ring-1 ring-red-100" : ""
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black tracking-tight text-slate-900">
                          {order.order_number}
                        </span>
                        <OrderStatusPill status={order.status} />
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-slate-600 ring-1 ring-inset ring-slate-200">
                          {PAYMENT_LABEL[order.payment_status] ?? order.payment_status}
                        </span>
                        {unclaimedMinutes >= 10 && (
                          <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-red-700 ring-1 ring-inset ring-red-200">
                            No rider · {ageLabel(unclaimedMinutes)}
                          </span>
                        )}
                        {pendingConfirmMinutes >= 10 && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ring-1 ring-inset ${
                              pendingConfirmMinutes >= 30
                                ? "bg-red-50 text-red-700 ring-red-200"
                                : "bg-amber-50 text-amber-700 ring-amber-200"
                            }`}
                          >
                            Awaiting confirmation · {ageLabel(pendingConfirmMinutes)}
                          </span>
                        )}
                        {longTripMinutes >= 45 && (
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-700 ring-1 ring-inset ring-amber-200">
                            On trip · {ageLabel(longTripMinutes)}
                          </span>
                        )}
                      </div>

                      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        <span className="font-semibold text-slate-700">
                          {order.customer_name}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Phone size={11} aria-hidden="true" />
                          {order.customer_phone}
                        </span>
                        <span>{formatDhakaDateTime(order.created_at)}</span>
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="text-lg font-black text-slate-900">
                        {formatBdt(Number(order.total_payable))}
                      </p>
                      <p className={`text-[11px] ${order.rider_id ? "text-slate-500" : "font-semibold text-amber-700"}`}>
                        {order.rider_id
                          ? `Rider: ${riderName.get(order.rider_id) ?? "Assigned"}`
                          : "No rider assigned"}
                      </p>
                    </div>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

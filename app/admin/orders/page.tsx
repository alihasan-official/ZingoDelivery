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

const PAGE_SIZE = 50;
const ORDER_COLUMNS =
  "id, order_number, customer_name, customer_phone, status, payment_status, total_payable, created_at, rider_id, zone_id";

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; page?: string }>;
}) {
  const { status: statusParam, q: qParam, page: pageParam } = await searchParams;
  const selectedStatus = parseStatus(statusParam);
  const page = Math.max(1, Number.parseInt(pageParam ?? "1", 10) || 1);
  const searchQuery = (qParam ?? "").trim().slice(0, 60);
  // Strip PostgREST filter syntax so the value is safe inside .or().
  const safeQuery = searchQuery.replace(/[^a-zA-Z0-9 _-]/g, "").trim();
  const { supabase } = await requireAdmin();
  const searchFilter = `order_number.ilike.%${safeQuery}%,customer_name.ilike.%${safeQuery}%,customer_phone.ilike.%${safeQuery}%`;

  // Exact tab counts respecting the search (head queries), instead of
  // counting a capped 200-row fetch.
  const countFor = async (status: OrderStatus | null) => {
    let query = supabase
      .from("orders")
      .select("*", { count: "exact", head: true });
    if (safeQuery) query = query.or(searchFilter);
    if (status) query = query.eq("status", status);
    return query;
  };
  const [allCountResult, ...statusCountResults] = await Promise.all([
    countFor(null),
    ...STATUS_TABS.map((status) => countFor(status)),
  ]);
  const counts = new Map<OrderStatus, number>();
  let countsError = Boolean(allCountResult.error);
  STATUS_TABS.forEach((status, index) => {
    const result = statusCountResults[index];
    if (result?.error) countsError = true;
    counts.set(status, result?.count ?? 0);
  });
  const allCount = allCountResult.count ?? 0;

  // Rendered page: server-side status filter + search + pagination.
  let pageQuery = supabase
    .from("orders")
    .select(ORDER_COLUMNS, { count: "exact" });
  if (safeQuery) pageQuery = pageQuery.or(searchFilter);
  if (selectedStatus) pageQuery = pageQuery.eq("status", selectedStatus);
  const {
    data: ordersData,
    count: totalCount,
    error: ordersError,
  } = await pageQuery
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  const orders = ordersData ?? [];
  const totalPages = Math.max(1, Math.ceil((totalCount ?? 0) / PAGE_SIZE));

  const { data: ridersData, error: ridersError } = await supabase
    .from("profiles")
    .select("id, full_name, phone")
    .eq("role", "rider")
    .order("full_name", { ascending: true });
  const riders = ridersData ?? [];
  const riderName = new Map(
    riders.map((rider) => [
      rider.id,
      rider.full_name?.trim() || rider.phone || "Rider",
    ]),
  );

  // Unclaimed alert: oldest rider-less orders first, independent of the
  // rendered page (previously derived from the newest 200 only).
  const { data: unclaimedData, error: unclaimedError } = await supabase
    .from("orders")
    .select(ORDER_COLUMNS)
    .is("rider_id", null)
    .in("status", ["confirmed", "preparing", "ready_for_pickup"])
    .order("created_at", { ascending: true })
    .limit(50);
  const unclaimedCandidates = unclaimedData ?? [];

  // Time in the current status, from the migration 009 history. Additive:
  // without the table or policy this stays empty and ages fall back to
  // the order creation time.
  const statusById = new Map<string, OrderStatus>();
  for (const order of [...orders, ...unclaimedCandidates]) {
    statusById.set(order.id, order.status);
  }
  const activeOrderIds = [
    ...new Set(
      [...orders, ...unclaimedCandidates]
        .filter(
          (order) =>
            order.status !== "delivered" && order.status !== "cancelled",
        )
        .map((order) => order.id),
    ),
  ];
  const enteredStatusAt = new Map<string, string>();

  let statusEventsError: string | null = null;

  if (activeOrderIds.length > 0) {
    const { data: events, error: eventsError } = await supabase
      .from("order_status_events")
      .select("order_id, to_status, created_at")
      .in("order_id", activeOrderIds)
      .order("created_at", { ascending: true });

    statusEventsError = eventsError?.message ?? null;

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

  const hrefForPage = (target: number): string => {
    const params = new URLSearchParams();
    if (selectedStatus) params.set("status", selectedStatus);
    if (searchQuery) params.set("q", searchQuery);
    if (target > 1) params.set("page", String(target));
    const queryString = params.toString();
    return queryString ? `/admin/orders?${queryString}` : "/admin/orders";
  };

  const unclaimedOld = unclaimedCandidates.filter(
    (order) => statusAgeMinutes(order.id, order.created_at) >= 10,
  );

  const loadError =
    Boolean(ordersError) ||
    Boolean(ridersError) ||
    Boolean(unclaimedError) ||
    countsError ||
    statusEventsError !== null;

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
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
            aria-hidden="true"
          />
          <input
            type="search"
            name="q"
            defaultValue={searchQuery}
            placeholder="Search order no., customer name or phone"
            aria-label="Search orders by order number, customer name or phone"
            className="w-full rounded-xl border border-line bg-surface py-2.5 pl-10 pr-3 text-sm text-content shadow-sm outline-none transition placeholder:text-subtle focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
          />
        </div>
        <button
          type="submit"
          className="inline-flex shrink-0 items-center rounded-xl bg-content px-4 py-2.5 text-sm font-bold text-canvas shadow-sm transition hover:bg-content/90"
        >
          Search
        </button>
        {searchQuery && (
          <Link
            href={hrefForStatus(selectedStatus)}
            aria-label="Clear search"
            title="Clear search"
            className="inline-flex shrink-0 items-center justify-center rounded-xl border border-line bg-surface px-3 text-muted shadow-sm transition hover:bg-surface-2"
          >
            <X size={16} aria-hidden="true" />
          </Link>
        )}
      </form>

      {searchQuery && (
        <p className="mb-3 text-xs text-muted">
          {formatNumber(allCount)} result
          {allCount === 1 ? "" : "s"} for{" "}
          <strong className="text-content">“{searchQuery}”</strong>
        </p>
      )}

      {loadError && (
        <p
          role="alert"
          className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-200 dark:border-red-900"
        >
          Orders could not be fully loaded. Refresh to retry.
        </p>
      )}

      {unclaimedOld.length > 0 && (
        <section className="mb-4 rounded-2xl border border-red-200 bg-red-50 p-4 dark:border-red-900 dark:bg-red-950/40">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-200">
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
                    className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-surface px-3 py-2 text-xs font-semibold text-red-900 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-200 dark:border-red-900 dark:hover:bg-red-900/50"
                  >
                    <span className="font-black">{order.order_number}</span>
                    <span className="text-red-700">{ageLabel(minutesSince(order.created_at))}</span>
                    <span className="text-muted">{formatBdt(Number(order.total_payable))}</span>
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
              ? "border-content bg-content text-canvas"
              : "border-line bg-surface text-muted hover:border-brand-300 hover:text-brand-700 dark:border-brand-900"
          }`}
        >
          All · {allCount}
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
                    ? "border-line bg-surface text-muted hover:border-brand-300 hover:text-brand-700 dark:border-brand-900"
                    : "border-line bg-surface-2 text-subtle hover:text-muted"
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
            className="mx-auto text-subtle"
            aria-hidden="true"
          />
          <p className="mt-3 text-sm font-semibold text-content">
            {searchQuery
              ? `No orders match “${searchQuery}”`
              : selectedStatus
                ? `No ${ORDER_STATUS[selectedStatus].label.toLowerCase()} orders`
                : "No orders yet"}
          </p>
          <p className="mt-1 text-sm text-muted">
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
                    needsAttention ? "border-red-200 ring-1 ring-red-100 dark:border-red-900" : ""
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black tracking-tight text-content">
                          {order.order_number}
                        </span>
                        <OrderStatusPill status={order.status} />
                        <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-muted ring-1 ring-inset ring-line">
                          {PAYMENT_LABEL[order.payment_status] ?? order.payment_status}
                        </span>
                        {unclaimedMinutes >= 10 && (
                          <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-red-700 ring-1 ring-inset ring-red-200 dark:bg-red-950/40 dark:text-red-200 dark:ring-red-900">
                            No rider · {ageLabel(unclaimedMinutes)}
                          </span>
                        )}
                        {pendingConfirmMinutes >= 10 && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ring-1 ring-inset ${
                              pendingConfirmMinutes >= 30
                                ? "bg-red-50 text-red-700 ring-red-200 dark:bg-red-950/40 dark:text-red-200 dark:ring-red-900"
                                : "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-900"
                            }`}
                          >
                            Awaiting confirmation · {ageLabel(pendingConfirmMinutes)}
                          </span>
                        )}
                        {longTripMinutes >= 45 && (
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-700 ring-1 ring-inset ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-900">
                            On trip · {ageLabel(longTripMinutes)}
                          </span>
                        )}
                      </div>

                      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                        <span className="font-semibold text-muted">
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
                      <p className="text-lg font-black text-content">
                        {formatBdt(Number(order.total_payable))}
                      </p>
                      <p className={`text-[11px] ${order.rider_id ? "text-muted" : "font-semibold text-amber-700"}`}>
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

      {totalPages > 1 && (
        <nav
          aria-label="Orders pages"
          className="mt-5 flex items-center justify-between gap-3"
        >
          <p className="text-xs text-muted">
            Page {page} of {totalPages} · {formatNumber(totalCount ?? 0)} orders
          </p>
          <div className="flex gap-2">
            {page > 1 ? (
              <Link href={hrefForPage(page - 1)} className="inline-flex items-center rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-content shadow-sm transition hover:bg-surface-2">
                Previous
              </Link>
            ) : (
              <span className="inline-flex cursor-not-allowed items-center rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs font-semibold text-subtle">
                Previous
              </span>
            )}
            {page < totalPages ? (
              <Link href={hrefForPage(page + 1)} className="inline-flex items-center rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-content shadow-sm transition hover:bg-surface-2">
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

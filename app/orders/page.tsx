import {
  ArrowRight,
  ChevronRight,
  Package,
  ReceiptText,
  ShoppingBag,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import OrderReceipt from "@/components/orders/OrderReceipt";
import OrderTrackingHero from "@/components/orders/OrderTrackingHero";
import OrderStatusPill from "@/components/storefront/OrderStatusPill";
import { requireUser } from "@/lib/auth/require-user";
import { formatBdt, formatDhakaDateTime, formatNumber } from "@/lib/utils/format";
import type { OrderStatus, PaymentStatus } from "@/types/database";

export const metadata: Metadata = { title: "My orders · ZingoDelivery" };

const ACTIVE_STATUSES: OrderStatus[] = [
  "pending",
  "confirmed",
  "preparing",
  "ready_for_pickup",
  "out_for_delivery",
];

const PAYMENT_LABEL: Record<PaymentStatus, string> = {
  unpaid: "Cash on delivery",
  collected_by_rider: "Cash collected",
  deposited: "Cash settled",
};

type SummaryItem = {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number;
};

export default async function OrdersPage() {
  const { supabase, user } = await requireUser();

  const {
    data: orders,
    error,
    count: totalCount,
  } = await supabase
    .from("orders")
    .select(
      "id, order_number, status, payment_status, subtotal, zone_base_fee, distance_surcharge, total_payable, distance_km, delivery_address, customer_phone, created_at, delivered_at",
      { count: "exact" },
    )
    .eq("customer_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  const rows = orders ?? [];
  const totalOrders = totalCount ?? rows.length;
  const orderIds = rows.map((order) => order.id);

  const { data: itemRows, error: itemsError } =
    orderIds.length > 0
      ? await supabase
          .from("order_items")
          .select(
            "id, order_id, product_name_snapshot, quantity, unit_price",
          )
          .in("order_id", orderIds)
      : { data: [], error: null };

  const itemCountByOrder = new Map<string, number>();
  const itemsByOrder = new Map<string, SummaryItem[]>();

  for (const item of itemRows ?? []) {
    itemCountByOrder.set(
      item.order_id,
      (itemCountByOrder.get(item.order_id) ?? 0) + item.quantity,
    );

    const list = itemsByOrder.get(item.order_id) ?? [];
    list.push({
      id: item.id,
      name: item.product_name_snapshot,
      quantity: item.quantity,
      unitPrice: Number(item.unit_price),
    });
    itemsByOrder.set(item.order_id, list);
  }

  const activeOrders = rows.filter((order) =>
    ACTIVE_STATUSES.includes(order.status),
  );
  const featured =
    activeOrders[0] ??
    rows.find((order) => order.status !== "cancelled") ??
    null;
  const featuredId = featured?.id ?? null;
  const featuredIsActive = featured
    ? ACTIVE_STATUSES.includes(featured.status)
    : false;
  const otherActiveOrders = activeOrders.filter(
    (order) => order.id !== featuredId,
  );
  const completedOrders = rows.filter(
    (order) => order.status === "delivered" && order.id !== featuredId,
  );
  const cancelledOrders = rows.filter(
    (order) => order.status === "cancelled" && order.id !== featuredId,
  );

  const featuredItems = featured ? itemsByOrder.get(featured.id) ?? [] : [];
  const featuredDeliveryFee = featured
    ? Number(featured.zone_base_fee) + Number(featured.distance_surcharge)
    : 0;

  const renderOrderList = (list: typeof rows) => (
    <ul className="space-y-3">
      {list.map((order) => {
        const itemCount = itemCountByOrder.get(order.id) ?? 0;

        return (
          <li key={order.id}>
            <Link
              href={`/orders/${order.id}`}
              className="card card-hover group block p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-black tracking-tight text-content">
                      {order.order_number}
                    </span>
                    <OrderStatusPill status={order.status} />
                  </div>
                  <p className="mt-1.5 text-xs text-subtle">
                    {formatDhakaDateTime(order.created_at)} · {itemCount} item
                    {itemCount === 1 ? "" : "s"}
                    {order.delivered_at
                      ? ` · Delivered ${formatDhakaDateTime(order.delivered_at)}`
                      : ""}
                  </p>
                </div>

                <div className="shrink-0 text-right">
                  <p className="text-base font-black tabular-nums tracking-tight text-content">
                    {formatBdt(Number(order.total_payable))}
                  </p>
                  <p className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-subtle">
                    <Wallet size={11} aria-hidden="true" />
                    {PAYMENT_LABEL[order.payment_status]}
                  </p>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-2.5">
                <p className="line-clamp-1 min-w-0 text-xs text-muted">
                  <Package
                    size={12}
                    className="mr-1 inline align-[-1px]"
                    aria-hidden="true"
                  />
                  {order.delivery_address}
                </p>
                <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-brand-700 dark:text-brand-300">
                  Details
                  <ChevronRight
                    size={13}
                    className="transition group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </span>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );

  const renderSection = (id: string, title: string, list: typeof rows) =>
    list.length > 0 ? (
      <section className="mt-8" aria-labelledby={id}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2
            id={id}
            className="text-[11px] font-black uppercase tracking-[0.16em] text-subtle"
          >
            {title}
          </h2>
          <span className="text-[11px] font-semibold text-subtle">
            {list.length} order{list.length === 1 ? "" : "s"}
          </span>
        </div>
        {renderOrderList(list)}
      </section>
    ) : null;

  return (
    <main className="w-full bg-canvas pb-28">
      {featured && (
        <div className="mx-auto w-full max-w-4xl">
          <OrderTrackingHero
            orderNumber={featured.order_number}
            customerPhone={featured.customer_phone}
          />
        </div>
      )}

      <div className="mx-auto w-full max-w-3xl px-4 pt-7">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">Order history</p>
            <h1 className="title-1 mt-1.5 text-content">My orders</h1>
            <p className="mt-1 text-sm text-muted">
              Live tracking and cash-on-delivery receipts in one place.
            </p>
          </div>
          {rows.length > 0 && (
            <span className="badge border border-line bg-surface text-muted shadow-sm">
              <ReceiptText size={12} aria-hidden="true" />
              {formatNumber(totalOrders)} order
              {totalOrders === 1 ? "" : "s"}
            </span>
          )}
        </div>

        {error && (
          <p role="alert" className="alert alert-error mb-4">
            Orders could not be loaded. Refresh to retry.
          </p>
        )}

        {itemsError && (
          <p role="alert" className="alert alert-warning mb-4">
            Order items could not be loaded. Totals and statuses below are
            still accurate — refresh to see item details.
          </p>
        )}

        {!error && rows.length < totalOrders && (
          <p className="mb-4 text-xs text-subtle">
            Showing your latest {formatNumber(rows.length)} of{" "}
            {formatNumber(totalOrders)} orders. Contact support if you need an
            older order.
          </p>
        )}

        {rows.length === 0 ? (
          <div className="card rounded-3xl border-dashed px-6 py-16 text-center">
            <span className="icon-tile mx-auto h-14 w-14 rounded-2xl">
              <ShoppingBag size={24} aria-hidden="true" />
            </span>
            <p className="mt-4 text-base font-bold text-content">
              No orders yet
            </p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
              Your COD orders will appear here with live status updates.
            </p>
            <Link href="/" className="btn btn-md btn-primary mt-5">
              Start shopping
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <>
            {featured && (
              <section aria-labelledby="featured-order" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      id="featured-order"
                      className="badge bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-200 dark:bg-brand-950/50 dark:text-brand-300 dark:ring-brand-900"
                    >
                      {featuredIsActive ? "Active order" : "Latest order"}
                    </span>
                    <p className="text-sm font-black tracking-tight text-content">
                      {featured.order_number}
                    </p>
                    <OrderStatusPill status={featured.status} />
                  </div>
                  <p className="text-xs text-subtle">
                    {formatDhakaDateTime(featured.created_at)}
                  </p>
                </div>

                <OrderReceipt
                  status={featured.status}
                  items={featuredItems}
                  subtotal={Number(featured.subtotal)}
                  deliveryFee={featuredDeliveryFee}
                  distanceKm={Number(featured.distance_km)}
                  totalPayable={Number(featured.total_payable)}
                  address={featured.delivery_address}
                  detailHref={`/orders/${featured.id}`}
                />
              </section>
            )}

            {renderSection(
              "other-active-orders",
              "Active orders",
              otherActiveOrders,
            )}
            {renderSection(
              "completed-orders",
              "Completed orders",
              completedOrders,
            )}
            {renderSection(
              "cancelled-orders",
              "Cancelled orders",
              cancelledOrders,
            )}
          </>
        )}
      </div>
    </main>
  );
}

import { ArrowRight, Package, ShoppingBag } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import OrderReceipt from "@/components/orders/OrderReceipt";
import OrderTrackingHero from "@/components/orders/OrderTrackingHero";
import OrderStatusPill from "@/components/storefront/OrderStatusPill";
import { requireUser } from "@/lib/auth/require-user";
import { formatBdt, formatDhakaDateTime } from "@/lib/utils/format";
import type { OrderStatus } from "@/types/database";

export const metadata: Metadata = { title: "My orders · ZingoDelivery" };

const ACTIVE_STATUSES: OrderStatus[] = [
  "pending",
  "confirmed",
  "preparing",
  "ready_for_pickup",
  "out_for_delivery",
];

type SummaryItem = {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number;
};

export default async function OrdersPage() {
  const { supabase, user } = await requireUser();

  const { data: orders, error } = await supabase
    .from("orders")
    .select(
      "id, order_number, status, payment_status, subtotal, zone_base_fee, distance_surcharge, total_payable, distance_km, delivery_address, customer_phone, created_at, delivered_at",
    )
    .eq("customer_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  const rows = orders ?? [];
  const orderIds = rows.map((order) => order.id);

  const { data: itemRows } =
    orderIds.length > 0
      ? await supabase
          .from("order_items")
          .select(
            "id, order_id, product_name_snapshot, quantity, unit_price",
          )
          .in("order_id", orderIds)
      : { data: [] };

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
  const history = featured
    ? rows.filter((order) => order.id !== featured.id)
    : rows;

  const featuredItems = featured ? itemsByOrder.get(featured.id) ?? [] : [];
  const featuredDeliveryFee = featured
    ? Number(featured.zone_base_fee) + Number(featured.distance_surcharge)
    : 0;

  return (
    <main className="w-full bg-slate-50 pb-28">
      {featured && (
        <div className="mx-auto w-full max-w-4xl">
          <OrderTrackingHero
            orderNumber={featured.order_number}
            customerPhone={featured.customer_phone}
          />
        </div>
      )}

      <div className="mx-auto w-full max-w-3xl px-4 pt-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
              My orders
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Live tracking and cash-on-delivery receipts in one place.
            </p>
          </div>
          {rows.length > 0 && (
            <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-slate-600 shadow-sm ring-1 ring-inset ring-slate-200">
              {rows.length} order{rows.length === 1 ? "" : "s"}
            </span>
          )}
        </div>

        {error && (
          <p
            role="alert"
            className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            Orders could not be loaded. Refresh to retry.
          </p>
        )}

        {rows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
            <ShoppingBag
              size={30}
              className="mx-auto text-slate-400"
              aria-hidden="true"
            />
            <p className="mt-3 text-base font-bold text-slate-900">
              No orders yet
            </p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-slate-600">
              Your COD orders will appear here with live status updates.
            </p>
            <Link
              href="/"
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-brand-700"
            >
              Start shopping
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <>
            {featured && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-black tracking-tight text-slate-900">
                      {featured.order_number}
                    </p>
                    <OrderStatusPill status={featured.status} />
                  </div>
                  <p className="text-xs text-slate-500">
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
              </div>
            )}

            {history.length > 0 && (
              <section className="mt-7">
                <h2 className="mb-3 text-[11px] font-black uppercase tracking-[0.16em] text-slate-500">
                  Order history
                </h2>

                <ul className="space-y-3">
                  {history.map((order) => {
                    const itemCount = itemCountByOrder.get(order.id) ?? 0;

                    return (
                      <li key={order.id}>
                        <Link
                          href={`/orders/${order.id}`}
                          className="group block overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-brand-200 hover:shadow-md"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-black tracking-tight text-slate-900">
                                  {order.order_number}
                                </span>
                                <OrderStatusPill status={order.status} />
                              </div>
                              <p className="mt-1 text-xs text-slate-500">
                                {formatDhakaDateTime(order.created_at)} ·{" "}
                                {itemCount} item{itemCount === 1 ? "" : "s"}
                              </p>
                            </div>

                            <p className="text-base font-black text-slate-900">
                              {formatBdt(Number(order.total_payable))}
                            </p>
                          </div>

                          <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                            <p className="line-clamp-1 min-w-0 text-xs text-slate-500">
                              <Package
                                size={12}
                                className="mr-1 inline align-[-1px]"
                                aria-hidden="true"
                              />
                              {order.delivery_address}
                            </p>
                            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-brand-700 group-hover:text-brand-800">
                              Details
                              <ArrowRight size={13} aria-hidden="true" />
                            </span>
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}

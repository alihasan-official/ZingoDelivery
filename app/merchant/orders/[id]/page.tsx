import {
  ArrowLeft,
  Clock3,
  MapPin,
  Phone,
  ReceiptText,
  UserRound,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import StatusPill from "@/components/admin/StatusPill";
import MerchantOrderActions from "@/components/merchant/MerchantOrderActions";
import OrderStatusPill from "@/components/storefront/OrderStatusPill";
import { requireMerchant } from "@/lib/auth/require-merchant";
import { isUuid } from "@/lib/forms/parse";
import { formatBdt, formatDhakaDateTime, formatNumber } from "@/lib/utils/format";
import { adminCard } from "@/lib/ui/admin";

export const metadata: Metadata = { title: "Merchant order · ZingoDelivery" };

const EVENT_LABEL: Record<string, string> = {
  pending: "Order placed",
  confirmed: "Accepted by store",
  preparing: "Preparation started",
  ready_for_pickup: "Ready for pickup",
  out_for_delivery: "Picked up by rider",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

export default async function MerchantOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const { supabase, user } = await requireMerchant();
  const { data: store } = await supabase
    .from("merchants")
    .select("id, prep_time_minutes, is_active, is_suspended")
    .eq("owner_id", user.id)
    .maybeSingle();

  if (!store) notFound();

  const { data: order, error } = await supabase
    .from("orders")
    .select(
      "id, order_number, customer_name, customer_phone, delivery_address, delivery_note, status, total_payable, subtotal, discount_amount, promo_code, zone_base_fee, distance_surcharge, merchant_prep_minutes, merchant_note, accepted_at, created_at, delivered_at, merchant_id",
    )
    .eq("id", id)
    .eq("merchant_id", store.id)
    .maybeSingle();

  if (error) {
    return (
      <div className={`${adminCard} p-6`}>
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          This order could not be loaded. Refresh to retry.
        </p>
        <Link href="/merchant/orders" className="mt-3 inline-block text-sm font-bold text-brand-700 dark:text-brand-300">
          Back to orders
        </Link>
      </div>
    );
  }

  if (!order) notFound();

  const [itemsResult, eventsResult] = await Promise.all([
    supabase
      .from("order_items")
      .select("id, product_name_snapshot, quantity, unit_price")
      .eq("order_id", order.id)
      .order("id", { ascending: true }),
    supabase
      .from("order_status_events")
      .select("id, to_status, created_at")
      .eq("order_id", order.id)
      .order("created_at", { ascending: true }),
  ]);

  const items = itemsResult.data ?? [];
  const events = eventsResult.data ?? [];
  const canAct = store.is_active && !store.is_suspended;

  return (
    <div>
      <Link
        href="/merchant/orders"
        className="inline-flex items-center gap-1 text-xs font-bold text-muted transition hover:text-brand-700 dark:hover:text-brand-300"
      >
        <ArrowLeft size={13} aria-hidden="true" />
        All orders
      </Link>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-black uppercase tracking-[0.16em] text-brand-600">
            Merchant order
          </p>
          <h1 className="mt-1 text-2xl font-black tracking-tight text-content">
            {order.order_number}
          </h1>
          <p className="mt-1 text-xs text-muted">
            Placed {formatDhakaDateTime(order.created_at)}
          </p>
        </div>
        <OrderStatusPill status={order.status} />
      </div>

      {!canAct && (
        <p role="alert" className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          Your store is not active, so order actions are disabled.
        </p>
      )}

      <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <section className={`${adminCard} p-4 sm:p-5`}>
            <h2 className="text-sm font-black uppercase tracking-wide text-muted">
              Customer &amp; delivery
            </h2>
            <dl className="mt-3 space-y-2.5 text-sm">
              <div className="flex items-start gap-2">
                <UserRound size={15} className="mt-0.5 shrink-0 text-subtle" aria-hidden="true" />
                <div>
                  <dt className="text-xs text-muted">Recipient</dt>
                  <dd className="font-bold text-content">{order.customer_name}</dd>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Phone size={15} className="mt-0.5 shrink-0 text-subtle" aria-hidden="true" />
                <div>
                  <dt className="text-xs text-muted">Phone</dt>
                  <dd>
                    <a href={`tel:${order.customer_phone}`} className="font-bold text-brand-700 dark:text-brand-300">
                      {order.customer_phone}
                    </a>
                  </dd>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <MapPin size={15} className="mt-0.5 shrink-0 text-subtle" aria-hidden="true" />
                <div>
                  <dt className="text-xs text-muted">Delivery address</dt>
                  <dd className="font-semibold leading-relaxed text-content">
                    {order.delivery_address}
                  </dd>
                  {order.delivery_note && (
                    <dd className="mt-1 rounded-lg bg-surface-2 px-2.5 py-2 text-xs text-muted">
                      Note: {order.delivery_note}
                    </dd>
                  )}
                </div>
              </div>
            </dl>
          </section>

          <section className={`${adminCard} p-4 sm:p-5`}>
            <h2 className="text-sm font-black uppercase tracking-wide text-muted">
              Items to prepare
            </h2>
            {itemsResult.error ? (
              <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">
                Items could not be loaded.
              </p>
            ) : items.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No items found on this order.</p>
            ) : (
              <ul className="mt-3 divide-y divide-line">
                {items.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <span className="min-w-0">
                      <span className="block font-bold text-content">
                        {item.product_name_snapshot}
                      </span>
                      <span className="text-xs text-muted">
                        {item.quantity} × {formatBdt(Number(item.unit_price))}
                      </span>
                    </span>
                    <span className="shrink-0 font-bold tabular-nums text-content">
                      {formatBdt(Number(item.unit_price) * item.quantity)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <dl className="mt-3 space-y-1.5 border-t border-line pt-3 text-xs">
              <div className="flex justify-between">
                <dt className="text-muted">Subtotal</dt>
                <dd className="font-bold tabular-nums text-content">{formatBdt(Number(order.subtotal))}</dd>
              </div>
              {Number(order.discount_amount) > 0 && (
                <div className="flex justify-between text-emerald-700 dark:text-emerald-300">
                  <dt>Promo {order.promo_code ?? ""}</dt>
                  <dd className="font-bold tabular-nums">−{formatBdt(Number(order.discount_amount))}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-muted">Delivery collected by platform</dt>
                <dd className="font-bold tabular-nums text-content">
                  {formatBdt(Number(order.zone_base_fee) + Number(order.distance_surcharge))}
                </dd>
              </div>
              <div className="flex justify-between border-t border-line pt-2 text-sm">
                <dt className="font-bold text-content">Order total (COD)</dt>
                <dd className="font-black tabular-nums text-content">{formatBdt(Number(order.total_payable))}</dd>
              </div>
            </dl>
          </section>

          <section className={`${adminCard} p-4 sm:p-5`}>
            <h2 className="text-sm font-black uppercase tracking-wide text-muted">
              Order timeline
            </h2>
            {eventsResult.error ? (
              <p className="mt-3 text-sm text-muted">Timeline is unavailable right now.</p>
            ) : events.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No status events recorded yet.</p>
            ) : (
              <ol className="mt-3 space-y-3">
                {events.map((event) => (
                  <li key={event.id} className="flex items-start gap-3 text-sm">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-600" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold text-content">
                        {EVENT_LABEL[event.to_status] ?? event.to_status}
                      </span>
                      <span className="flex items-center gap-1 text-[11px] text-muted">
                        <Clock3 size={11} aria-hidden="true" />
                        {formatDhakaDateTime(event.created_at)}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        <aside className="space-y-4">
          {canAct && (order.status === "pending" || order.status === "confirmed" || order.status === "preparing") ? (
            <section className={`${adminCard} p-4`}>
              <h2 className="text-sm font-black text-content">Order actions</h2>
              <p className="mt-1 text-xs text-muted">
                Accept within the preparation window, then mark ready once packed.
              </p>
              <div className="mt-4">
                <MerchantOrderActions
                  orderId={order.id}
                  status={order.status}
                  defaultPrepMinutes={order.merchant_prep_minutes ?? store.prep_time_minutes}
                />
              </div>
            </section>
          ) : (
            <section className={`${adminCard} p-4`}>
              <div className="flex items-center gap-2 text-sm font-bold text-content">
                <ReceiptText size={16} aria-hidden="true" />
                {order.status === "delivered"
                  ? "Order completed"
                  : order.status === "cancelled"
                    ? "Order cancelled"
                    : "Waiting on rider / platform"}
              </div>
              <p className="mt-1 text-xs text-muted">
                {order.status === "delivered"
                  ? `Delivered ${order.delivered_at ? formatDhakaDateTime(order.delivered_at) : ""}. This sale is included in earnings.`
                  : order.status === "cancelled"
                    ? "No preparation is needed. Reserved stock has been released."
                    : "The order is ready. Dispatch and rider steps are managed by Zingo operations."}
              </p>
            </section>
          )}

          <section className={`${adminCard} p-4 text-xs text-muted`}>
            <p className="flex items-center gap-1.5 font-bold text-content">
              <Clock3 size={14} aria-hidden="true" />
              Prep estimate
            </p>
            <p className="mt-1">
              {order.merchant_prep_minutes !== null
                ? `${formatNumber(order.merchant_prep_minutes)} minutes`
                : store.prep_time_minutes
                  ? `Default ${formatNumber(store.prep_time_minutes)} minutes`
                  : "Not set"}
            </p>
            {order.accepted_at && (
              <p className="mt-1">Accepted {formatDhakaDateTime(order.accepted_at)}</p>
            )}
            {order.merchant_note && (
              <p className="mt-2 rounded-lg bg-surface-2 px-2.5 py-2 text-content">
                Note: {order.merchant_note}
              </p>
            )}
            <div className="mt-3">
              <StatusPill tone={order.promo_code ? "brand" : "slate"}>
                {order.promo_code ? `Promo ${order.promo_code}` : "No promo"}
              </StatusPill>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

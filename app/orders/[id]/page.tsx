import {
  ArrowLeft,
  Check,
  Circle,
  MapPin,
  Package,
  Phone,
  Wallet,
  XCircle,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import ClearCartOnOrder from "@/components/cart/ClearCartOnOrder";
import CancelOrderForm from "@/components/orders/CancelOrderForm";
import OrderReceipt from "@/components/orders/OrderReceipt";
import OrderTrackingHero from "@/components/orders/OrderTrackingHero";
import ReturnRequestForm from "@/components/orders/ReturnRequestForm";
import OrderStatusPill from "@/components/storefront/OrderStatusPill";
import { requireUser } from "@/lib/auth/require-user";
import { isUuid } from "@/lib/forms/parse";
import { DELIVERY_TIMELINE, ORDER_STATUS, orderStatusIndex } from "@/lib/orders/status";
import { formatBdt, formatDhakaDateTime } from "@/lib/utils/format";
import type { OrderStatus, ReturnRequestStatus } from "@/types/database";

export const metadata: Metadata = { title: "Order details · ZingoDelivery" };

const RETURN_LABEL: Record<ReturnRequestStatus, string> = {
  requested: "Return requested",
  approved: "Return approved",
  rejected: "Return rejected",
  refunded: "Refund completed",
};

function OrderTimeline({ status }: { status: OrderStatus }) {
  const current = orderStatusIndex(status);

  return (
    <ol className="space-y-3">
      {DELIVERY_TIMELINE.map((step, index) => {
        const complete = current >= index;
        const active = current === index;
        const { label } = ORDER_STATUS[step];

        return (
          <li key={step} className="flex items-start gap-2.5">
            <span
              className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full ring-1 ring-inset ${
                complete
                  ? "bg-emerald-600 text-white ring-emerald-600"
                  : "bg-white text-slate-300 ring-slate-300"
              }`}
            >
              {complete ? (
                <Check size={12} aria-hidden="true" />
              ) : (
                <Circle size={8} fill="currentColor" aria-hidden="true" />
              )}
            </span>
            <span
              className={`text-sm ${
                active
                  ? "font-bold text-slate-900"
                  : complete
                    ? "font-medium text-slate-700"
                    : "text-slate-400"
              }`}
            >
              {label}
              {active && (
                <span className="ml-2 rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-brand-700">
                  Current
                </span>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export default async function OrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ placed?: string; cancelled?: string }>;
}) {
  const { id } = await params;
  const { placed, cancelled } = await searchParams;

  if (!isUuid(id)) {
    notFound();
  }

  const { supabase, user } = await requireUser();

  const { data: order } = await supabase
    .from("orders")
    .select(
      "id, order_number, status, payment_status, subtotal, zone_base_fee, distance_surcharge, total_payable, distance_km, distance_method, delivery_address, delivery_lat, delivery_lng, customer_name, customer_phone, created_at, delivered_at",
    )
    .eq("id", id)
    .eq("customer_id", user.id)
    .maybeSingle();

  if (!order) {
    notFound();
  }

  const [itemsResult, returnResult] = await Promise.all([
    supabase
      .from("order_items")
      .select("id, product_id, product_name_snapshot, quantity, unit_price")
      .eq("order_id", order.id)
      .order("id", { ascending: true }),
    supabase
      .from("returns_refunds")
      .select("id, status, created_at")
      .eq("order_id", order.id)
      .eq("type", "return")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const items = itemsResult.data ?? [];
  const openReturn = returnResult.data;
  const productIds = items
    .map((item) => item.product_id)
    .filter((value): value is string => typeof value === "string");

  const { data: productRows } =
    productIds.length > 0
      ? await supabase
          .from("public_products_view")
          .select("id, slug")
          .in("id", productIds)
      : { data: [] };

  const slugById = new Map(
    (productRows ?? []).map((product) => [product.id, product.slug]),
  );

  const deliveryFee =
    Number(order.zone_base_fee) + Number(order.distance_surcharge);
  const isCancelled = order.status === "cancelled";
  const canCancel = order.status === "pending";
  const canReturn =
    order.status === "delivered" &&
    (!openReturn ||
      openReturn.status === "rejected" ||
      openReturn.status === "refunded");
  const paymentLabel =
    order.payment_status === "deposited"
      ? "Cash deposited"
      : order.payment_status === "collected_by_rider"
        ? "Cash collected by rider"
        : "Cash on delivery";

  return (
    <main className="w-full bg-slate-50 pb-16">
      <div className="mx-auto w-full max-w-4xl">
        <OrderTrackingHero
          orderNumber={order.order_number}
          customerPhone={order.customer_phone}
        />
      </div>

      <div className="mx-auto w-full max-w-4xl px-4 pt-5">
        <ClearCartOnOrder clear={placed === "1"} />

        <Link
          href="/orders"
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-brand-700"
        >
          <ArrowLeft size={13} aria-hidden="true" />
          All orders
        </Link>

        {placed === "1" && (
          <div className="mt-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
            <p className="text-sm font-bold text-emerald-900">
              Order placed — thank you!
            </p>
            <p className="mt-0.5 text-xs text-emerald-800">
              Keep {formatBdt(Number(order.total_payable))} ready in cash. The
              rider will collect it on delivery.
            </p>
          </div>
        )}

        {cancelled === "1" && (
          <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
            <p className="text-sm font-bold text-amber-900">Order cancelled</p>
            <p className="mt-0.5 text-xs text-amber-800">
              Reserved stock has been released. You can place a new order any
              time.
            </p>
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-black tracking-tight text-slate-900">
                {order.order_number}
              </h1>
              <OrderStatusPill status={order.status} />
              {isCancelled && (
                <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-red-700 ring-1 ring-inset ring-red-200">
                  <XCircle size={11} aria-hidden="true" />
                  Closed
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Placed {formatDhakaDateTime(order.created_at)}
              {order.delivered_at &&
                ` · Delivered ${formatDhakaDateTime(order.delivered_at)}`}
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_320px]">
          <div className="space-y-4">
            <OrderReceipt
              status={order.status}
              items={items.map((item) => ({
                id: item.id,
                name: item.product_name_snapshot,
                quantity: item.quantity,
                unitPrice: Number(item.unit_price),
                slug: item.product_id
                  ? slugById.get(item.product_id) ?? null
                  : null,
              }))}
              subtotal={Number(order.subtotal)}
              deliveryFee={deliveryFee}
              distanceKm={Number(order.distance_km)}
              totalPayable={Number(order.total_payable)}
              address={order.delivery_address}
            />

            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Contact & payment
              </h2>
              <div className="mt-3 space-y-2 text-sm text-slate-700">
                <p className="flex items-start gap-2">
                  <Phone
                    size={15}
                    className="mt-0.5 shrink-0 text-brand-600"
                    aria-hidden="true"
                  />
                  <span>
                    {order.customer_name} · {order.customer_phone}
                  </span>
                </p>
                <p className="flex items-start gap-2">
                  <Wallet
                    size={15}
                    className="mt-0.5 shrink-0 text-brand-600"
                    aria-hidden="true"
                  />
                  <span>{paymentLabel}</span>
                </p>
                <p className="flex items-start gap-2">
                  <Package
                    size={15}
                    className="mt-0.5 shrink-0 text-brand-600"
                    aria-hidden="true"
                  />
                  <span>
                    {items.length} item{items.length === 1 ? "" : "s"} ·{" "}
                    {order.distance_method === "osrm"
                      ? "Driving route"
                      : "Estimated route"}
                  </span>
                </p>
              </div>

              {order.delivery_lat !== null && order.delivery_lng !== null && (
                <a
                  href={`https://www.openstreetmap.org/?mlat=${order.delivery_lat}&mlon=${order.delivery_lng}#map=17/${order.delivery_lat}/${order.delivery_lng}`}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-800"
                >
                  <MapPin size={13} aria-hidden="true" />
                  Open pinned location
                </a>
              )}
            </section>

            {openReturn && (
              <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-bold text-slate-900">
                    {RETURN_LABEL[openReturn.status]}
                  </p>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600 ring-1 ring-inset ring-slate-200">
                    {openReturn.status === "requested"
                      ? "Under review"
                      : openReturn.status === "approved"
                        ? "Approved"
                        : openReturn.status === "refunded"
                          ? "Refunded"
                          : "Closed"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  Requested {formatDhakaDateTime(openReturn.created_at)}. Our
                  team will contact you if more details are needed.
                </p>
              </section>
            )}

            {canReturn && <ReturnRequestForm orderId={order.id} />}

            {canCancel && (
              <CancelOrderForm
                orderId={order.id}
                orderNumber={order.order_number}
              />
            )}
          </div>

          <aside className="space-y-4">
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:sticky lg:top-20">
              <h2 className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Status
              </h2>

              {isCancelled ? (
                <div className="mt-3 flex items-start gap-2 rounded-xl bg-red-50 px-3 py-3 text-sm text-red-800">
                  <XCircle
                    size={17}
                    className="mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                  <p>
                    This order was cancelled. Reserved stock was released and no
                    payment is due.
                  </p>
                </div>
              ) : (
                <div className="mt-3">
                  <OrderTimeline status={order.status} />
                </div>
              )}

              <p className="mt-4 flex items-start gap-1.5 border-t border-slate-100 pt-3 text-xs text-slate-500">
                <Package
                  size={13}
                  className="mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                The live map refreshes every few seconds while your rider is on
                the move.
              </p>
            </section>
          </aside>
        </div>
      </div>
    </main>
  );
}

import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Circle,
  MapPin,
  Package,
  Phone,
  LifeBuoy,
  RotateCcw,
  Star,
  Wallet,
  XCircle,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import ClearCartOnOrder from "@/components/cart/ClearCartOnOrder";
import CancelOrderForm from "@/components/orders/CancelOrderForm";
import OrderReceipt from "@/components/orders/OrderReceipt";
import OrderReviewForm from "@/components/orders/OrderReviewForm";
import OrderTrackingHero from "@/components/orders/OrderTrackingHero";
import ReorderButton from "@/components/orders/ReorderButton";
import ReturnRequestForm from "@/components/orders/ReturnRequestForm";
import OrderStatusPill from "@/components/storefront/OrderStatusPill";
import { requireUser } from "@/lib/auth/require-user";
import { isUuid } from "@/lib/forms/parse";
import { DELIVERY_TIMELINE, ORDER_STATUS, orderStatusIndex } from "@/lib/orders/status";
import { formatBdt, formatDhakaDateTime, formatNumber } from "@/lib/utils/format";
import type {
  OrderStatus,
  OrderStatusEventRow,
  ReturnRequestStatus,
} from "@/types/database";

export const metadata: Metadata = { title: "Order details · ZingoDelivery" };

const RETURN_LABEL: Record<ReturnRequestStatus, string> = {
  requested: "Return requested",
  approved: "Return approved",
  rejected: "Return rejected",
  refunded: "Refund completed",
};

function OrderTimeline({
  status,
  events,
}: {
  status: OrderStatus;
  events: OrderStatusEventRow[];
}) {
  const current = orderStatusIndex(status);
  const reachedAt = new Map<OrderStatus, string>();

  // Events arrive oldest-first. Keep the first transition into each status.
  for (const event of events) {
    if (!reachedAt.has(event.to_status)) {
      reachedAt.set(event.to_status, event.created_at);
    }
  }

  return (
    <ol className="mt-1">
      {DELIVERY_TIMELINE.map((step, index) => {
        const complete = current >= index;
        const active = current === index;
        const last = index === DELIVERY_TIMELINE.length - 1;
        const { label } = ORDER_STATUS[step];
        const eventAt = reachedAt.get(step);

        return (
          <li
            key={step}
            aria-current={active ? "step" : undefined}
            className="relative flex gap-3 pb-5 last:pb-0"
          >
            {!last && (
              <span
                aria-hidden="true"
                className={`absolute left-[11px] top-7 h-[calc(100%-1.5rem)] w-0.5 rounded-full ${
                  complete ? "bg-brand-500/50" : "bg-line"
                }`}
              />
            )}
            <span
              className={`relative z-10 mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full ring-1 ring-inset ${
                complete
                  ? "bg-gradient-to-br from-brand-500 to-brand-700 text-white ring-brand-600"
                  : "bg-surface text-subtle ring-line"
              }`}
            >
              {complete ? (
                <Check size={13} aria-hidden="true" />
              ) : (
                <Circle size={8} fill="currentColor" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0 pt-0.5">
              <p
                className={`text-sm ${
                  active
                    ? "font-bold text-content"
                    : complete
                      ? "font-medium text-muted"
                      : "text-subtle"
                }`}
              >
                {label}
              </p>
              {eventAt ? (
                <p className="mt-0.5 text-[11px] text-subtle">
                  {active ? "In progress · " : ""}
                  {formatDhakaDateTime(eventAt)}
                </p>
              ) : active ? (
                <p className="mt-0.5 text-[11px] font-semibold text-brand-700 dark:text-brand-300">
                  In progress
                </p>
              ) : null}
            </div>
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
  searchParams: Promise<{
    placed?: string;
    cancelled?: string;
    note?: string;
    promo?: string;
  }>;
}) {
  const { id } = await params;
  const { placed, cancelled, note, promo } = await searchParams;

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

  const [itemsResult, returnResult, noteResult, eventsResult, proofResult, reviewResult] =
    await Promise.all([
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
    // Read the note separately so the page still renders if migration 009 has
    // not been applied yet.
    supabase
      .from("orders")
      .select("delivery_note")
      .eq("id", order.id)
      .maybeSingle(),
    // Timestamps are additive. A missing migration or policy simply leaves the
    // timeline without per-step times.
    supabase
      .from("order_status_events")
      .select("id, order_id, from_status, to_status, actor_id, created_at")
      .eq("order_id", order.id)
      .order("created_at", { ascending: true }),
    // Proof + review are additive (migration 011); tolerate them missing.
    supabase
      .from("orders")
      .select("proof_photo_path")
      .eq("id", order.id)
      .maybeSingle(),
    supabase
      .from("order_reviews")
      .select("*")
      .eq("order_id", order.id)
      .maybeSingle(),
    ]);

  const items = itemsResult.data ?? [];
  const openReturn = returnResult.data;
  const deliveryNote = noteResult.error
    ? null
    : (noteResult.data?.delivery_note ?? null);
  const statusEvents = eventsResult.error ? [] : (eventsResult.data ?? []);
  const cancelledAt =
    statusEvents.filter((event) => event.to_status === "cancelled").at(-1)
      ?.created_at ?? null;
  const existingReview = reviewResult.error ? null : (reviewResult.data ?? null);
  const proofPath = proofResult.error
    ? null
    : (proofResult.data?.proof_photo_path ?? null);

  let proofUrl: string | null = null;
  if (proofPath) {
    const { data: signed } = await supabase.storage
      .from("delivery-proofs")
      .createSignedUrl(proofPath, 3600);
    proofUrl = signed?.signedUrl ?? null;
  }
  const productIds = items
    .map((item) => item.product_id)
    .filter((value): value is string => typeof value === "string");

  const { data: productRows } =
    productIds.length > 0
      ? await supabase
          .from("public_products_view")
          .select(
            "id, name, slug, selling_price, image_url, unit_label, available_stock, status",
          )
          .in("id", productIds)
      : { data: [] };

  const slugById = new Map(
    (productRows ?? []).map((product) => [product.id, product.slug]),
  );
  const productById = new Map(
    (productRows ?? []).map((product) => [product.id, product]),
  );

  const reorderLines = items.flatMap((item) => {
    const product = item.product_id
      ? productById.get(item.product_id)
      : undefined;

    if (
      !product ||
      product.status !== "published" ||
      product.available_stock <= 0
    ) {
      return [];
    }

    return [
      {
        id: product.id,
        name: product.name,
        slug: product.slug,
        price: Number(product.selling_price),
        imageUrl: product.image_url,
        unitLabel: product.unit_label,
        maxStock: product.available_stock,
        quantity: Math.min(item.quantity, product.available_stock),
      },
    ];
  });

  // Collapse duplicate product lines so a reorder never adds the same
  // product twice (quantities are summed, capped at available stock).
  const reorderById = new Map<string, (typeof reorderLines)[number]>();
  for (const line of reorderLines) {
    const existing = reorderById.get(line.id);
    if (existing) {
      existing.quantity = Math.min(
        existing.quantity + line.quantity,
        line.maxStock,
      );
    } else {
      reorderById.set(line.id, { ...line });
    }
  }
  const reorderItems = [...reorderById.values()];

  const deliveryFee =
    Number(order.zone_base_fee) + Number(order.distance_surcharge);
  const isCancelled = order.status === "cancelled";
  const canCancel = order.status === "pending";
  const canRequestChange =
    order.status === "confirmed" ||
    order.status === "preparing" ||
    order.status === "ready_for_pickup" ||
    order.status === "out_for_delivery";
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
    <main className="w-full bg-canvas pb-16">
      <div className="mx-auto w-full max-w-4xl">
        <OrderTrackingHero
          orderNumber={order.order_number}
          customerPhone={order.customer_phone}
        />
      </div>

      <div className="mx-auto w-full max-w-4xl px-4 pt-6">
        <ClearCartOnOrder clear={placed === "1"} />

        <Link
          href="/orders"
          className="inline-flex min-h-11 items-center gap-1 text-xs font-bold text-muted transition hover:text-brand-700 dark:hover:text-brand-300"
        >
          <ArrowLeft size={13} aria-hidden="true" />
          All orders
        </Link>

        {placed === "1" && (
          <div className="alert alert-success mt-3 items-start">
            <CheckCircle2
              size={16}
              className="mt-0.5 shrink-0"
              aria-hidden="true"
            />
            <div>
              <p className="font-bold">Order placed — thank you!</p>
              <p className="mt-0.5 text-xs">
                Keep {formatBdt(Number(order.total_payable))} ready in cash. The
                rider will collect it on delivery.
              </p>
            </div>
          </div>
        )}

        {note === "failed" && (
          <div className="alert alert-warning mt-3 items-start">
            <XCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-bold">Delivery note not saved</p>
              <p className="mt-0.5 text-xs">
                Your order was placed, but the delivery note could not be
                attached. Please call Zingo support or the rider with your
                instructions.
              </p>
            </div>
          </div>
        )}

        {promo === "failed" && (
          <div className="alert alert-warning mt-3 items-start">
            <XCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-bold">Promo code not applied</p>
              <p className="mt-0.5 text-xs">
                Your order was placed, but the discount could not be attached.
                The amount shown below is the final amount to pay. Contact Zingo
                support if you were quoted a discount.
              </p>
            </div>
          </div>
        )}

        {cancelled === "1" && (
          <div className="alert alert-warning mt-3 items-start">
            <XCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-bold">Order cancelled</p>
              <p className="mt-0.5 text-xs">
                Reserved stock has been released. You can place a new order any
                time.
              </p>
            </div>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="title-1 text-content">{order.order_number}</h1>
              <OrderStatusPill status={order.status} />
              {isCancelled && (
                <span className="badge bg-red-50 text-red-700 ring-1 ring-inset ring-red-200 dark:bg-red-950/50 dark:text-red-300 dark:ring-red-900">
                  <XCircle size={11} aria-hidden="true" />
                  Closed
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-subtle">
              Placed {formatDhakaDateTime(order.created_at)}
              {order.delivered_at &&
                ` · Delivered ${formatDhakaDateTime(order.delivered_at)}`}
            </p>
            {reorderItems.length > 0 && (
              <div className="mt-3">
                <ReorderButton
                  items={reorderItems}
                  orderNumber={order.order_number}
                />
              </div>
            )}
          </div>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_330px]">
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

            {proofUrl && (
              <section className="card p-4 sm:p-5">
                <h2 className="eyebrow">Proof of delivery</h2>
                <p className="mt-1 text-xs text-muted">
                  Photo from your rider at handover.
                </p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={proofUrl}
                  alt="Proof of delivery from rider"
                  className="mt-3 max-h-72 w-full rounded-2xl object-cover"
                />
              </section>
            )}

            <section className="card p-4 sm:p-5">
              <h2 className="eyebrow">Contact &amp; payment</h2>

              <dl className="mt-4 grid gap-2.5 sm:grid-cols-2">
                <div className="rounded-2xl border border-line bg-surface-2/60 p-3">
                  <dt className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-subtle">
                    <Phone size={11} aria-hidden="true" />
                    Recipient
                  </dt>
                  <dd className="mt-1 text-sm font-bold text-content">
                    {order.customer_name}
                  </dd>
                  <dd className="text-xs text-muted">{order.customer_phone}</dd>
                </div>

                <div className="rounded-2xl border border-line bg-surface-2/60 p-3">
                  <dt className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-subtle">
                    <Wallet size={11} aria-hidden="true" />
                    Payment
                  </dt>
                  <dd className="mt-1 text-sm font-bold text-content">
                    {paymentLabel}
                  </dd>
                  <dd className="text-xs text-muted">
                    {order.payment_status === "deposited"
                      ? "Settled with Zingo"
                      : order.payment_status === "collected_by_rider"
                        ? "Rider has the cash"
                        : "Pay the rider in BDT"}
                  </dd>
                </div>

                <div className="rounded-2xl border border-line bg-surface-2/60 p-3">
                  <dt className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-subtle">
                    <Package size={11} aria-hidden="true" />
                    Items
                  </dt>
                  <dd className="mt-1 text-sm font-bold text-content">
                    {items.length} item{items.length === 1 ? "" : "s"}
                  </dd>
                  <dd className="text-xs text-muted">
                    {formatBdt(Number(order.subtotal))} goods
                  </dd>
                </div>

                <div className="rounded-2xl border border-line bg-surface-2/60 p-3">
                  <dt className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-subtle">
                    <MapPin size={11} aria-hidden="true" />
                    Route
                  </dt>
                  <dd className="mt-1 text-sm font-bold text-content">
                    {order.distance_method === "osrm"
                      ? "Driving route"
                      : "Estimated route"}
                  </dd>
                  <dd className="text-xs text-muted">
                    {formatNumber(Number(order.distance_km))} km
                  </dd>
                </div>
              </dl>

              {deliveryNote && (
                <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-3 dark:border-amber-900 dark:bg-amber-950/30">
                  <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-300">
                    <Package size={11} aria-hidden="true" />
                    Delivery note
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-amber-900 dark:text-amber-200">
                    {deliveryNote}
                  </p>
                </div>
              )}

              {order.delivery_lat !== null && order.delivery_lng !== null && (
                <a
                  href={`https://www.openstreetmap.org/?mlat=${order.delivery_lat}&mlon=${order.delivery_lng}#map=17/${order.delivery_lat}/${order.delivery_lng}`}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3.5 inline-flex min-h-11 items-center gap-1 text-xs font-bold text-brand-700 hover:text-brand-800 dark:text-brand-300 dark:hover:text-brand-200"
                >
                  <MapPin size={13} aria-hidden="true" />
                  Open pinned location
                </a>
              )}
            </section>

            {openReturn && (
              <section className="card p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-300">
                    <RotateCcw size={16} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-bold text-content">
                        {RETURN_LABEL[openReturn.status]}
                      </p>
                      <span className="badge border border-line bg-surface-2 text-muted">
                        {openReturn.status === "requested"
                          ? "Under review"
                          : openReturn.status === "approved"
                            ? "Approved"
                            : openReturn.status === "refunded"
                              ? "Refunded"
                              : "Closed"}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted">
                      Requested {formatDhakaDateTime(openReturn.created_at)}. Our
                      team will contact you if more details are needed.
                    </p>
                  </div>
                </div>
              </section>
            )}

            {canReturn && <ReturnRequestForm orderId={order.id} />}

            {existingReview ? (
              <section className="card p-4 sm:p-5">
                <h2 className="text-base font-black text-content">Your rating</h2>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="flex" aria-hidden="true">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Star
                          key={star}
                          size={16}
                          className={
                            star <= existingReview.overall_rating
                              ? "fill-amber-400 text-amber-500"
                              : "text-slate-300 dark:text-slate-600"
                          }
                        />
                      ))}
                    </span>
                    <span className="font-bold text-content">
                      {existingReview.overall_rating}/5 overall
                    </span>
                  </span>
                  {existingReview.rider_rating !== null && (
                    <span>
                      Rider {existingReview.rider_rating}/5
                    </span>
                  )}
                </div>
                {existingReview.comment && (
                  <p className="mt-2 text-sm leading-relaxed text-muted">
                    “{existingReview.comment}”
                  </p>
                )}
              </section>
            ) : (
              order.status === "delivered" && (
                <OrderReviewForm orderId={order.id} />
              )
            )}

            <Link
              href={`/support?order=${order.id}`}
              className="card card-hover flex items-center gap-3 p-4"
            >
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300">
                <LifeBuoy size={18} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-bold text-content">
                  {canRequestChange
                    ? "Need to change this order?"
                    : "Need help with this order?"}
                </span>
                <span className="block text-[11px] font-medium text-subtle">
                  {canRequestChange
                    ? order.status === "out_for_delivery"
                      ? "This order is already on the way, so it can't be cancelled here. Message support and we'll help."
                      : "This order is already being prepared, so it can't be cancelled here. Message support and we'll help change it."
                    : "Open a support ticket and we will reply in-app"}
                </span>
              </span>
            </Link>

            {canCancel && (
              <CancelOrderForm
                orderId={order.id}
                orderNumber={order.order_number}
              />
            )}
          </div>

          <aside className="space-y-4">
            <section className="card p-4 sm:p-5 lg:sticky lg:top-24">
              <div className="flex items-center justify-between gap-2">
                <h2 className="eyebrow">Status</h2>
                <OrderStatusPill status={order.status} />
              </div>

              {isCancelled ? (
                <div className="mt-3 flex items-start gap-2 rounded-2xl bg-red-50 px-3 py-3 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-300">
                  <XCircle
                    size={17}
                    className="mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                  <p>
                    This order was cancelled
                    {cancelledAt
                      ? ` on ${formatDhakaDateTime(cancelledAt)}`
                      : ""}
                    . Reserved stock was released and no payment is due.
                  </p>
                </div>
              ) : (
                <div className="mt-4">
                  <OrderTimeline status={order.status} events={statusEvents} />
                </div>
              )}

              <p className="mt-4 flex items-start gap-1.5 border-t border-line pt-3 text-xs leading-relaxed text-subtle">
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

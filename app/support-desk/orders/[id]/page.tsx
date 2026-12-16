import {
  AlertTriangle,
  ArrowLeft,
  Bike,
  Camera,
  Clock3,
  MapPin,
  Phone,
  ReceiptText,
  RotateCcw,
  Store,
  UserRound,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import StatusPill from "@/components/admin/StatusPill";
import SupportOrderActions from "@/components/support/SupportOrderActions";
import OrderStatusPill from "@/components/storefront/OrderStatusPill";
import { requireSupport } from "@/lib/auth/require-support";
import { isUuid } from "@/lib/forms/parse";
import { adminCard } from "@/lib/ui/admin";
import { formatBdt, formatDhakaDateTime, formatNumber } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Support order detail · ZingoDelivery" };

const EVENT_LABEL: Record<string, string> = {
  pending: "Order placed",
  confirmed: "Confirmed",
  preparing: "Preparing",
  ready_for_pickup: "Ready for pickup",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

const RETURN_LABEL: Record<string, string> = {
  requested: "Requested",
  approved: "Approved",
  rejected: "Rejected",
  refunded: "Refunded",
};

function returnTone(status: string): "amber" | "brand" | "emerald" | "red" {
  if (status === "refunded") return "emerald";
  if (status === "approved") return "brand";
  if (status === "rejected") return "red";
  return "amber";
}

export default async function SupportOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const { supabase } = await requireSupport();

  const { data: order, error: orderError } = await supabase
    .from("orders")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (orderError) {
    throw new Error("Order could not be loaded. Refresh to retry.");
  }
  if (!order) notFound();

  const [
    itemsResult,
    eventsResult,
    returnsResult,
    codResult,
    issuesResult,
    ridersResult,
    merchantResult,
    creditsResult,
    customerResult,
    reviewResult,
  ] = await Promise.all([
    supabase
      .from("order_items")
      .select("id, product_name_snapshot, quantity, unit_price")
      .eq("order_id", order.id)
      .order("id", { ascending: true }),
    supabase
      .from("order_status_events")
      .select("id, from_status, to_status, created_at")
      .eq("order_id", order.id)
      .order("created_at", { ascending: true }),
    supabase
      .from("returns_refunds")
      .select("*")
      .eq("order_id", order.id)
      .order("created_at", { ascending: false }),
    supabase.from("cod_ledger").select("*").eq("order_id", order.id).maybeSingle(),
    supabase
      .from("rider_issue_reports")
      .select("id, category, note, status, created_at")
      .eq("order_id", order.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("profiles")
      .select("id, full_name, phone")
      .eq("role", "rider")
      .eq("is_active", true)
      .order("full_name", { ascending: true }),
    order.merchant_id
      ? supabase
          .from("merchants")
          .select("id, store_name, phone")
          .eq("id", order.merchant_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    order.customer_id
      ? supabase
          .from("store_credits")
          .select("id, amount, reason, created_at")
          .eq("customer_id", order.customer_id)
          .order("created_at", { ascending: false })
          .limit(10)
      : Promise.resolve({ data: [], error: null }),
    order.customer_id
      ? supabase
          .from("profiles")
          .select("id, full_name, phone, is_active")
          .eq("id", order.customer_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase
      .from("order_reviews")
      .select("id, overall_rating, comment, created_at")
      .eq("order_id", order.id)
      .maybeSingle(),
  ]);

  const items = itemsResult.data ?? [];
  const events = eventsResult.data ?? [];
  const returns = returnsResult.data ?? [];
  const cod = codResult.data;
  const issues = issuesResult.data ?? [];
  const riders = ridersResult.data ?? [];
  const merchant = merchantResult.data;
  const credits = creditsResult.data ?? [];
  const customer = customerResult.data;
  const review = reviewResult.data;

  const loadFailed = [
    itemsResult,
    eventsResult,
    returnsResult,
    codResult,
    issuesResult,
    ridersResult,
    merchantResult,
    creditsResult,
    customerResult,
    reviewResult,
  ].some((result) => Boolean(result.error));

  let proofUrl: string | null = null;
  if (order.proof_photo_path) {
    const { data: signed } = await supabase.storage
      .from("delivery-proofs")
      .createSignedUrl(order.proof_photo_path, 3600);
    proofUrl = signed?.signedUrl ?? null;
  }

  const isClosed =
    order.status === "delivered" || order.status === "cancelled";
  const riderOptions = riders.map((rider) => ({
    id: rider.id,
    label:
      rider.full_name?.trim() || rider.phone?.trim() || rider.id.slice(0, 8),
  }));
  const orderReturns = returns.map((request) => ({
    id: request.id,
    status: request.status,
    refund_amount: Number(request.refund_amount),
    type: request.type,
    reason: request.reason,
  }));
  const outstandingCod = cod
    ? Math.max(0, Number(cod.collected_amount) - Number(cod.deposited_amount))
    : 0;

  return (
    <div>
      <Link
        href="/support-desk/queue"
        className="inline-flex items-center gap-1 text-xs font-bold text-muted transition hover:text-brand-700 dark:hover:text-brand-300"
      >
        <ArrowLeft size={13} aria-hidden="true" />
        Back to exception queue
      </Link>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-black uppercase tracking-[0.16em] text-brand-600">
            Support order view
          </p>
          <h1 className="mt-1 text-2xl font-black tracking-tight text-content">
            {order.order_number}
          </h1>
          <p className="mt-1 text-xs text-muted">
            Placed {formatDhakaDateTime(order.created_at)} · {order.customer_name}
          </p>
        </div>
        <OrderStatusPill status={order.status} />
      </div>

      {loadFailed && (
        <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          Some order details could not be loaded. Actions below still validate on the server.
        </p>
      )}

      {order.status === "cancelled" && (
        <p role="status" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          This order is cancelled. Stock has been released and no further status changes are possible.
        </p>
      )}

      <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          <section className={`${adminCard} p-4 sm:p-5`}>
            <h2 className="text-sm font-black uppercase tracking-wide text-muted">
              Customer &amp; delivery
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="flex items-start gap-2 text-sm">
                <UserRound size={15} className="mt-0.5 shrink-0 text-subtle" aria-hidden="true" />
                <div>
                  <p className="text-xs text-muted">Customer</p>
                  <p className="font-bold text-content">{order.customer_name}</p>
                  {customer && (
                    <p className="text-[11px] text-muted">
                      Account: {customer.full_name?.trim() || "—"}
                      {!customer.is_active ? " · inactive" : ""}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-start gap-2 text-sm">
                <Phone size={15} className="mt-0.5 shrink-0 text-subtle" aria-hidden="true" />
                <div>
                  <p className="text-xs text-muted">Phone</p>
                  <a href={`tel:${order.customer_phone}`} className="font-bold text-brand-700 dark:text-brand-300">
                    {order.customer_phone}
                  </a>
                </div>
              </div>
              <div className="flex items-start gap-2 text-sm sm:col-span-2">
                <MapPin size={15} className="mt-0.5 shrink-0 text-subtle" aria-hidden="true" />
                <div>
                  <p className="text-xs text-muted">Delivery address</p>
                  <p className="font-semibold leading-relaxed text-content">{order.delivery_address}</p>
                  <p className="mt-0.5 text-[11px] text-muted">
                    {formatNumber(Number(order.distance_km))} km · {order.distance_method}
                  </p>
                  {order.delivery_note && (
                    <p className="mt-1 rounded-lg bg-surface-2 px-2.5 py-2 text-xs text-muted">
                      Note: {order.delivery_note}
                    </p>
                  )}
                </div>
              </div>
              {merchant && (
                <div className="flex items-start gap-2 text-sm sm:col-span-2">
                  <Store size={15} className="mt-0.5 shrink-0 text-subtle" aria-hidden="true" />
                  <div>
                    <p className="text-xs text-muted">Merchant store</p>
                    <p className="font-bold text-content">{merchant.store_name}</p>
                    {merchant.phone && (
                      <p className="text-[11px] text-muted">{merchant.phone}</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>

          <section className={`${adminCard} p-4 sm:p-5`}>
            <h2 className="text-sm font-black uppercase tracking-wide text-muted">
              Items &amp; totals
            </h2>
            {items.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No items recorded.</p>
            ) : (
              <ul className="mt-3 divide-y divide-line">
                {items.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <span className="min-w-0">
                      <span className="block font-bold text-content">{item.product_name_snapshot}</span>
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
                <dt className="text-muted">Delivery fee</dt>
                <dd className="font-bold tabular-nums text-content">
                  {formatBdt(Number(order.zone_base_fee) + Number(order.distance_surcharge))}
                </dd>
              </div>
              <div className="flex justify-between border-t border-line pt-2 text-sm">
                <dt className="font-bold text-content">COD total</dt>
                <dd className="font-black tabular-nums text-content">{formatBdt(Number(order.total_payable))}</dd>
              </div>
            </dl>
            {order.merchant_note && (
              <p className="mt-3 rounded-lg bg-surface-2 px-2.5 py-2 text-xs text-muted">
                Merchant note: {order.merchant_note}
              </p>
            )}
            {order.admin_notes && (
              <p className="mt-2 whitespace-pre-wrap rounded-lg bg-surface-2 px-2.5 py-2 text-xs text-muted">
                Internal ops note: {order.admin_notes}
              </p>
            )}
          </section>

          <section className={`${adminCard} p-4 sm:p-5`}>
            <h2 className="flex items-center gap-1.5 text-sm font-black uppercase tracking-wide text-muted">
              <Clock3 size={15} aria-hidden="true" />
              Status timeline
            </h2>
            {events.length === 0 ? (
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
                      <span className="block text-[11px] text-muted">
                        {formatDhakaDateTime(event.created_at)}
                        {event.from_status ? ` · from ${event.from_status.replace(/_/g, " ")}` : ""}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section id="returns" className={`${adminCard} p-4 sm:p-5`}>
            <h2 className="flex items-center gap-1.5 text-sm font-black uppercase tracking-wide text-muted">
              <RotateCcw size={15} aria-hidden="true" />
              Returns &amp; refunds
            </h2>
            {returns.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No return or cancellation requests on this order.</p>
            ) : (
              <ul className="mt-3 divide-y divide-line">
                {returns.map((request) => (
                  <li key={request.id} className="py-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-content">
                        {request.type === "return" ? "Return" : "Cancellation"}
                      </span>
                      <StatusPill tone={returnTone(request.status)}>
                        {RETURN_LABEL[request.status] ?? request.status}
                      </StatusPill>
                      <span className="text-xs font-bold tabular-nums text-content">
                        {formatBdt(Number(request.refund_amount))}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted">{request.reason}</p>
                    {request.admin_decision_note && (
                      <p className="mt-1 text-[11px] text-muted">
                        Decision note: {request.admin_decision_note}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {(issues.length > 0 || credits.length > 0 || review) && (
            <section className={`${adminCard} p-4 sm:p-5`}>
              <h2 className="flex items-center gap-1.5 text-sm font-black uppercase tracking-wide text-muted">
                <AlertTriangle size={15} aria-hidden="true" />
                Field reports, credits &amp; reviews
              </h2>
              {issues.length > 0 && (
                <ul className="mt-3 divide-y divide-line">
                  {issues.map((issue) => (
                    <li key={issue.id} className="py-2.5 text-xs">
                      <span className="font-bold text-content">{issue.category.replace(/_/g, " ")}</span>
                      <span className="text-muted"> · {issue.status} · {formatDhakaDateTime(issue.created_at)}</span>
                      {issue.note && <p className="mt-0.5 text-muted">{issue.note}</p>}
                    </li>
                  ))}
                </ul>
              )}
              {credits.length > 0 && (
                <ul className="mt-3 divide-y divide-line">
                  {credits.map((credit) => (
                    <li key={credit.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                      <span className="min-w-0">
                        <span className="block font-bold text-content">{credit.reason}</span>
                        <span className="text-muted">{formatDhakaDateTime(credit.created_at)}</span>
                      </span>
                      <span className="font-bold text-emerald-700 dark:text-emerald-300">
                        {formatBdt(Number(credit.amount))}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {review && (
                <p className="mt-3 rounded-lg bg-surface-2 px-2.5 py-2 text-xs text-muted">
                  Review: {review.overall_rating}/5 · {review.comment || "No comment"}
                </p>
              )}
            </section>
          )}
        </div>

        <aside className="space-y-4">
          <section className={`${adminCard} p-4`}>
            <h2 className="flex items-center gap-1.5 text-sm font-black text-content">
              <Bike size={15} aria-hidden="true" />
              Rider &amp; dispatch
            </h2>
            <p className="mt-1 text-xs text-muted">
              {order.trip_id
                ? "This order is part of a delivery trip. Reassign it from admin Trip dispatch."
                : order.rider_id
                  ? "A rider is assigned. You can reassign to another active rider below."
                  : "No rider assigned yet."}
            </p>
            {order.accepted_at && (
              <p className="mt-2 text-[11px] text-muted">
                Merchant accepted {formatDhakaDateTime(order.accepted_at)}
                {order.merchant_prep_minutes !== null
                  ? ` · ${formatNumber(order.merchant_prep_minutes)} min prep`
                  : ""}
              </p>
            )}
          </section>

          <section className={`${adminCard} p-4`}>
            <h2 className="flex items-center gap-1.5 text-sm font-black text-content">
              <Wallet size={15} aria-hidden="true" />
              COD snapshot
            </h2>
            {cod ? (
              <dl className="mt-2 space-y-1 text-xs">
                <div className="flex justify-between">
                  <dt className="text-muted">Expected</dt>
                  <dd className="font-bold tabular-nums text-content">{formatBdt(Number(cod.expected_amount))}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">Collected</dt>
                  <dd className="font-bold tabular-nums text-content">{formatBdt(Number(cod.collected_amount))}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">Deposited</dt>
                  <dd className="font-bold tabular-nums text-content">{formatBdt(Number(cod.deposited_amount))}</dd>
                </div>
                <div className="flex justify-between border-t border-line pt-1">
                  <dt className="font-bold text-content">Outstanding cash</dt>
                  <dd className="font-black tabular-nums text-content">{formatBdt(outstandingCod)}</dd>
                </div>
                <p className="pt-1 text-[11px] text-muted">
                  Status: {cod.status.replace(/_/g, " ")} · read-only from support
                </p>
              </dl>
            ) : (
              <p className="mt-2 text-xs text-muted">
                No COD ledger entry yet. A ledger is created when the rider collects cash.
              </p>
            )}
          </section>

          <section className={`${adminCard} p-4`}>
            <h2 className="flex items-center gap-1.5 text-sm font-black text-content">
              <Camera size={15} aria-hidden="true" />
              Delivery proof
            </h2>
            {proofUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={proofUrl}
                alt={`Delivery proof for ${order.order_number}`}
                className="mt-2 w-full rounded-xl border border-line object-cover"
              />
            ) : (
              <p className="mt-2 text-xs text-muted">
                No proof photo attached. Proofs are read-only for support.
              </p>
            )}
            {order.proof_attached_at && (
              <p className="mt-1 text-[11px] text-muted">
                Attached {formatDhakaDateTime(order.proof_attached_at)}
              </p>
            )}
          </section>

          <section className="space-y-4">
            <div>
              <h2 className="mb-2 flex items-center gap-1.5 px-1 text-sm font-black text-content">
                <ReceiptText size={15} aria-hidden="true" />
                Support actions
              </h2>
              <SupportOrderActions
                orderId={order.id}
                customerId={order.customer_id}
                currentRiderId={order.rider_id}
                riders={riderOptions}
                returns={orderReturns}
                canCancel={!isClosed}
                canReassign={!isClosed && !order.trip_id}
              />
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

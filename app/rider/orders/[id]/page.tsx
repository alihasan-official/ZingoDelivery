import {
  ArrowLeft,
  Banknote,
  Check,
  CheckCircle2,
  Clock3,
  MapPin,
  MessageCircle,
  Navigation,
  Package,
  Phone,
  Truck,
  Wallet,
  XCircle,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import IssueReportForm from "@/components/rider/IssueReportForm";
import PickupItems from "@/components/rider/PickupItems";
import type { PickupItemRow } from "@/components/rider/PickupItems";
import ProofUpload from "@/components/rider/ProofUpload";
import { DeliveryForm, PickupForm } from "@/components/rider/RiderOrderActions";
import RiderLiveGps from "@/components/rider/RiderLiveGps";
import OrderStatusPill from "@/components/storefront/OrderStatusPill";
import { estimateMinutesForKm } from "@/lib/delivery/geo";
import { requireRider } from "@/lib/auth/require-rider";
import { isUuid } from "@/lib/forms/parse";
import { formatBdt, formatDhakaDateTime, formatNumber } from "@/lib/utils/format";
import type { Json, RiderActiveOrder, RiderPickupStop } from "@/types/database";

export const metadata: Metadata = { title: "Delivery · Zingo Rider" };

function isObject(value: Json): value is { [key: string]: Json | undefined } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function extractStops(payload: Json, orderId: string): RiderPickupStop[] {
  if (!isObject(payload)) return [];
  const active = Array.isArray(payload.active) ? payload.active : [];
  for (const entry of active) {
    if (!isObject(entry) || entry.id !== orderId) continue;
    const stops = entry.pickup_stops;
    if (!Array.isArray(stops)) return [];
    const out: RiderPickupStop[] = [];
    for (const s of stops) {
      if (!isObject(s)) continue;
      const kind = "supplier" as const;
      const itemsRaw = Array.isArray(s.items) ? s.items : [];
      const completedAt = typeof s.completed_at === "string" ? s.completed_at : null;
      out.push({
        kind,
        label: typeof s.label === "string" ? s.label : "Supplier pickup",
        area: typeof s.area === "string" ? s.area : null,
        phone: typeof s.phone === "string" ? s.phone : null,
        lat: typeof s.lat === "number" && Number.isFinite(s.lat) ? s.lat : null,
        lng: typeof s.lng === "number" && Number.isFinite(s.lng) ? s.lng : null,
        stop_key: typeof s.stop_key === "string" ? s.stop_key : null,
        completed_at: completedAt,
        completed: s.completed === true || completedAt !== null,
        items: itemsRaw.flatMap((it) => {
          if (!isObject(it)) return [];
          return [{ name: typeof it.name === "string" ? it.name : "", quantity: typeof it.quantity === "number" ? it.quantity : 0 }];
        }),
      });
    }
    return out;
  }
  return [];
}

function initialsFor(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .map((part) => part[0])
      .slice(0, 2)
      .join("")
      .toUpperCase() || "C"
  );
}

function statusHeadline(status: string, customerName: string): string {
  switch (status) {
    case "out_for_delivery":
      return `On the way to ${customerName}`;
    case "ready_for_pickup":
      return "Collect your pickup items";
    case "confirmed":
    case "preparing":
      return "Order being prepared";
    case "delivered":
      return "Delivered";
    case "cancelled":
      return "Delivery cancelled";
    default:
      return "Active delivery";
  }
}

function statusHint(status: string): string {
  switch (status) {
    case "out_for_delivery":
      return "Keep GPS on and hand over the parcel to collect COD.";
    case "ready_for_pickup":
      return "Tick every item as collected, then start the trip below.";
    case "confirmed":
    case "preparing":
      return "Collect your pickup items. The pickup button unlocks when the order is ready.";
    case "delivered":
      return "Cash is logged in your COD ledger.";
    default:
      return "";
  }
}

function DeliveryProgress({ status }: { status: string }) {
  const pickedUp = status === "out_for_delivery" || status === "delivered";
  const delivered = status === "delivered";
  const steps = [
    { label: "Assigned", done: true, current: status === "confirmed" || status === "preparing" },
    { label: "Picked up", done: pickedUp, current: status === "ready_for_pickup" },
    { label: "Delivered", done: delivered, current: status === "out_for_delivery" },
  ];

  return (
    <ol className="flex items-start" aria-label="Delivery progress">
      {steps.map((step, index) => (
        <li
          key={step.label}
          className={`flex items-center ${index < steps.length - 1 ? "flex-1" : ""}`}
        >
          <span className="flex flex-col items-center gap-1">
            <span
              className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-black ${
                step.done
                  ? "bg-emerald-500 text-white"
                  : step.current
                    ? "bg-white text-brand-800 ring-2 ring-emerald-300"
                    : "bg-white/20 text-white ring-1 ring-inset ring-white/40"
              }`}
              aria-hidden="true"
            >
              {step.done ? <Check size={13} /> : index + 1}
            </span>
            <span
              className={`whitespace-nowrap text-[10px] font-bold ${
                step.done || step.current ? "text-white" : "text-brand-200"
              }`}
            >
              {step.label}
            </span>
          </span>
          {index < steps.length - 1 && (
            <span
              className={`mx-1.5 mb-5 h-0.5 flex-1 rounded-full ${
                steps[index + 1]?.done ? "bg-emerald-400" : "bg-white/25"
              }`}
              aria-hidden="true"
            />
          )}
        </li>
      ))}
    </ol>
  );
}

export default async function RiderOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  if (!isUuid(id)) {
    notFound();
  }

  const { supabase, user } = await requireRider();

  const { data: order } = await supabase
    .from("orders")
    .select("*")
    .eq("id", id)
    .eq("rider_id", user.id)
    .maybeSingle();

  if (!order) {
    notFound();
  }

  const [itemsResult, codResult, zoneResult, myOrdersResult] = await Promise.all([
    supabase
      .from("order_items")
      .select("id, product_name_snapshot, quantity, unit_price, item_status, purchased_at")
      .eq("order_id", order.id)
      .order("id", { ascending: true }),
    supabase
      .from("cod_ledger")
      .select("*")
      .eq("order_id", order.id)
      .maybeSingle(),
    order.zone_id
      ? supabase
          .from("zones")
          .select("name")
          .eq("id", order.zone_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase.rpc("get_rider_my_orders"),
  ]);

  const items = itemsResult.data ?? [];
  const pickupItems: PickupItemRow[] = items.map((item) => ({
    id: item.id,
    name: item.product_name_snapshot,
    quantity: item.quantity,
    item_status: item.item_status ?? "pending",
    purchased_at: item.purchased_at ?? null,
  }));
  const cod = codResult.data;
  const zone = zoneResult.data;
  const pickupStops = myOrdersResult.data ? extractStops(myOrdersResult.data, order.id) : [];
  const detailError =
    itemsResult.error?.message ??
    codResult.error?.message ??
    zoneResult.error?.message ??
    myOrdersResult.error?.message ??
    null;
  const total = Number(order.total_payable);
  const payout = Number(order.rider_cost);
  const distanceKm = Number(order.distance_km);
  const delivered = order.status === "delivered";
  const cancelled = order.status === "cancelled";
  // Trip orders are worked from the sequenced trip stop list on the rider
  // home page. The legacy per-order pickup/delivery forms and tick list
  // are hidden for them so sequencing can never be bypassed here.
  const inTrip = order.trip_id !== null && order.trip_id !== undefined;
  const canPickup = !inTrip && order.status === "ready_for_pickup";
  const canDeliver = !inTrip && order.status === "out_for_delivery";
  const mapsHref =
    order.delivery_lat !== null && order.delivery_lng !== null
      ? `https://www.google.com/maps/search/?api=1&query=${order.delivery_lat},${order.delivery_lng}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order.delivery_address)}`;

  let proofUrl: string | null = null;
  if (order.proof_photo_path) {
    const { data: signed } = await supabase.storage
      .from("delivery-proofs")
      .createSignedUrl(order.proof_photo_path, 3600);
    proofUrl = signed?.signedUrl ?? null;
  }

  const gpsEligible =
    order.status === "confirmed" ||
    order.status === "preparing" ||
    order.status === "ready_for_pickup" ||
    order.status === "out_for_delivery";

  const liveOrder: RiderActiveOrder | null = gpsEligible
    ? {
        id: order.id,
        order_number: order.order_number,
        status: order.status,
        created_at: order.created_at,
        total_payable: total,
        rider_cost: payout,
        distance_km: distanceKm,
        delivery_address: order.delivery_address,
        delivery_note: order.delivery_note,
        customer_name: order.customer_name,
        customer_phone: order.customer_phone,
        delivery_lat: order.delivery_lat,
        delivery_lng: order.delivery_lng,
        zone_name: zone?.name ?? "Zone",
        pickup_stops: pickupStops,
        items: items.map((item) => ({
          id: item.id,
          name: item.product_name_snapshot,
          quantity: item.quantity,
          item_status: item.item_status ?? "pending",
          purchased_at: item.purchased_at ?? null,
        })),
      }
    : null;

  const etaMinutes = estimateMinutesForKm(distanceKm);
  const itemCount = items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  const headline = statusHeadline(order.status, order.customer_name);
  const hint = statusHint(order.status);

  return (
    <main
      className={`mx-auto w-full max-w-3xl px-4 pt-4 ${
        canPickup || canDeliver ? "pb-52" : "pb-10"
      }`}
    >
      <Link
        href="/rider?tab=active"
        className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-bold text-muted shadow-sm transition hover:text-brand-700"
      >
        <ArrowLeft size={14} aria-hidden="true" />
        Active deliveries
      </Link>

      <section className="mt-3 overflow-hidden rounded-3xl bg-gradient-to-br from-brand-950 via-brand-900 to-brand-700 p-4 text-white shadow-glow sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 text-[10px] font-black uppercase tracking-[0.18em] text-brand-200">
              <Truck size={12} aria-hidden="true" />
              {order.order_number} · {zone?.name ?? "Zone"}
            </p>
            <h1 className="mt-1 text-xl font-black tracking-tight sm:text-2xl">
              {headline}
            </h1>
            {hint && (
              <p className="mt-1 max-w-md text-xs leading-relaxed text-brand-100">
                {hint}
              </p>
            )}
            <p className="mt-1 text-[11px] text-brand-200">
              Assigned {formatDhakaDateTime(order.created_at)}
              {order.delivered_at &&
                ` · Delivered ${formatDhakaDateTime(order.delivered_at)}`}
            </p>
          </div>

          <div className="shrink-0 rounded-2xl bg-white/10 px-3.5 py-2.5 text-right ring-1 ring-inset ring-white/20">
            <p className="flex items-center justify-end gap-1 text-[10px] font-bold uppercase tracking-wide text-brand-200">
              <Banknote size={11} aria-hidden="true" />
              Collect COD
            </p>
            <p className="text-xl font-black">{formatBdt(total)}</p>
            <p className="text-[11px] text-brand-100">
              You earn{" "}
              <span className="font-black text-white">
                {payout > 0 ? formatBdt(payout) : "Pending"}
              </span>
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
          <OrderStatusPill status={order.status} />
          {distanceKm > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 ring-1 ring-inset ring-white/15">
              <MapPin size={11} aria-hidden="true" />
              {formatNumber(distanceKm)} km
            </span>
          )}
          {gpsEligible && (
            <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 ring-1 ring-inset ring-white/15">
              <Clock3 size={11} aria-hidden="true" />
              Est. ~{formatNumber(etaMinutes)} min
            </span>
          )}
          {itemCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 ring-1 ring-inset ring-white/15">
              <Package size={11} aria-hidden="true" />
              {formatNumber(itemCount)} item{itemCount === 1 ? "" : "s"}
            </span>
          )}
        </div>

        {(gpsEligible || delivered) && (
          <div className="mt-4 border-t border-white/15 pt-3.5">
            <DeliveryProgress status={order.status} />
          </div>
        )}
      </section>

      {detailError && (
        <p
          className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
          role="alert"
        >
          Some order details could not be loaded. Refresh before collecting
          cash or starting the trip.
        </p>
      )}

      {liveOrder && (
        <section className="mt-4" aria-label="Live route map">
          <RiderLiveGps orders={[liveOrder]} />
        </section>
      )}

      <section className="mt-4 rounded-3xl border border-line bg-surface p-4 shadow-soft">
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-sm font-black text-white shadow-glow"
          >
            {initialsFor(order.customer_name)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-black uppercase tracking-[0.16em] text-muted">
              Customer · Drop-off
            </p>
            <p className="mt-0.5 truncate text-base font-black tracking-tight text-content">
              {order.customer_name}
            </p>
            <p className="text-xs text-muted">{order.customer_phone}</p>
            <p className="mt-1.5 flex items-start gap-1.5 text-xs leading-relaxed text-muted">
              <MapPin
                size={13}
                className="mt-0.5 shrink-0 text-red-500"
                aria-hidden="true"
              />
              <span>{order.delivery_address}</span>
            </p>
            {order.delivery_note && (
              <p className="mt-2 flex items-start gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] font-semibold text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                <Package size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>Note: {order.delivery_note}</span>
              </p>
            )}
            {distanceKm > 0 && (
              <p className="mt-1.5 text-[11px] text-subtle">
                {formatNumber(distanceKm)} km ({order.distance_method})
              </p>
            )}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <a
            href={`tel:${order.customer_phone}`}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl bg-brand-700 px-2 text-xs font-black text-white shadow-sm transition hover:bg-brand-800"
          >
            <Phone size={15} aria-hidden="true" />
            Call
          </a>
          <a
            href={`sms:${order.customer_phone}`}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border border-line bg-surface px-2 text-xs font-black text-content transition hover:bg-surface-2"
          >
            <MessageCircle size={15} aria-hidden="true" />
            Message
          </a>
          <a
            href={mapsHref}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border border-line bg-surface px-2 text-xs font-black text-content transition hover:bg-surface-2"
          >
            <Navigation size={15} aria-hidden="true" />
            Navigate
          </a>
        </div>
      </section>

      {inTrip && !delivered && !cancelled && (
        <section className="mt-4 rounded-3xl border border-brand-200 bg-brand-50 p-4 dark:border-brand-900 dark:bg-brand-950/50">
          <p className="flex items-center gap-1.5 text-sm font-bold text-brand-900 dark:text-brand-200">
            <Truck size={16} aria-hidden="true" />
            Part of your delivery trip
          </p>
          <p className="mt-1 text-xs leading-relaxed text-brand-800 dark:text-brand-300">
            Collect and deliver this order from the trip stop list, in order —
            pickup stops, navigation and COD are all handled there.
          </p>
          <Link
            href="/rider?tab=active"
            className="mt-3 inline-flex min-h-10 items-center rounded-2xl bg-brand-700 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-brand-800"
          >
            Open my trip stop list
          </Link>
        </section>
      )}

      {!inTrip && !delivered && !cancelled && pickupItems.length > 0 && (
        <section className="mt-4 rounded-3xl border border-line bg-surface p-4 shadow-soft">
          <h2 className="text-sm font-black tracking-tight text-content">
            Pickup checklist
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Tick each item as you collect it. Pickup can be confirmed once
            every item is collected.
          </p>
          <div className="mt-3">
            <PickupItems items={pickupItems} orderId={order.id} mapsHref={mapsHref} />
          </div>
        </section>
      )}

      {canPickup && (
        <section className="mt-4 rounded-3xl border border-brand-200 bg-brand-50 p-4 dark:border-brand-900 dark:bg-brand-950/50">
          <p className="text-sm font-bold text-brand-900 dark:text-brand-200">
            Collect the packed order from every item
          </p>
          <p className="mt-0.5 text-xs leading-relaxed text-brand-800 dark:text-brand-300">
            Confirm pickup only after all items are with you. This moves the
            order to “out for delivery”.
          </p>
          <p className="mt-2 text-xs font-semibold text-brand-800 dark:text-brand-300">
            Use the button pinned at the bottom once every item above is ticked
            as collected.
          </p>
        </section>
      )}

      {canDeliver && (
        <section className="mt-4 rounded-3xl border border-line bg-surface p-4 shadow-soft">
          <h2 className="text-sm font-black tracking-tight text-content">
            Proof before handover
          </h2>
          <div className="mt-3">
            <ProofUpload orderId={order.id} initialProofUrl={proofUrl} />
          </div>
          <p className="mt-2 text-xs font-semibold text-muted">
            When the parcel is handed over, use the button pinned at the bottom
            to collect the cash and complete the delivery.
          </p>
        </section>
      )}

      {(canPickup || canDeliver) && <IssueReportForm orderId={order.id} />}

      {delivered && (
        <section className="mt-4 rounded-3xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/40">
          <p className="flex items-center gap-1.5 text-sm font-bold text-emerald-900 dark:text-emerald-200">
            <CheckCircle2 size={16} aria-hidden="true" />
            Delivered and cash logged
          </p>
          <p className="mt-0.5 text-xs text-emerald-800 dark:text-emerald-300">
            {cod
              ? `${formatBdt(Number(cod.collected_amount))} collected. ${formatBdt(Math.max(0, Number(cod.collected_amount) - Number(cod.deposited_amount)))} still to deposit with the admin team.`
              : "Cash collection is recorded in your COD ledger."}
          </p>
          {proofUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={proofUrl}
              alt="Proof of delivery"
              className="mt-2 h-40 w-full rounded-2xl object-cover"
            />
          )}
        </section>
      )}

      {cancelled && (
        <section className="mt-4 rounded-3xl border border-red-200 bg-red-50 p-4 dark:border-red-900 dark:bg-red-950/40">
          <p className="flex items-center gap-1.5 text-sm font-bold text-red-900 dark:text-red-200">
            <XCircle size={16} aria-hidden="true" />
            This delivery was cancelled
          </p>
          <p className="mt-0.5 text-xs text-red-800 dark:text-red-300">
            Do not collect cash.
          </p>
        </section>
      )}

      <section className="mt-4 rounded-3xl border border-line bg-surface p-4 shadow-soft">
        <h2 className="flex items-center gap-1.5 text-sm font-black tracking-tight text-content">
          <Package size={15} aria-hidden="true" className="text-brand-600" />
          Parcel contents
        </h2>
        {items.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No item details available.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 py-2 text-sm"
              >
                <span className="min-w-0 truncate text-content">
                  {item.quantity} × {item.product_name_snapshot}
                </span>
                <span className="shrink-0 font-semibold text-content">
                  {formatBdt(Number(item.unit_price) * Number(item.quantity))}
                </span>
              </li>
            ))}
          </ul>
        )}
        <dl className="mt-2 space-y-1.5 border-t border-line pt-2 text-sm">
          <div className="flex items-center justify-between">
            <dt className="text-muted">Subtotal</dt>
            <dd className="font-semibold text-content">
              {formatBdt(Number(order.subtotal))}
            </dd>
          </div>
          <div className="flex items-center justify-between">
            <dt className="text-muted">Delivery fee</dt>
            <dd className="font-semibold text-content">
              {formatBdt(Number(order.zone_base_fee) + Number(order.distance_surcharge))}
            </dd>
          </div>
          <div className="flex items-center justify-between border-t border-line pt-2">
            <dt className="flex items-center gap-1 font-bold text-content">
              <Wallet size={14} aria-hidden="true" />
              Collect in cash
            </dt>
            <dd className="text-lg font-black text-content">{formatBdt(total)}</dd>
          </div>
        </dl>
      </section>

      {(canPickup || canDeliver) && (
        <div className="fixed inset-x-0 bottom-0 z-40 rounded-t-[1.75rem] border-t border-line bg-surface/95 pb-[max(0.85rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-12px_40px_rgba(6,40,26,0.18)] backdrop-blur">
          <div className="mx-auto w-full max-w-3xl px-4">
            {canPickup && (
              <>
                <p className="mb-2 text-center text-[11px] font-semibold text-muted">
                  Every stop collected? Start the trip to the customer.
                </p>
                <PickupForm orderId={order.id} />
              </>
            )}
            {canDeliver && (
              <>
                <p className="mb-2 text-center text-[11px] font-semibold text-muted">
                  Parcel handed over? Complete the delivery and collect{" "}
                  {formatBdt(total)}.
                </p>
                <DeliveryForm orderId={order.id} total={total} />
              </>
            )}
          </div>
        </div>
      )}
    </main>
  );
}

import {
  ArrowLeft,
  CheckCircle2,
  MapPin,
  Navigation,
  Package,
  Phone,
  Store,
  Truck,
  UserRound,
  Wallet,
  XCircle,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import IssueReportForm from "@/components/rider/IssueReportForm";
import ProofUpload from "@/components/rider/ProofUpload";
import { DeliveryForm, PickupForm } from "@/components/rider/RiderOrderActions";
import RiderLiveGps from "@/components/rider/RiderLiveGps";
import OrderStatusPill from "@/components/storefront/OrderStatusPill";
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
      const kind = s.kind === "hub" ? "hub" : "supplier";
      const itemsRaw = Array.isArray(s.items) ? s.items : [];
      out.push({
        kind,
        label: typeof s.label === "string" ? s.label : kind === "hub" ? "Zingo Central Hub" : "Supplier pickup",
        area: typeof s.area === "string" ? s.area : null,
        phone: typeof s.phone === "string" ? s.phone : null,
        lat: typeof s.lat === "number" && Number.isFinite(s.lat) ? s.lat : null,
        lng: typeof s.lng === "number" && Number.isFinite(s.lng) ? s.lng : null,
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
      .select("id, product_name_snapshot, quantity, unit_price")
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
          .select("name, hub_lat, hub_lng")
          .eq("id", order.zone_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase.rpc("get_rider_my_orders"),
  ]);

  const items = itemsResult.data ?? [];
  const cod = codResult.data;
  const zone = zoneResult.data;
  const pickupStops = myOrdersResult.data ? extractStops(myOrdersResult.data, order.id) : [];
  const total = Number(order.total_payable);
  const delivered = order.status === "delivered";
  const cancelled = order.status === "cancelled";
  const canPickup = order.status === "ready_for_pickup";
  const canDeliver = order.status === "out_for_delivery";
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
        rider_cost: Number(order.rider_cost),
        distance_km: Number(order.distance_km),
        delivery_address: order.delivery_address,
        delivery_note: order.delivery_note,
        customer_name: order.customer_name,
        customer_phone: order.customer_phone,
        delivery_lat: order.delivery_lat,
        delivery_lng: order.delivery_lng,
        zone_name: zone?.name ?? "Zone",
        hub_lat: zone?.hub_lat ?? null,
        hub_lng: zone?.hub_lng ?? null,
        pickup_stops: pickupStops,
        items: items.map((item) => ({
          name: item.product_name_snapshot,
          quantity: item.quantity,
        })),
      }
    : null;

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-6 pb-16">
      <Link
        href="/rider"
        className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-brand-700"
      >
        <ArrowLeft size={13} aria-hidden="true" />
        All deliveries
      </Link>

      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-black tracking-tight text-content">
              {order.order_number}
            </h1>
            <OrderStatusPill status={order.status} />
          </div>
          <p className="mt-1 text-xs text-muted">
            Assigned {formatDhakaDateTime(order.created_at)}
            {order.delivered_at && ` · Delivered ${formatDhakaDateTime(order.delivered_at)}`}
          </p>
        </div>

        <div className="shrink-0 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-right dark:border-emerald-900 dark:bg-emerald-950/40">
          <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">Cash to collect</p>
          <p className="text-xl font-black text-emerald-900">{formatBdt(total)}</p>
          <p className="mt-1 border-t border-emerald-200 pt-1 text-[11px] font-semibold text-emerald-800 dark:border-emerald-900">
            Your payout{" "}
            <span className="font-black">
              {formatBdt(Number(order.rider_cost))}
            </span>
          </p>
        </div>
      </div>

      {liveOrder && (
        <div className="mt-4">
          <RiderLiveGps orders={[liveOrder]} />
        </div>
      )}

      {pickupStops.length > 0 && !delivered && !cancelled && (
        <section className="mt-4 rounded-2xl border border-line bg-surface p-4 shadow-sm">
          <h2 className="text-sm font-bold uppercase tracking-wide text-muted">Pickup checklist</h2>
          <div className="mt-3 space-y-2">
            {pickupStops.map((stop, index) => {
              const hub = stop.kind === "hub";
              return (
                <div key={`${stop.label}-${index}`} className={`rounded-xl border px-3 py-2.5 ${hub ? "border-brand-200 bg-brand-50 dark:border-brand-900 dark:bg-brand-950/50" : "border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40"}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted">
                        {hub ? <Store size={13} className="text-brand-700" aria-hidden="true" /> : <Truck size={13} className="text-amber-700" aria-hidden="true" />}
                        {hub ? "Zingo Central Hub" : "Supplier pickup"}
                      </p>
                      <p className="mt-1 text-sm font-bold text-content">{stop.label}</p>
                      {stop.area && <p className="text-xs text-muted">{stop.area}</p>}
                    </div>
                    {!hub && stop.phone && (
                      <a href={`tel:${stop.phone}`} className="inline-flex items-center gap-1 rounded-lg bg-surface px-2.5 py-2 text-xs font-bold text-amber-800 ring-1 ring-inset ring-amber-300">
                        <Phone size={13} aria-hidden="true" />Call
                      </a>
                    )}
                  </div>
                  {stop.items.length > 0 && (
                    <ul className="mt-2 space-y-1">
                      {stop.items.map((item, itemIndex) => (
                        <li key={`${item.name}-${itemIndex}`} className="flex justify-between gap-2 text-xs text-muted">
                          <span className="truncate">{item.name}</span>
                          <span className="font-semibold">× {formatNumber(item.quantity)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {canPickup && (
        <section className="mt-4 rounded-2xl border border-brand-200 bg-brand-50 p-4 dark:border-brand-900 dark:bg-brand-950/50">
          <p className="text-sm font-bold text-brand-900">Collect the packed order from every pickup stop</p>
          <p className="mt-0.5 text-xs text-brand-800">Confirm pickup only after all items are with you. This moves the order to “out for delivery”.</p>
          <div className="mt-3"><PickupForm orderId={order.id} /></div>
        </section>
      )}

      {canDeliver && (
        <section className="mt-4 rounded-2xl border border-line bg-surface p-4 shadow-sm">
          <h2 className="text-sm font-bold uppercase tracking-wide text-muted">Complete delivery</h2>
          <div className="mt-3">
            <ProofUpload orderId={order.id} initialProofUrl={proofUrl} />
          </div>
          <div className="mt-3"><DeliveryForm orderId={order.id} total={total} /></div>
        </section>
      )}

      {(canPickup || canDeliver) && <IssueReportForm orderId={order.id} />}

      {delivered && (
        <section className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/40">
          <p className="flex items-center gap-1.5 text-sm font-bold text-emerald-900"><CheckCircle2 size={16} aria-hidden="true" />Delivered and cash logged</p>
          <p className="mt-0.5 text-xs text-emerald-800">
            {cod
              ? `${formatBdt(Number(cod.collected_amount))} collected. ${formatBdt(Math.max(0, Number(cod.collected_amount) - Number(cod.deposited_amount)))} still to deposit with the admin team.`
              : "Cash collection is recorded in your COD ledger."}
          </p>
          {proofUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={proofUrl}
              alt="Proof of delivery"
              className="mt-2 h-40 w-full rounded-xl object-cover"
            />
          )}
        </section>
      )}

      {cancelled && (
        <section className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-4 dark:border-red-900 dark:bg-red-950/40">
          <p className="flex items-center gap-1.5 text-sm font-bold text-red-900"><XCircle size={16} aria-hidden="true" />This delivery was cancelled</p>
          <p className="mt-0.5 text-xs text-red-800">Do not collect cash. Return any packed stock to the hub.</p>
        </section>
      )}

      <section className="mt-4 rounded-2xl border border-line bg-surface p-4 shadow-sm">
        <h2 className="text-sm font-bold uppercase tracking-wide text-muted">Drop-off</h2>
        <div className="mt-3 space-y-2 text-sm text-muted">
          <p className="flex items-start gap-2"><UserRound size={15} className="mt-0.5 shrink-0 text-brand-600" aria-hidden="true" /><span className="font-semibold text-content">{order.customer_name}</span></p>
          <p className="flex items-start gap-2"><Phone size={15} className="mt-0.5 shrink-0 text-brand-600" aria-hidden="true" /><a href={`tel:${order.customer_phone}`} className="font-semibold text-brand-700 hover:text-brand-800">{order.customer_phone}</a></p>
          <p className="flex items-start gap-2"><MapPin size={15} className="mt-0.5 shrink-0 text-brand-600" aria-hidden="true" /><span>{order.delivery_address}</span></p>
          {order.delivery_note && (
            <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs font-semibold text-amber-900 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-900">
              <Package size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>Note: {order.delivery_note}</span>
            </p>
          )}
          {zone && <p className="text-xs text-muted">{zone.name}</p>}
          {Number(order.distance_km) > 0 && <p className="text-xs text-muted">{formatNumber(Number(order.distance_km))} km from the zone hub ({order.distance_method})</p>}
        </div>
        <a href={mapsHref} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-brand-700">
          <Navigation size={13} aria-hidden="true" />Open in Google Maps
        </a>
      </section>

      <section className="mt-4 rounded-2xl border border-line bg-surface p-4 shadow-sm">
        <h2 className="flex items-center gap-1.5 text-sm font-bold uppercase tracking-wide text-muted"><Package size={14} aria-hidden="true" />Parcel contents</h2>
        <ul className="mt-3 divide-y divide-line">
          {items.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0 truncate text-content">{item.quantity} × {item.product_name_snapshot}</span>
              <span className="shrink-0 font-semibold text-content">{formatBdt(Number(item.unit_price) * Number(item.quantity))}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-2 space-y-1.5 border-t border-line pt-2 text-sm">
          <div className="flex items-center justify-between"><dt className="text-muted">Subtotal</dt><dd className="font-semibold text-content">{formatBdt(Number(order.subtotal))}</dd></div>
          <div className="flex items-center justify-between"><dt className="text-muted">Delivery fee</dt><dd className="font-semibold text-content">{formatBdt(Number(order.zone_base_fee) + Number(order.distance_surcharge))}</dd></div>
          <div className="flex items-center justify-between border-t border-line pt-2">
            <dt className="flex items-center gap-1 font-bold text-content"><Wallet size={14} aria-hidden="true" />Collect in cash</dt>
            <dd className="text-lg font-black text-content">{formatBdt(total)}</dd>
          </div>
        </dl>
      </section>
    </main>
  );
}

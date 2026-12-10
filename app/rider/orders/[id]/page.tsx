import {
  ArrowLeft,
  CheckCircle2,
  MapPin,
  Navigation,
  Package,
  Phone,
  UserRound,
  Wallet,
  XCircle,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import {
  DeliveryForm,
  PickupForm,
} from "@/components/rider/RiderOrderActions";
import OrderStatusPill from "@/components/storefront/OrderStatusPill";
import { requireRider } from "@/lib/auth/require-rider";
import { isUuid } from "@/lib/forms/parse";
import {
  formatBdt,
  formatDhakaDateTime,
  formatNumber,
} from "@/lib/utils/format";

export const metadata: Metadata = { title: "Delivery · Zingo Rider" };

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

  const [itemsResult, codResult, zoneResult] = await Promise.all([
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
          .select("name")
          .eq("id", order.zone_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  const items = itemsResult.data ?? [];
  const cod = codResult.data;
  const zone = zoneResult.data;
  const total = Number(order.total_payable);
  const delivered = order.status === "delivered";
  const cancelled = order.status === "cancelled";
  const canPickup = order.status === "ready_for_pickup";
  const canDeliver = order.status === "out_for_delivery";

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-6 pb-16">
      <Link
        href="/rider"
        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-brand-700"
      >
        <ArrowLeft size={13} aria-hidden="true" />
        All deliveries
      </Link>

      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-black tracking-tight text-slate-900">
              {order.order_number}
            </h1>
            <OrderStatusPill status={order.status} />
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Assigned {formatDhakaDateTime(order.created_at)}
            {order.delivered_at &&
              ` · Delivered ${formatDhakaDateTime(order.delivered_at)}`}
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-right">
          <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">
            Cash to collect
          </p>
          <p className="text-xl font-black text-emerald-900">
            {formatBdt(total)}
          </p>
        </div>
      </div>

      {canPickup && (
        <section className="mt-4 rounded-2xl border border-brand-200 bg-brand-50 p-4">
          <p className="text-sm font-bold text-brand-900">
            Collect the packed order from the hub
          </p>
          <p className="mt-0.5 text-xs text-brand-800">
            Confirm pickup only after the parcel is in your hands. This starts
            the delivery clock and moves the order to “out for delivery”.
          </p>
          <div className="mt-3">
            <PickupForm orderId={order.id} />
          </div>
        </section>
      )}

      {canDeliver && (
        <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
            Complete delivery
          </h2>
          <div className="mt-3">
            <DeliveryForm orderId={order.id} total={total} />
          </div>
        </section>
      )}

      {delivered && (
        <section className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="flex items-center gap-1.5 text-sm font-bold text-emerald-900">
            <CheckCircle2 size={16} aria-hidden="true" />
            Delivered and cash logged
          </p>
          <p className="mt-0.5 text-xs text-emerald-800">
            {cod
              ? `${formatBdt(Number(cod.collected_amount))} collected. ${formatBdt(
                  Math.max(
                    0,
                    Number(cod.collected_amount) -
                      Number(cod.deposited_amount),
                  ),
                )} still to deposit with the admin team.`
              : "Cash collection is recorded in your COD ledger."}
          </p>
        </section>
      )}

      {cancelled && (
        <section className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-4">
          <p className="flex items-center gap-1.5 text-sm font-bold text-red-900">
            <XCircle size={16} aria-hidden="true" />
            This delivery was cancelled
          </p>
          <p className="mt-0.5 text-xs text-red-800">
            Do not collect cash. Return any packed stock to the hub.
          </p>
        </section>
      )}

      <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
          Drop-off
        </h2>

        <div className="mt-3 space-y-2 text-sm text-slate-700">
          <p className="flex items-start gap-2">
            <UserRound
              size={15}
              className="mt-0.5 shrink-0 text-brand-600"
              aria-hidden="true"
            />
            <span className="font-semibold text-slate-900">
              {order.customer_name}
            </span>
          </p>
          <p className="flex items-start gap-2">
            <Phone
              size={15}
              className="mt-0.5 shrink-0 text-brand-600"
              aria-hidden="true"
            />
            <a
              href={`tel:${order.customer_phone}`}
              className="font-semibold text-brand-700 hover:text-brand-800"
            >
              {order.customer_phone}
            </a>
          </p>
          <p className="flex items-start gap-2">
            <MapPin
              size={15}
              className="mt-0.5 shrink-0 text-brand-600"
              aria-hidden="true"
            />
            <span>{order.delivery_address}</span>
          </p>
          {zone && (
            <p className="text-xs text-slate-500">{zone.name}</p>
          )}
          {Number(order.distance_km) > 0 && (
            <p className="text-xs text-slate-500">
              {formatNumber(Number(order.distance_km))} km from the zone hub (
              {order.distance_method})
            </p>
          )}
        </div>

        {order.delivery_lat !== null && order.delivery_lng !== null && (
          <a
            href={`https://www.openstreetmap.org/directions?to=${order.delivery_lat}%2C${order.delivery_lng}#map=16/${order.delivery_lat}/${order.delivery_lng}`}
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-brand-700"
          >
            <Navigation size={13} aria-hidden="true" />
            Open directions
          </a>
        )}
      </section>

      <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="flex items-center gap-1.5 text-sm font-bold uppercase tracking-wide text-slate-500">
          <Package size={14} aria-hidden="true" />
          Parcel contents
        </h2>
        <ul className="mt-3 divide-y divide-slate-100">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex items-center justify-between gap-3 py-2 text-sm"
            >
              <span className="min-w-0 truncate text-slate-800">
                {item.quantity} × {item.product_name_snapshot}
              </span>
              <span className="shrink-0 font-semibold text-slate-900">
                {formatBdt(Number(item.unit_price) * Number(item.quantity))}
              </span>
            </li>
          ))}
        </ul>

        <dl className="mt-2 space-y-1.5 border-t border-slate-100 pt-2 text-sm">
          <div className="flex items-center justify-between">
            <dt className="text-slate-600">Subtotal</dt>
            <dd className="font-semibold text-slate-900">
              {formatBdt(Number(order.subtotal))}
            </dd>
          </div>
          <div className="flex items-center justify-between">
            <dt className="text-slate-600">Delivery fee</dt>
            <dd className="font-semibold text-slate-900">
              {formatBdt(
                Number(order.zone_base_fee) +
                  Number(order.distance_surcharge),
              )}
            </dd>
          </div>
          <div className="flex items-center justify-between border-t border-slate-100 pt-2">
            <dt className="flex items-center gap-1 font-bold text-slate-900">
              <Wallet size={14} aria-hidden="true" />
              Collect in cash
            </dt>
            <dd className="text-lg font-black text-slate-900">
              {formatBdt(total)}
            </dd>
          </div>
        </dl>
      </section>
    </main>
  );
}

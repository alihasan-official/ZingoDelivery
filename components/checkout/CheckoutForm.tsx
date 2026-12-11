"use client";

import {
  ArrowLeft,
  Info,
  MapPin,
  ShieldCheck,
  ShoppingBag,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useActionState, useMemo, useState } from "react";

import { placeOrder } from "@/app/checkout/actions";
import type { MapPoint } from "@/components/map/mapConfig";
import DeliveryMap from "@/components/maps/DeliveryMap";
import SubmitButton from "@/components/admin/SubmitButton";
import { useCart } from "@/context/CartContext";
import { haversineKm } from "@/lib/delivery/geo";
import { emptyFormState } from "@/lib/forms/types";
import { formatBdt, formatNumber } from "@/lib/utils/format";
import type { ZoneRow } from "@/types/database";

type CheckoutDefaults = {
  name: string;
  phone: string;
  address: string;
  zoneId: string;
};

export default function CheckoutForm({
  zones,
  defaults,
}: {
  zones: ZoneRow[];
  defaults: CheckoutDefaults;
}) {
  const { items, subtotal, itemCount, isReady } = useCart();
  const [state, formAction] = useActionState(placeOrder, emptyFormState);

  const initialZone =
    zones.find((zone) => zone.id === defaults.zoneId) ?? zones[0] ?? null;

  const [zoneId, setZoneId] = useState(initialZone?.id ?? "");
  const [point, setPoint] = useState<MapPoint | null>(null);
  const [address, setAddress] = useState(defaults.address);
  const [locating, setLocating] = useState(false);

  const zone = zones.find((entry) => entry.id === zoneId) ?? null;

  const hub = useMemo<MapPoint>(
    () => ({
      lat: zone ? Number(zone.hub_lat) : 22.3569,
      lng: zone ? Number(zone.hub_lng) : 91.7832,
    }),
    [zone],
  );

  const straightKm =
    zone && point
      ? haversineKm(hub.lat, hub.lng, point.lat, point.lng)
      : null;

  const freeDelivery =
    zone !== null &&
    zone.free_delivery_min !== null &&
    subtotal >= Number(zone.free_delivery_min);

  const deliveryFrom =
    zone === null
      ? null
      : freeDelivery
        ? 0
        : Number(zone.base_fee) +
          (straightKm ?? 0) * Number(zone.per_km_rate);

  const totalFrom = deliveryFrom === null ? null : subtotal + deliveryFrom;
  const belowMinimum =
    zone !== null && subtotal < Number(zone.min_order_amount);
  const shortfall = belowMinimum
    ? Number(zone.min_order_amount) - subtotal
    : 0;

  const payload = JSON.stringify(
    items.map((item) => ({ product_id: item.id, quantity: item.quantity })),
  );

  if (!isReady) {
    return (
      <div className="container-page max-w-6xl py-8">
        <div className="skeleton h-8 w-44" />
        <div className="mt-4 grid gap-5 lg:grid-cols-[1fr_350px]">
          <div className="skeleton h-[26rem] rounded-3xl" />
          <div className="skeleton h-72 rounded-3xl" />
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="container-page flex min-h-[calc(100dvh-4rem)] max-w-md flex-col items-center justify-center py-16 text-center">
        <span className="icon-tile h-16 w-16 rounded-3xl">
          <ShoppingBag size={28} aria-hidden="true" />
        </span>
        <h1 className="title-1 mt-5 text-content">Nothing to check out</h1>
        <p className="mt-1.5 text-sm text-muted">
          Add products to your cart first, then come back to place the COD
          order.
        </p>
        <Link href="/" className="btn btn-md btn-primary mt-6">
          Browse products
        </Link>
      </div>
    );
  }

  if (zones.length === 0) {
    return (
      <div className="container-page flex min-h-[calc(100dvh-4rem)] max-w-md flex-col items-center justify-center py-16 text-center">
        <span className="inline-flex h-16 w-16 items-center justify-center rounded-3xl bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
          <MapPin size={28} aria-hidden="true" />
        </span>
        <h1 className="title-1 mt-5 text-content">Delivery is paused</h1>
        <p className="mt-1.5 text-sm text-muted">
          No delivery zones are open right now. Please check back shortly.
        </p>
        <Link href="/" className="btn btn-md btn-primary mt-6">
          Back to shop
        </Link>
      </div>
    );
  }

  return (
    <form
      action={formAction}
      className="container-page max-w-6xl py-6 sm:py-8"
    >
      <div className="mb-6">
        <Link
          href="/cart"
          className="inline-flex items-center gap-1 text-xs font-bold text-muted transition hover:text-brand-700 dark:hover:text-brand-300"
        >
          <ArrowLeft size={13} aria-hidden="true" />
          Back to cart
        </Link>
        <p className="eyebrow mt-3">Almost there</p>
        <h1 className="title-1 mt-1.5 text-content">Checkout</h1>
        <p className="mt-1 text-sm text-muted">
          Cash on delivery · {itemCount} item{itemCount === 1 ? "" : "s"}
        </p>
      </div>

      <input type="hidden" name="items" value={payload} />
      <input
        type="hidden"
        name="delivery_lat"
        value={point ? point.lat.toFixed(6) : ""}
      />
      <input
        type="hidden"
        name="delivery_lng"
        value={point ? point.lng.toFixed(6) : ""}
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_350px]">
        <div className="space-y-4">
          <section className="card p-4 sm:p-6">
            <h2 className="eyebrow">Recipient</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="checkout-name" className="label">
                  Full name
                </label>
                <input
                  id="checkout-name"
                  name="customer_name"
                  required
                  minLength={2}
                  maxLength={120}
                  defaultValue={defaults.name}
                  autoComplete="name"
                  className="field"
                />
              </div>

              <div>
                <label htmlFor="checkout-phone" className="label">
                  Mobile number
                </label>
                <input
                  id="checkout-phone"
                  name="customer_phone"
                  type="tel"
                  required
                  maxLength={20}
                  defaultValue={defaults.phone}
                  autoComplete="tel"
                  placeholder="01712345678"
                  className="field"
                />
              </div>
            </div>
          </section>

          <section className="card p-4 sm:p-6">
            <h2 className="eyebrow">Delivery</h2>

            <div className="mt-4">
              <label htmlFor="checkout-zone" className="label">
                Zone
              </label>
              <select
                id="checkout-zone"
                name="zone_id"
                required
                value={zoneId}
                onChange={(event) => setZoneId(event.target.value)}
                className="field"
              >
                {zones.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name}
                  </option>
                ))}
              </select>
            </div>

            {zone && (
              <div className="mt-3 rounded-2xl border border-line bg-surface-2 px-3.5 py-3 text-xs text-muted">
                <p>{zone.areas_description ?? "Coverage as configured."}</p>
                <p className="mt-1">
                  Base {formatBdt(Number(zone.base_fee))} +{" "}
                  {formatBdt(Number(zone.per_km_rate))}/km · Min order{" "}
                  {formatBdt(Number(zone.min_order_amount))}
                  {zone.free_delivery_min !== null &&
                    ` · Free over ${formatBdt(Number(zone.free_delivery_min))}`}
                </p>
              </div>
            )}

            <div className="mt-4">
              <label htmlFor="checkout-address" className="label">
                Address
              </label>
              <textarea
                id="checkout-address"
                name="delivery_address"
                required
                rows={3}
                minLength={5}
                maxLength={500}
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                autoComplete="street-address"
                placeholder="House, road, landmark, area…"
                className="field"
              />
            </div>

            <div className="mt-5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted">
                  Pin location{" "}
                  <span className="font-medium normal-case tracking-normal text-subtle">
                    (optional, improves distance)
                  </span>
                </p>
                {point && straightKm !== null && (
                  <p className="rounded-full bg-brand-50 px-2.5 py-1 text-[11px] font-bold text-brand-700 dark:bg-brand-950/50 dark:text-brand-300">
                    ~{formatNumber(straightKm)} km straight-line
                  </p>
                )}
              </div>

              <DeliveryMap
                hub={hub}
                value={point}
                onChange={setPoint}
                onAddressSelect={(label) => setAddress(label)}
                onLocatingChange={setLocating}
              />
            </div>
          </section>

          <section className="card p-4 sm:p-6">
            <h2 className="eyebrow">Payment</h2>
            <div className="alert alert-info mt-4">
              <Wallet size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-bold">Cash on delivery</p>
                <p className="mt-0.5 text-xs leading-relaxed">
                  Pay the rider the total shown here in BDT when your order
                  arrives. No card or online payment is needed.
                </p>
              </div>
            </div>
          </section>
        </div>

        <aside className="h-fit space-y-3 lg:sticky lg:top-24">
          <div className="card p-4 sm:p-5">
            <h2 className="eyebrow">Order summary</h2>

            <ul className="mt-4 max-h-56 space-y-2 overflow-auto pr-1">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <span className="min-w-0 truncate text-muted">
                    {item.quantity} × {item.name}
                  </span>
                  <span className="shrink-0 font-bold text-content">
                    {formatBdt(item.price * item.quantity)}
                  </span>
                </li>
              ))}
            </ul>

            <dl className="mt-4 space-y-2 border-t border-line pt-4 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-muted">Subtotal</dt>
                <dd className="font-bold text-content">{formatBdt(subtotal)}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-muted">Delivery</dt>
                <dd className="font-bold text-content">
                  {freeDelivery
                    ? "Free"
                    : deliveryFrom !== null
                      ? `${formatBdt(deliveryFrom)}+`
                      : "—"}
                </dd>
              </div>
              <div className="flex items-center justify-between border-t border-line pt-3">
                <dt className="font-bold text-content">Pay on delivery</dt>
                <dd className="text-xl font-black tracking-tight text-content">
                  {totalFrom !== null ? `${formatBdt(totalFrom)}+` : "—"}
                </dd>
              </div>
            </dl>

            <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-subtle">
              <Info size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
              Delivery uses driving distance. Pin your location for the
              closest estimate; the final fee is confirmed before the order is
              accepted.
            </p>

            {belowMinimum && (
              <p className="alert alert-warning mt-3 text-xs font-semibold">
                Add {formatBdt(shortfall)} more to meet this zone&apos;s{" "}
                {formatBdt(Number(zone.min_order_amount))} minimum.{" "}
                <Link href="/cart" className="underline">
                  Edit cart
                </Link>
              </p>
            )}

            {state.error && (
              <p role="alert" className="alert alert-error mt-3 text-xs">
                {state.error}
              </p>
            )}

            <div className="mt-4">
              <SubmitButton
                pendingLabel="Placing order…"
                disabled={belowMinimum || locating}
                className="min-h-[52px] w-full !rounded-2xl text-base font-black"
              >
                <ShieldCheck size={17} aria-hidden="true" />
                Place COD Order
                {totalFrom !== null ? ` — ${formatBdt(totalFrom)}` : ""}
              </SubmitButton>
            </div>

            <p className="mt-2.5 text-center text-[11px] text-subtle">
              You can cancel while the order is still pending.
            </p>
          </div>
        </aside>
      </div>
    </form>
  );
}

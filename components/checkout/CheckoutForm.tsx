"use client";

import {
  ArrowLeft,
  Info,
  Loader2,
  LocateFixed,
  MapPin,
  ShieldCheck,
  ShoppingBag,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useActionState, useMemo, useState } from "react";

import { placeOrder } from "@/app/checkout/actions";
import DeliveryMap from "@/components/maps/DeliveryMap";
import type { MapPoint } from "@/components/maps/LeafletPicker";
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
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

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

  function useCurrentLocation() {
    setGeoError(null);

    if (!navigator.geolocation) {
      setGeoError("This browser cannot read your location. Pin it on the map.");
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setPoint({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
        setLocating(false);
      },
      () => {
        setGeoError(
          "Location permission was denied. Pin your address on the map instead.",
        );
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }

  if (!isReady) {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 py-8">
        <div className="h-7 w-40 animate-pulse rounded-lg bg-slate-200" />
        <div className="mt-4 grid gap-5 lg:grid-cols-[1fr_340px]">
          <div className="h-96 animate-pulse rounded-2xl bg-slate-200" />
          <div className="h-64 animate-pulse rounded-2xl bg-slate-200" />
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto flex min-h-[calc(100vh-3.5rem)] w-full max-w-md flex-col items-center justify-center px-4 py-16 text-center">
        <span className="inline-flex h-16 w-16 items-center justify-center rounded-3xl bg-brand-50 text-brand-600">
          <ShoppingBag size={28} aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-2xl font-black tracking-tight text-slate-900">
          Nothing to check out
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Add products to your cart first, then come back to place the COD
          order.
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-700"
        >
          Browse products
        </Link>
      </div>
    );
  }

  if (zones.length === 0) {
    return (
      <div className="mx-auto flex min-h-[calc(100vh-3.5rem)] w-full max-w-md flex-col items-center justify-center px-4 py-16 text-center">
        <span className="inline-flex h-16 w-16 items-center justify-center rounded-3xl bg-amber-50 text-amber-600">
          <MapPin size={28} aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-2xl font-black tracking-tight text-slate-900">
          Delivery is paused
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          No delivery zones are open right now. Please check back shortly.
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-700"
        >
          Back to shop
        </Link>
      </div>
    );
  }

  return (
    <form action={formAction} className="mx-auto w-full max-w-6xl px-4 py-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link
            href="/cart"
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-brand-700"
          >
            <ArrowLeft size={13} aria-hidden="true" />
            Back to cart
          </Link>
          <h1 className="mt-1 text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
            Checkout
          </h1>
          <p className="text-sm text-slate-500">
            Cash on delivery · {itemCount} item{itemCount === 1 ? "" : "s"}
          </p>
        </div>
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

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
              Recipient
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="checkout-name"
                  className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500"
                >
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
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-200"
                />
              </div>

              <div>
                <label
                  htmlFor="checkout-phone"
                  className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500"
                >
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
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-200"
                />
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
              Delivery
            </h2>

            <div className="mt-3">
              <label
                htmlFor="checkout-zone"
                className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500"
              >
                Zone
              </label>
              <select
                id="checkout-zone"
                name="zone_id"
                required
                value={zoneId}
                onChange={(event) => setZoneId(event.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-200"
              >
                {zones.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name}
                  </option>
                ))}
              </select>
            </div>

            {zone && (
              <div className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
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

            <div className="mt-3">
              <label
                htmlFor="checkout-address"
                className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500"
              >
                Address
              </label>
              <textarea
                id="checkout-address"
                name="delivery_address"
                required
                rows={3}
                minLength={5}
                maxLength={500}
                defaultValue={defaults.address}
                autoComplete="street-address"
                placeholder="House, road, landmark, area…"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-200"
              />
            </div>

            <div className="mt-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Pin location{" "}
                  <span className="font-medium normal-case text-slate-400">
                    (optional, improves distance)
                  </span>
                </p>
                <div className="flex items-center gap-2">
                  {point && (
                    <button
                      type="button"
                      onClick={() => {
                        setPoint(null);
                        setGeoError(null);
                      }}
                      className="text-xs font-semibold text-slate-500 hover:text-red-600"
                    >
                      Clear pin
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={useCurrentLocation}
                    disabled={locating}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-60"
                  >
                    {locating ? (
                      <Loader2
                        size={13}
                        className="animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <LocateFixed size={13} aria-hidden="true" />
                    )}
                    Use my location
                  </button>
                </div>
              </div>

              <DeliveryMap hub={hub} value={point} onChange={setPoint} />

              {point && (
                <p className="mt-1 text-[11px] text-slate-500">
                  Pinned at {point.lat.toFixed(5)}, {point.lng.toFixed(5)}
                  {straightKm !== null &&
                    ` · ~${formatNumber(straightKm)} km straight-line`}
                </p>
              )}

              {geoError && (
                <p className="mt-1 text-xs font-medium text-amber-700">
                  {geoError}
                </p>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
              Payment
            </h2>
            <div className="mt-3 flex items-start gap-2 rounded-xl bg-brand-50 px-3 py-3 text-sm text-brand-800">
              <Wallet size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">Cash on delivery</p>
                <p className="text-xs text-brand-700">
                  Pay the rider the total shown below in BDT when your order
                  arrives. No card or online payment is needed.
                </p>
              </div>
            </div>
          </section>
        </div>

        <aside className="h-fit space-y-3 lg:sticky lg:top-20">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
              Order summary
            </h2>

            <ul className="mt-3 max-h-56 space-y-2 overflow-auto pr-1">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <span className="min-w-0 truncate text-slate-600">
                    {item.quantity} × {item.name}
                  </span>
                  <span className="shrink-0 font-semibold text-slate-900">
                    {formatBdt(item.price * item.quantity)}
                  </span>
                </li>
              ))}
            </ul>

            <dl className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-slate-600">Subtotal</dt>
                <dd className="font-semibold text-slate-900">
                  {formatBdt(subtotal)}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-600">Delivery</dt>
                <dd className="font-semibold text-slate-900">
                  {freeDelivery
                    ? "Free"
                    : deliveryFrom !== null
                      ? `${formatBdt(deliveryFrom)}+`
                      : "—"}
                </dd>
              </div>
              <div className="flex items-center justify-between border-t border-slate-100 pt-2">
                <dt className="font-bold text-slate-900">Pay on delivery</dt>
                <dd className="text-lg font-black text-slate-900">
                  {totalFrom !== null ? `${formatBdt(totalFrom)}+` : "—"}
                </dd>
              </div>
            </dl>

            <p className="mt-1 flex items-start gap-1 text-[11px] text-slate-500">
              <Info size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
              Delivery uses driving distance. Pin your location for the
              closest estimate; the final fee is confirmed before the order is
              accepted.
            </p>

            {belowMinimum && (
              <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                Add {formatBdt(shortfall)} more to meet this zone&apos;s{" "}
                {formatBdt(Number(zone.min_order_amount))} minimum.{" "}
                <Link href="/cart" className="font-bold underline">
                  Edit cart
                </Link>
              </p>
            )}

            {state.error && (
              <p
                role="alert"
                className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
              >
                {state.error}
              </p>
            )}

            <div className="mt-4">
              <SubmitButton
                pendingLabel="Placing order…"
                disabled={belowMinimum || locating}
                className="w-full"
              >
                <ShieldCheck size={16} aria-hidden="true" />
                Place COD order
              </SubmitButton>
            </div>

            <p className="mt-2 text-center text-[11px] text-slate-500">
              You can cancel while the order is still pending.
            </p>
          </div>
        </aside>
      </div>
    </form>
  );
}

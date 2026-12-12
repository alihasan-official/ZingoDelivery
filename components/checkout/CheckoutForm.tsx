"use client";

import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Info,
  MapPin,
  Package,
  Search,
  ShieldCheck,
  ShoppingBag,
  Star,
  UserRound,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useMemo, useRef, useState } from "react";

import { placeOrder } from "@/app/checkout/actions";
import type { MapPoint } from "@/components/map/mapConfig";
import DeliveryMap from "@/components/maps/DeliveryMap";
import SubmitButton from "@/components/admin/SubmitButton";
import { useCart } from "@/context/CartContext";
import { haversineKm } from "@/lib/delivery/geo";
import { emptyFormState } from "@/lib/forms/types";
import { formatBdt, formatNumber } from "@/lib/utils/format";
import type { UserAddressRow, ZoneRow } from "@/types/database";

type CheckoutDefaults = {
  name: string;
  phone: string;
  address: string;
  zoneId: string;
  point: MapPoint | null;
};

function StepHeader({
  step,
  title,
  icon: Icon,
}: {
  step: number;
  title: string;
  icon: typeof UserRound;
}) {
  return (
    <div className="flex items-center gap-2.5 border-b border-line px-3.5 py-2.5 sm:px-5">
      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300">
        <Icon size={14} aria-hidden="true" />
      </span>
      <h2 className="text-sm font-black text-content">{title}</h2>
      <span className="badge ml-auto hidden border border-line bg-surface text-muted min-[400px]:inline-flex">
        Step {step} of 3
      </span>
    </div>
  );
}

export default function CheckoutForm({
  zones,
  defaults,
  savedAddresses = [],
}: {
  zones: ZoneRow[];
  defaults: CheckoutDefaults;
  savedAddresses?: UserAddressRow[];
}) {
  const { items, subtotal, itemCount, isReady } = useCart();
  const [state, formAction] = useActionState(placeOrder, emptyFormState);
  const errorRef = useRef<HTMLParagraphElement>(null);

  const initialZone =
    zones.find((zone) => zone.id === defaults.zoneId) ?? zones[0] ?? null;

  const [zoneId, setZoneId] = useState(initialZone?.id ?? "");
  const [point, setPoint] = useState<MapPoint | null>(defaults.point);
  const [name, setName] = useState(defaults.name);
  const [phone, setPhone] = useState(defaults.phone);
  const [selectedSavedId, setSelectedSavedId] = useState<string | null>(null);
  const [address, setAddress] = useState(defaults.address);
  const [deliveryNote, setDeliveryNote] = useState("");
  const [locating, setLocating] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [zoneSheetOpen, setZoneSheetOpen] = useState(false);
  const [zoneSearch, setZoneSearch] = useState("");
  const [mapOpen, setMapOpen] = useState(true);
  const zoneTriggerRef = useRef<HTMLButtonElement>(null);
  const mapPanelRef = useRef<HTMLDivElement>(null);

  const zone = zones.find((entry) => entry.id === zoneId) ?? null;

  const filteredZones = useMemo(() => {
    const query = zoneSearch.trim().toLowerCase();
    if (!query) {
      return zones;
    }
    return zones.filter(
      (entry) =>
        entry.name.toLowerCase().includes(query) ||
        (entry.areas_description ?? "").toLowerCase().includes(query),
    );
  }, [zones, zoneSearch]);

  const closeZoneSheet = () => {
    setZoneSheetOpen(false);
    setZoneSearch("");
    zoneTriggerRef.current?.focus();
  };

  const selectZone = (id: string) => {
    setZoneId(id);
    closeZoneSheet();
  };

  const toggleMap = () => {
    setMapOpen((open) => {
      if (open && locating) {
        // Unmounting the picker mid-fix would strand the submitting state.
        setLocating(false);
      }
      return !open;
    });
  };

  const revealMap = () => {
    setMapOpen(true);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        mapPanelRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
      });
    });
  };

  const applySavedAddress = (saved: UserAddressRow) => {
    setSelectedSavedId(saved.id);
    setName(saved.recipient_name);
    setPhone(saved.phone);
    setAddress(saved.address_text);
    setDeliveryNote(saved.delivery_note ?? "");

    if (saved.zone_id && zones.some((entry) => entry.id === saved.zone_id)) {
      setZoneId(saved.zone_id);
    }

    const savedPoint =
      saved.lat !== null && saved.lng !== null
        ? { lat: saved.lat, lng: saved.lng }
        : null;
    setPoint(savedPoint);

    if (savedPoint) {
      revealMap();
    }
  };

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

  const minOrderAmount = zone ? Number(zone.min_order_amount) : 0;
  const minOrderProgress = belowMinimum
    ? Math.min(
        100,
        Math.round((subtotal / Math.max(1, minOrderAmount)) * 100),
      )
    : 100;
  const freeDeliveryRemaining =
    zone && zone.free_delivery_min !== null && !freeDelivery
      ? Math.max(0, Number(zone.free_delivery_min) - subtotal)
      : 0;

  const payload = JSON.stringify(
    items.map((item) => ({ product_id: item.id, quantity: item.quantity })),
  );

  // Hide the fixed submit bar while the on-screen keyboard is open so it
  // never covers the field being edited.
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) {
      return;
    }

    const update = () => {
      const overlap =
        window.innerHeight - viewport.height - viewport.offsetTop;
      setKeyboardOpen(overlap > 120);
    };

    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);

    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, []);

  useEffect(() => {
    if (state.error) {
      errorRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }
  }, [state.error]);

  // Zone bottom sheet: Escape closes, page scroll locks behind the sheet.
  useEffect(() => {
    if (!zoneSheetOpen) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeZoneSheet();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
    // closeZoneSheet reads stable refs/setters only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoneSheetOpen]);

  if (!isReady) {
    return (
      <div className="container-page max-w-3xl py-4 lg:max-w-6xl">
        <div className="skeleton h-7 w-36" />
        <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_350px]">
          <div className="skeleton h-64 rounded-3xl" />
          <div className="skeleton h-52 rounded-3xl" />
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
      className="container-page max-w-3xl overflow-x-hidden max-w-full py-3 pb-28 sm:py-5 sm:pb-28 lg:max-w-6xl lg:pb-8"
    >
      <div className="mb-3">
        <div className="flex items-center gap-3">
          <Link
            href="/cart"
            className="inline-flex min-h-9 items-center gap-1 text-xs font-bold text-muted transition hover:text-brand-700 dark:hover:text-brand-300"
          >
            <ArrowLeft size={13} aria-hidden="true" />
            Back to cart
          </Link>
          <p className="eyebrow">Almost there</p>
        </div>
        <h1 className="title-1 mt-0.5 text-xl text-content sm:text-2xl">
          Checkout
        </h1>
        <p className="mt-0.5 text-xs text-muted sm:text-sm">
          Cash on delivery · {itemCount} item{itemCount === 1 ? "" : "s"} · pay
          when it arrives
        </p>
      </div>

      <input type="hidden" name="items" value={payload} />
      <input type="hidden" name="zone_id" value={zoneId} />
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

      <div className="grid gap-3 lg:grid-cols-[1fr_350px] lg:gap-5">
        <div className="space-y-3">
          {state.error && (
            <p
              ref={errorRef}
              role="alert"
              className="alert alert-error text-xs"
            >
              {state.error}
            </p>
          )}

          <details className="card group overflow-hidden dark:border-neutral-800 dark:bg-neutral-900 dark:text-gray-100 lg:hidden">
            <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden">
              <ShoppingBag
                size={15}
                className="shrink-0 text-brand-600 dark:text-brand-400"
                aria-hidden="true"
              />
              <span className="shrink-0 text-sm font-bold text-content">
                Review order
              </span>
              <span className="truncate text-xs font-medium text-subtle">
                {itemCount} item{itemCount === 1 ? "" : "s"}
              </span>
              <span className="ml-auto shrink-0 text-sm font-black text-content">
                {formatBdt(subtotal)}
              </span>
              <ChevronDown
                size={16}
                className="shrink-0 text-subtle transition group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <div className="border-t border-line px-4 py-3">
              <ul className="space-y-2">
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
              <dl className="mt-3 space-y-1.5 border-t border-line pt-3 text-xs">
                <div className="flex items-center justify-between">
                  <dt className="text-muted">Subtotal</dt>
                  <dd className="font-semibold text-content">
                    {formatBdt(subtotal)}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-muted">Delivery</dt>
                  <dd className="font-semibold text-content">
                    {freeDelivery
                      ? "Free"
                      : deliveryFrom !== null
                        ? `${formatBdt(deliveryFrom)}+`
                        : "—"}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="font-bold text-content">Pay on delivery</dt>
                  <dd className="font-black text-content">
                    {totalFrom !== null ? `${formatBdt(totalFrom)}+` : "—"}
                  </dd>
                </div>
              </dl>
              {belowMinimum && zone && (
                <p className="mt-2.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                  Add {formatBdt(shortfall)} more to meet this zone&apos;s{" "}
                  {formatBdt(Number(zone.min_order_amount))} minimum.{" "}
                  <Link href="/cart" className="underline">
                    Edit cart
                  </Link>
                </p>
              )}
              {freeDeliveryRemaining > 0 && (
                <p className="mt-1.5 text-[11px] text-muted">
                  Add {formatBdt(freeDeliveryRemaining)} more for free
                  delivery.
                </p>
              )}
            </div>
          </details>

          <section className="card overflow-hidden">
            <StepHeader step={1} title="Recipient" icon={UserRound} />
            <div className="p-3.5 sm:p-5">
              <div className="grid gap-3 sm:grid-cols-2">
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
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    autoComplete="name"
                    enterKeyHint="next"
                    className="field-compact"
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
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    autoComplete="tel"
                    inputMode="tel"
                    enterKeyHint="next"
                    placeholder="01712345678"
                    className="field-compact"
                    aria-describedby="checkout-phone-hint"
                  />
                  <p id="checkout-phone-hint" className="hint">
                    The rider calls this number on arrival.
                  </p>
                </div>
              </div>
            </div>
          </section>

          <section className="card overflow-hidden overflow-x-hidden max-w-full">
            <StepHeader step={2} title="Delivery" icon={MapPin} />
            <div className="p-3.5 sm:p-5">
              {savedAddresses.length > 0 && (
                <div className="mb-3.5">
                  <span className="label flex items-center justify-between gap-2">
                    <span>Saved addresses</span>
                    <Link
                      href="/profile/addresses"
                      className="text-[11px] font-bold normal-case tracking-normal text-brand-700 hover:text-brand-800 dark:text-brand-300"
                    >
                      Manage
                    </Link>
                  </span>
                  <div className="hide-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                    {savedAddresses.map((saved) => {
                      const selected = selectedSavedId === saved.id;

                      return (
                        <button
                          key={saved.id}
                          type="button"
                          onClick={() => applySavedAddress(saved)}
                          aria-pressed={selected}
                          className={`w-[172px] shrink-0 rounded-2xl border p-3 text-left transition ${
                            selected
                              ? "border-brand-600 bg-brand-50 ring-1 ring-brand-200 dark:bg-brand-950/40"
                              : "border-line bg-surface hover:border-brand-300"
                          }`}
                        >
                          <span className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide text-brand-700 dark:text-brand-300">
                            {saved.is_default && (
                              <Star size={11} aria-hidden="true" />
                            )}
                            {saved.label}
                          </span>
                          <span className="mt-1 block truncate text-xs font-bold text-content">
                            {saved.recipient_name}
                          </span>
                          <span className="mt-0.5 line-clamp-2 block text-[11px] leading-snug text-muted">
                            {saved.address_text}
                          </span>
                          <span className="mt-1 block text-[10px] font-semibold text-subtle">
                            {saved.lat !== null && saved.lng !== null
                              ? "Pin saved"
                              : "Pin on the map below"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-1 text-[11px] text-subtle">
                    Tapping an address fills the form. You can still move the
                    map pin.
                  </p>
                </div>
              )}

              <div>
                <span id="checkout-zone-label" className="label">
                  Zone
                </span>
                <button
                  ref={zoneTriggerRef}
                  id="checkout-zone"
                  type="button"
                  aria-labelledby="checkout-zone-label checkout-zone-value"
                  aria-haspopup="dialog"
                  aria-expanded={zoneSheetOpen}
                  aria-controls="zone-sheet"
                  onClick={() => {
                    setZoneSearch("");
                    setZoneSheetOpen(true);
                  }}
                  className="field-compact flex items-center gap-2 text-left"
                >
                  <span
                    id="checkout-zone-value"
                    className="min-w-0 flex-1 truncate font-semibold"
                  >
                    {zone ? zone.name : "Choose a zone"}
                  </span>
                  <ChevronDown
                    size={16}
                    className="shrink-0 text-subtle"
                    aria-hidden="true"
                  />
                </button>
              </div>

              {zone && (
                <div className="mt-2.5 rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-xs text-muted">
                  <p className="leading-relaxed">
                    {zone.areas_description ?? "Coverage as configured."}
                  </p>
                  <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
                    <div>
                      <dt className="text-[10px] font-bold uppercase tracking-wider text-subtle">
                        Base fee
                      </dt>
                      <dd className="font-semibold text-content">
                        {formatBdt(Number(zone.base_fee))}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-bold uppercase tracking-wider text-subtle">
                        Per km
                      </dt>
                      <dd className="font-semibold text-content">
                        {formatBdt(Number(zone.per_km_rate))}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-bold uppercase tracking-wider text-subtle">
                        Min order
                      </dt>
                      <dd className="font-semibold text-content">
                        {formatBdt(Number(zone.min_order_amount))}
                      </dd>
                    </div>
                    {zone.free_delivery_min !== null && (
                      <div>
                        <dt className="text-[10px] font-bold uppercase tracking-wider text-subtle">
                          Free delivery
                        </dt>
                        <dd className="font-semibold text-content">
                          Over {formatBdt(Number(zone.free_delivery_min))}
                        </dd>
                      </div>
                    )}
                  </dl>
                  {belowMinimum && (
                    <p className="mt-2 font-semibold text-amber-700 dark:text-amber-400 lg:hidden">
                      Add {formatBdt(shortfall)} more to meet the{" "}
                      {formatBdt(Number(zone.min_order_amount))} minimum.{" "}
                      <Link href="/cart" className="underline">
                        Edit cart
                      </Link>
                    </p>
                  )}
                </div>
              )}

              <div className="mt-3.5">
                <label htmlFor="checkout-address" className="label">
                  Address
                </label>
                <textarea
                  id="checkout-address"
                  name="delivery_address"
                  required
                  rows={2}
                  minLength={5}
                  maxLength={500}
                  value={address}
                  onChange={(event) => setAddress(event.target.value)}
                  autoComplete="street-address"
                  enterKeyHint="done"
                  placeholder="House, road, landmark, area…"
                  className="field-compact resize-y"
                />
              </div>

              <div className="mt-3.5">
                <label
                  htmlFor="checkout-note"
                  className="label flex items-center justify-between gap-2"
                >
                  <span>Delivery note</span>
                  <span className="text-[10px] font-medium normal-case tracking-normal text-subtle">
                    Optional
                  </span>
                </label>
                <textarea
                  id="checkout-note"
                  name="delivery_note"
                  rows={2}
                  maxLength={300}
                  value={deliveryNote}
                  onChange={(event) => setDeliveryNote(event.target.value)}
                  enterKeyHint="done"
                  placeholder="Gate colour, floor, nearby landmark…"
                  className="field-compact resize-y"
                />
                <p className="mt-1 text-[11px] leading-relaxed text-subtle">
                  Helps the rider find you faster. Never share card or password
                  details.
                </p>
              </div>

              <div className="mt-3.5">
                <button
                  type="button"
                  onClick={toggleMap}
                  aria-expanded={mapOpen}
                  aria-controls="checkout-map-panel"
                  className="flex min-h-11 w-full items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-left shadow-sm transition hover:border-brand-300 focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10"
                >
                  <MapPin
                    size={16}
                    className="shrink-0 text-brand-600 dark:text-brand-400"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-content">
                      {point ? "Location pinned" : "Pin delivery location"}
                      {!point && (
                        <span
                          className="ml-1 text-brand-600 dark:text-brand-400"
                          aria-hidden="true"
                        >
                          *
                        </span>
                      )}
                    </span>
                    <span className="block truncate text-[11px] text-subtle">
                      {locating
                        ? "Locating…"
                        : point && straightKm !== null
                          ? `~${formatNumber(straightKm)} km straight-line from hub`
                          : "Required so the rider can find your exact spot"}
                    </span>
                  </span>
                  <ChevronDown
                    size={16}
                    className={`shrink-0 text-subtle transition-transform ${mapOpen ? "rotate-180" : ""}`}
                    aria-hidden="true"
                  />
                </button>

                {mapOpen && (
                  <div
                    ref={mapPanelRef}
                    id="checkout-map-panel"
                    className="mt-2.5 max-w-full min-w-0 scroll-mt-24"
                  >
                    <DeliveryMap
                      hub={hub}
                      value={point}
                      onChange={setPoint}
                      onAddressSelect={(label) => setAddress(label)}
                      onLocatingChange={setLocating}
                      mapOpen={mapOpen}
                    />
                    <button
                      type="button"
                      onClick={toggleMap}
                      className="mt-2 inline-flex min-h-9 items-center gap-1 px-1 text-xs font-bold text-brand-700 dark:text-brand-300"
                    >
                      <ChevronDown
                        size={13}
                        className="rotate-180"
                        aria-hidden="true"
                      />
                      Hide map
                    </button>
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className="card overflow-hidden">
            <StepHeader step={3} title="Payment" icon={Wallet} />
            <div className="p-3.5 sm:p-5">
              <div
                className="flex items-center gap-3 rounded-xl border border-brand-200 bg-brand-50/70 px-3.5 py-2.5 dark:border-brand-900 dark:bg-brand-950/40"
                aria-label="Cash on delivery selected"
              >
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface text-brand-700 shadow-sm dark:text-brand-300">
                  <Wallet size={15} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 text-sm font-black text-content">
                    Cash on delivery
                    <CheckCircle2
                      size={14}
                      className="shrink-0 text-brand-600 dark:text-brand-400"
                      aria-hidden="true"
                    />
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted min-w-0 flex-1 break-words whitespace-normal">
                    Pay the rider in BDT when your order arrives. No card or
                    online payment is needed.
                  </p>
                </div>
              </div>

              <p className="mt-2.5 flex items-start gap-1.5 text-[11px] leading-relaxed text-subtle">
                <ShieldCheck
                  size={13}
                  className="mt-0.5 shrink-0 text-brand-600 dark:text-brand-400"
                  aria-hidden="true"
                />
                Prices are locked when you place the order. The final delivery
                fee is confirmed before it is accepted.
              </p>
            </div>
          </section>
        </div>

        <aside className="hidden h-fit space-y-3 lg:sticky lg:top-24 lg:block">
          <div className="card p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="eyebrow">Order summary</h2>
              <span className="badge bg-surface-2 text-muted">
                {itemCount} item{itemCount === 1 ? "" : "s"}
              </span>
            </div>

            <ul className="mt-4 max-h-56 space-y-2.5 overflow-auto pr-1">
              {items.map((item) => (
                <li key={item.id} className="flex items-center gap-2.5 text-xs">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-surface-2">
                    {item.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.imageUrl}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Package
                        size={14}
                        className="text-subtle"
                        aria-hidden="true"
                      />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-content">
                      {item.name}
                    </span>
                    <span className="text-subtle">
                      {item.quantity} × {formatBdt(item.price)}
                    </span>
                  </span>
                  <span className="shrink-0 font-bold text-content">
                    {formatBdt(item.price * item.quantity)}
                  </span>
                </li>
              ))}
            </ul>

            {zone && (
              <div className="mt-4 space-y-2 rounded-2xl border border-line bg-surface-2/60 px-3 py-2.5">
                {belowMinimum ? (
                  <>
                    <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                      <span className="text-amber-700 dark:text-amber-400">
                        Minimum order
                      </span>
                      <span className="text-muted">
                        {formatBdt(subtotal)} / {formatBdt(minOrderAmount)}
                      </span>
                    </div>
                    <div
                      className="h-1.5 overflow-hidden rounded-full bg-surface"
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={minOrderAmount}
                      aria-valuenow={Math.round(subtotal)}
                      aria-label="Progress toward minimum order"
                    >
                      <div
                        className="h-full rounded-full bg-amber-400 transition-all"
                        style={{ width: `${minOrderProgress}%` }}
                      />
                    </div>
                  </>
                ) : (
                  <p className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-700 dark:text-brand-300">
                    <CheckCircle2 size={12} aria-hidden="true" />
                    Minimum order met
                  </p>
                )}

                {zone.free_delivery_min !== null &&
                  (freeDelivery ? (
                    <p className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-700 dark:text-brand-300">
                      <CheckCircle2 size={12} aria-hidden="true" />
                      Free delivery unlocked
                    </p>
                  ) : (
                    <p className="text-[11px] text-muted">
                      Add {formatBdt(freeDeliveryRemaining)} more for free
                      delivery.
                    </p>
                  ))}
              </div>
            )}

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
              Delivery uses driving distance. Pin your location for the closest
              estimate; the final fee is confirmed before the order is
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

            {!point && (
              <button
                type="button"
                onClick={revealMap}
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 transition hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-950/60"
              >
                <MapPin size={14} aria-hidden="true" />
                Pin your delivery location to continue
              </button>
            )}

            <div className="mt-4">
              <SubmitButton
                pendingLabel="Placing order…"
                disabled={belowMinimum || locating || !point}
                className="min-h-12 w-full !rounded-2xl text-base font-black"
              >
                <ShieldCheck size={17} aria-hidden="true" />
                Place COD Order
                {totalFrom !== null ? ` — ${formatBdt(totalFrom)}` : ""}
              </SubmitButton>
            </div>

            <p className="mt-2.5 hidden text-center text-[11px] text-subtle lg:block">
              You can cancel while the order is still pending.
            </p>
          </div>
        </aside>
      </div>

      {zoneSheetOpen && (
        <div
          id="zone-sheet"
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
        >
          <button
            type="button"
            aria-label="Close zone selector"
            onClick={closeZoneSheet}
            className="absolute inset-0 cursor-default bg-black/50"
            tabIndex={-1}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="zone-sheet-title"
            className="animate-sheet-up relative flex max-h-[85dvh] w-full flex-col rounded-t-3xl border border-line bg-surface shadow-lift sm:max-w-md sm:rounded-3xl"
          >
            <div className="flex items-start gap-2 px-4 pb-2 pt-4">
              <div className="min-w-0 flex-1">
                <h2
                  id="zone-sheet-title"
                  className="text-base font-black text-content"
                >
                  Choose delivery zone
                </h2>
                <p className="mt-0.5 text-xs text-muted">
                  Search by zone or area — fees and minimums update instantly.
                </p>
              </div>
              <button
                type="button"
                onClick={closeZoneSheet}
                aria-label="Close zone selector"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-surface-2 hover:text-content"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="px-4 pb-2">
              <div className="relative">
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
                  aria-hidden="true"
                />
                <input
                  autoFocus
                  value={zoneSearch}
                  onChange={(event) => setZoneSearch(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                    }
                  }}
                  placeholder="Search zone or area…"
                  aria-label="Search zones and areas"
                  className="field-compact pl-9 pr-9"
                />
                {zoneSearch.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setZoneSearch("")}
                    aria-label="Clear zone search"
                    className="absolute right-1 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-subtle transition hover:bg-surface-2 hover:text-content"
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            <div
              role="radiogroup"
              aria-label="Delivery zones"
              className="min-h-0 flex-1 overflow-y-auto px-2 pb-3"
            >
              {filteredZones.length === 0 ? (
                <p className="px-3 py-6 text-center text-sm text-muted">
                  No zone matches “{zoneSearch}”. Try another area name.
                </p>
              ) : (
                <ul className="space-y-1">
                  {filteredZones.map((entry) => {
                    const selected = entry.id === zoneId;
                    return (
                      <li key={entry.id}>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => selectZone(entry.id)}
                          className={`flex min-h-11 w-full items-start gap-2.5 rounded-2xl border px-3.5 py-2.5 text-left transition ${
                            selected
                              ? "border-brand-600 bg-brand-50 dark:bg-brand-950/50"
                              : "border-transparent hover:bg-surface-2"
                          }`}
                        >
                          <span
                            className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                              selected
                                ? "border-brand-600 bg-brand-600 text-white"
                                : "border-line bg-surface text-transparent"
                            }`}
                            aria-hidden="true"
                          >
                            <Check size={12} strokeWidth={3} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2">
                              <span className="truncate text-sm font-bold text-content">
                                {entry.name}
                              </span>
                              {selected && (
                                <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-brand-700 dark:text-brand-300">
                                  Selected
                                </span>
                              )}
                            </span>
                            <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                              {entry.areas_description ??
                                "Coverage as configured."}
                            </span>
                            <span className="mt-0.5 block text-[11px] text-subtle">
                              Base {formatBdt(Number(entry.base_fee))} +{" "}
                              {formatBdt(Number(entry.per_km_rate))}/km · Min{" "}
                              {formatBdt(Number(entry.min_order_amount))}
                              {entry.free_delivery_min !== null &&
                                ` · Free over ${formatBdt(Number(entry.free_delivery_min))}`}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            <p className="safe-bottom px-4 pb-3 pt-1 text-center text-[11px] text-subtle">
              Fees use driving distance from the zone hub.
            </p>
          </div>
        </div>
      )}

      <div
        className={`safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 px-3 pt-2.5 backdrop-blur-xl dark:border-neutral-800 dark:bg-neutral-900 dark:text-gray-100 lg:hidden ${
          keyboardOpen ? "hidden" : ""
        }`}
      >
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-subtle">
              Pay on delivery
            </p>
            <p className="truncate text-lg font-black leading-tight text-content">
              {totalFrom !== null ? `${formatBdt(totalFrom)}+` : "Choose a zone"}
            </p>
            {!point ? (
              <button
                type="button"
                onClick={revealMap}
                className="flex max-w-full items-center gap-1 text-left text-[10px] font-semibold text-amber-700 underline decoration-amber-500/50 underline-offset-2 dark:text-amber-400"
              >
                <MapPin size={10} className="shrink-0" aria-hidden="true" />
                <span className="truncate">Pin your delivery location</span>
              </button>
            ) : belowMinimum ? (
              <p className="truncate text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                Add {formatBdt(shortfall)} to meet the minimum
              </p>
            ) : state.error ? (
              <p className="truncate text-[10px] font-semibold text-red-600 dark:text-red-400">
                {state.error}
              </p>
            ) : null}
          </div>
          <SubmitButton
            pendingLabel="Placing…"
            disabled={belowMinimum || locating || !point}
            className="min-h-11 shrink-0 !rounded-2xl px-5 text-sm font-black"
          >
            <ShieldCheck size={16} aria-hidden="true" />
            Place order
          </SubmitButton>
        </div>
      </div>
    </form>
  );
}

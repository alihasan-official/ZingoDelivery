"use client";

import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Loader2,
  MapPin,
  Package,
  Pencil,
  Search,
  ShieldCheck,
  ShoppingBag,
  Star,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { useFormStatus } from "react-dom";

import { placeOrder } from "@/app/checkout/actions";
import { quoteOrder } from "@/app/checkout/quote";
import type { MapPoint } from "@/components/map/mapConfig";
import DeliveryMap from "@/components/maps/DeliveryMap";
import { useCart } from "@/context/CartContext";
import type { QuoteOrderResult } from "@/lib/checkout/quote";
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

function CheckoutSubmitButton({
  disabled,
  describedBy,
  totalLabel,
}: {
  disabled: boolean;
  describedBy?: string;
  totalLabel?: string | null;
}) {
  const { pending } = useFormStatus();
  const busy = pending || disabled;

  return (
    <button
      type="submit"
      disabled={busy}
      aria-describedby={describedBy}
      className={`inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full px-6 text-base font-bold tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${
        busy
          ? "cursor-not-allowed bg-surface-2 text-subtle"
          : "bg-brand-700 text-white shadow-glow hover:bg-brand-800 active:scale-[0.99]"
      }`}
    >
      {pending && (
        <Loader2 size={18} className="animate-spin" aria-hidden="true" />
      )}
      {pending
        ? "Placing order…"
        : totalLabel
          ? `Place order · ${totalLabel}`
          : "Place order"}
    </button>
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
  const [promoDraft, setPromoDraft] = useState("");
  const [promoCode, setPromoCode] = useState("");
  const [locating, setLocating] = useState(false);
  const [zoneSheetOpen, setZoneSheetOpen] = useState(false);
  const [zoneSearch, setZoneSearch] = useState("");
  const [locationSheetOpen, setLocationSheetOpen] = useState(false);
  const [draftPoint, setDraftPoint] = useState<MapPoint | null>(defaults.point);
  const [draftAddress, setDraftAddress] = useState(defaults.address);
  const [searchFocusSignal, setSearchFocusSignal] = useState(0);
  const [quoteState, setQuoteState] = useState<{
    key: string;
    result: QuoteOrderResult;
  } | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteRetry, setQuoteRetry] = useState(0);
  const zoneTriggerRef = useRef<HTMLButtonElement>(null);
  const locationTriggerRef = useRef<HTMLButtonElement>(null);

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

  const openLocationSheet = () => {
    setDraftPoint(point);
    setDraftAddress(address);
    setSearchFocusSignal(0);
    setLocationSheetOpen(true);
  };

  const closeLocationSheet = () => {
    setLocationSheetOpen(false);
    setLocating(false);
    window.requestAnimationFrame(() => locationTriggerRef.current?.focus());
  };

  const confirmLocation = () => {
    if (!draftPoint) {
      return;
    }

    setPoint(draftPoint);
    const nextAddress = draftAddress.trim();
    if (nextAddress) {
      setAddress(nextAddress);
    }
    setLocationSheetOpen(false);
    setLocating(false);
    window.requestAnimationFrame(() => locationTriggerRef.current?.focus());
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

    setPoint(
      saved.lat !== null && saved.lng !== null
        ? { lat: saved.lat, lng: saved.lng }
        : null,
    );
  };

  const center = useMemo<MapPoint>(
    () => ({ lat: 22.3569, lng: 91.7832 }),
    [],
  );

  const straightKm = null;

  const payload = JSON.stringify(
    items.map((item) => ({ product_id: item.id, quantity: item.quantity })),
  );
  const quoteLat = point ? Number(point.lat.toFixed(6)) : null;
  const quoteLng = point ? Number(point.lng.toFixed(6)) : null;
  const quoteKey =
    zone && quoteLat !== null && quoteLng !== null
      ? `${zone.id}|${quoteLat.toFixed(6)}|${quoteLng.toFixed(6)}|${subtotal}|${promoCode}|${payload}`
      : null;

  // Ask the server for the exact fee (same OSRM + SQL formula as order
  // placement) whenever the zone, pin, cart or subtotal changes.
  useEffect(() => {
    if (
      !zone ||
      !quoteKey ||
      quoteLat === null ||
      quoteLng === null
    ) {
      setQuoteState(null);
      setQuoteLoading(false);
      return;
    }

    let cancelled = false;
    const key = quoteKey;
    setQuoteLoading(true);

    quoteOrder({
      zoneId: zone.id,
      lat: quoteLat,
      lng: quoteLng,
      items: payload,
      promoCode,
    })
      .then((result) => {
        if (!cancelled) {
          setQuoteState({ key, result });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setQuoteState({
            key,
            result: {
              ok: false,
              error:
                "Could not calculate the delivery fee. Check your connection and try again.",
            },
          });
        }
      })
      .finally(() => {
        if (!cancelled) {
          setQuoteLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [quoteKey, zone, quoteLat, quoteLng, payload, quoteRetry, promoCode]);

  const activeQuote =
    quoteKey && quoteState && quoteState.key === quoteKey
      ? quoteState.result
      : null;
  const quoteData = activeQuote && activeQuote.ok ? activeQuote.quote : null;
  const quoteError = activeQuote && !activeQuote.ok ? activeQuote.error : null;
  const displaySubtotal = quoteData?.subtotal ?? subtotal;
  const freeDelivery =
    zone !== null &&
    zone.free_delivery_min !== null &&
    displaySubtotal >= Number(zone.free_delivery_min);
  // No minimum order: any amount above ৳0 can be placed.
  const emptyOrder = subtotal <= 0;
  const freeDeliveryRemaining =
    zone && zone.free_delivery_min !== null && !freeDelivery
      ? Math.max(0, Number(zone.free_delivery_min) - displaySubtotal)
      : 0;
  const displayDistanceKm = quoteData?.distanceKm ?? straightKm;
  const submitDisabled =
    emptyOrder || locating || !point || quoteLoading || !quoteData;
  const submitDescribedBy = !point
    ? "checkout-pin-required"
    : quoteError
      ? "checkout-quote-error"
      : quoteLoading
        ? "checkout-quote-loading"
        : undefined;
  const submitTotalLabel = quoteData ? formatBdt(quoteData.total) : null;
  const appliedPromoCode = quoteData?.promoCode ?? null;
  const promoMessage = quoteData?.promoMessage ?? null;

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

  // Exact-location sheet: same scroll lock and Escape handling.
  useEffect(() => {
    if (!locationSheetOpen) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeLocationSheet();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
    // closeLocationSheet reads stable refs/setters only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locationSheetOpen]);

  if (!isReady) {
    return (
      <div className="container-page max-w-[980px] py-4 sm:py-8">
        <div className="skeleton h-9 w-44" />
        <div className="mt-4 rounded-[28px] border border-line bg-surface p-5 shadow-soft sm:p-8">
          <div className="skeleton h-5 w-32" />
          <div className="mt-8 space-y-6">
            <div className="skeleton h-14 w-full" />
            <div className="skeleton h-14 w-full" />
            <div className="skeleton h-14 w-full" />
            <div className="skeleton h-24 w-full rounded-2xl" />
          </div>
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
    <form action={formAction} className="pb-16">
      <div className="container-page max-w-[980px] py-4 sm:py-8">
        <div className="mb-3 flex items-center justify-between gap-3 px-1">
          <Link
            href="/cart"
            className="inline-flex min-h-11 items-center gap-1.5 text-xs font-bold text-muted transition hover:text-brand-700 dark:hover:text-brand-300"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            Back to cart
          </Link>
          <span className="hidden items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-brand-700 dark:text-brand-300 sm:inline-flex">
            <ShieldCheck size={14} aria-hidden="true" />
            Secure Checkout
          </span>
        </div>

        <div className="rounded-[28px] border border-line bg-surface p-5 shadow-soft sm:p-8 lg:p-10">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-[30px] font-black tracking-[-0.03em] text-content sm:text-[34px]">
                Checkout
              </h1>
              <p className="mt-2 text-[11px] font-bold uppercase tracking-[0.18em] text-muted">
                Complete your order
              </p>
            </div>
            <span className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-brand-100 bg-brand-50 px-3 py-1.5 text-[11px] font-bold text-brand-700 dark:border-brand-900 dark:bg-brand-950/40 dark:text-brand-300">
              <ShieldCheck size={13} aria-hidden="true" />
              Secure
            </span>
          </div>

          <input type="hidden" name="items" value={payload} />
          <input type="hidden" name="zone_id" value={zoneId} />
          <input type="hidden" name="promo_code" value={appliedPromoCode ?? ""} />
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

          {state.error && (
            <p
              ref={errorRef}
              role="alert"
              className="alert alert-error mt-5 text-xs"
            >
              {state.error}
            </p>
          )}

          <section className="mt-6 border-t border-line pt-6">
            <h2 className="text-[15px] font-black tracking-tight text-content sm:text-base">
              01 — Your details
            </h2>

            <div className="mt-6 space-y-6">
              <div>
                <label htmlFor="checkout-name" className="checkout-line-label">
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
                  placeholder="Your name"
                  className="checkout-line-input"
                />
              </div>

              <div>
                <label htmlFor="checkout-phone" className="checkout-line-label">
                  Phone number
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
                  placeholder="Your mobile number"
                  className="checkout-line-input"
                  aria-describedby="checkout-phone-hint"
                />
                <p id="checkout-phone-hint" className="sr-only">
                  The rider calls this number on arrival.
                </p>
              </div>
            </div>
          </section>

          <section className="mt-8 border-t border-line pt-6">
            <h2 className="text-[15px] font-black tracking-tight text-content sm:text-base">
              02 — Delivery
            </h2>

            {savedAddresses.length > 0 && (
              <details className="group mt-5 rounded-2xl border border-line bg-surface-2/50">
                <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 text-xs font-bold text-content [&::-webkit-details-marker]:hidden">
                  <Star
                    size={13}
                    className="shrink-0 text-brand-600 dark:text-brand-400"
                    aria-hidden="true"
                  />
                  Use a saved address
                  <span className="text-[11px] font-medium text-subtle">
                    ({savedAddresses.length})
                  </span>
                  <ChevronDown
                    size={15}
                    className="ml-auto shrink-0 text-subtle transition group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>

                <div className="hide-scrollbar flex gap-2 overflow-x-auto px-4 pb-4 pt-1">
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
                            : "Pin on the map"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </details>
            )}

            <div className="mt-6 space-y-6">
              <div>
                <span id="checkout-zone-label" className="checkout-line-label">
                  Delivery zone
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
                  className="checkout-line-trigger"
                >
                  <span
                    id="checkout-zone-value"
                    className={`min-w-0 flex-1 truncate ${
                      zone ? "" : "text-subtle"
                    }`}
                  >
                    {zone ? zone.name : "Select your delivery zone"}
                  </span>
                  <ChevronDown
                    size={17}
                    className="shrink-0 text-subtle"
                    aria-hidden="true"
                  />
                </button>
                {zone && (
                  <p className="mt-1.5 text-[11px] leading-relaxed text-subtle">
                    {zone.areas_description
                      ? `${zone.areas_description} · `
                      : ""}
                    Base {formatBdt(Number(zone.base_fee))} +{" "}
                    {formatBdt(Number(zone.per_km_rate))}/km
                    {zone.free_delivery_min !== null &&
                      ` · Free over ${formatBdt(Number(zone.free_delivery_min))}`}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="checkout-address"
                  className="checkout-line-label"
                >
                  Delivery address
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
                  placeholder="House, road, landmark and area"
                  className="checkout-line-input resize-none"
                />
              </div>

              <div>
                <p className="text-[15px] font-bold text-content">
                  Exact map location
                </p>
                <p className="mt-1 text-sm text-muted">
                  Pin your delivery point on the map.
                </p>
                <button
                  ref={locationTriggerRef}
                  type="button"
                  onClick={openLocationSheet}
                  aria-haspopup="dialog"
                  aria-expanded={locationSheetOpen}
                  className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-brand-700 transition hover:text-brand-800 dark:text-brand-300 dark:hover:text-brand-200"
                >
                  {point ? "Change location" : "Choose location"}
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
                {point ? (
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold text-brand-700 dark:text-brand-300">
                    <CheckCircle2 size={13} aria-hidden="true" />
                    Location pinned
                    {displayDistanceKm !== null
                      ? ` · ~${formatNumber(displayDistanceKm)} km`
                      : ""}
                  </p>
                ) : (
                  <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                    Required so the rider can find your exact spot
                  </p>
                )}
              </div>

              <details className="group">
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
                  <span className="text-sm font-bold text-content">
                    Add a delivery note
                  </span>
                  <span className="text-[11px] font-medium text-subtle">
                    Optional
                  </span>
                  <ChevronDown
                    size={15}
                    className="ml-auto shrink-0 text-subtle transition group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <textarea
                  id="checkout-note"
                  name="delivery_note"
                  rows={2}
                  maxLength={300}
                  value={deliveryNote}
                  onChange={(event) => setDeliveryNote(event.target.value)}
                  enterKeyHint="done"
                  placeholder="Gate colour, floor, nearby landmark…"
                  aria-label="Delivery note"
                  className="checkout-line-input mt-3 resize-none"
                />
                <p className="hint">
                  Helps the rider find you faster. Never share card or password
                  details.
                </p>
              </details>

              <div>
                <label htmlFor="checkout-promo" className="checkout-line-label">
                  Promo code
                </label>
                <div className="flex gap-2">
                  <input
                    id="checkout-promo"
                    type="text"
                    value={promoDraft}
                    onChange={(event) => setPromoDraft(event.target.value.toUpperCase())}
                    maxLength={32}
                    autoCapitalize="characters"
                    autoComplete="off"
                    placeholder="e.g. WELCOME50"
                    className="checkout-line-input min-w-0 flex-1"
                  />
                  {appliedPromoCode ? (
                    <button
                      type="button"
                      onClick={() => {
                        setPromoDraft("");
                        setPromoCode("");
                      }}
                      className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-line bg-surface px-3 text-xs font-bold text-muted transition hover:bg-surface-2"
                    >
                      Remove
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPromoCode(promoDraft.trim().toUpperCase())}
                      disabled={promoDraft.trim().length < 3 || quoteLoading}
                      className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-brand-300 bg-brand-50 px-3.5 text-xs font-bold text-brand-700 transition hover:bg-brand-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-brand-800 dark:bg-brand-950/40 dark:text-brand-300"
                    >
                      Apply
                    </button>
                  )}
                </div>
                {appliedPromoCode && (
                  <p className="mt-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                    {appliedPromoCode} applied — you save{" "}
                    {formatBdt(quoteData?.discount ?? 0)}.
                  </p>
                )}
                {promoMessage && (
                  <p role="alert" className="mt-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                    {promoMessage}
                  </p>
                )}
              </div>
            </div>
          </section>

          <section className="mt-8 border-t border-line pt-6">
            <h2 className="text-[15px] font-black tracking-tight text-content sm:text-base">
              03 — Payment
            </h2>

            <div
              className="mt-5 flex items-start gap-3 rounded-2xl border border-brand-600 bg-surface p-4"
              aria-label="Cash on Delivery selected"
            >
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300">
                <Wallet size={18} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-black text-content">
                  Cash on Delivery
                </p>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Pay when your order arrives.
                </p>
              </div>
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-700 text-white">
                <Check size={14} strokeWidth={3} aria-hidden="true" />
              </span>
            </div>

            <p className="mt-2.5 flex items-start gap-1.5 text-[11px] leading-relaxed text-subtle">
              <ShieldCheck
                size={13}
                className="mt-0.5 shrink-0 text-brand-600 dark:text-brand-400"
                aria-hidden="true"
              />
              The total shown above is calculated from your pinned location and
              current prices, then fixed when you place the order. The same
              exact total appears on your order page.
            </p>
          </section>

          <section className="mt-8 border-t border-line pt-5">
            <details className="group">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
                <ShoppingBag
                  size={15}
                  className="shrink-0 text-brand-700 dark:text-brand-300"
                  aria-hidden="true"
                />
                <span className="text-sm font-bold text-content">
                  Order summary
                </span>
                <span className="text-xs text-subtle">
                  {itemCount} item{itemCount === 1 ? "" : "s"}
                </span>
                <ChevronDown
                  size={15}
                  className="ml-auto shrink-0 text-subtle transition group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>

              <div className="mt-3">
                <ul className="space-y-2.5">
                  {items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center gap-2.5 text-xs"
                    >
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
                      <span className="shrink-0 font-bold tabular-nums text-content">
                        {formatBdt(item.price * item.quantity)}
                      </span>
                    </li>
                  ))}
                </ul>

                <dl className="mt-3 space-y-2 border-t border-line pt-3 text-xs">
                  <div className="flex items-center justify-between">
                    <dt className="text-muted">Subtotal</dt>
                    <dd className="font-bold tabular-nums text-content">
                      {formatBdt(displaySubtotal)}
                    </dd>
                  </div>
                  {quoteData && quoteData.discount > 0 && (
                    <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-300">
                      <dt>Promo {quoteData.promoCode}</dt>
                      <dd className="font-bold tabular-nums">
                        −{formatBdt(quoteData.discount)}
                      </dd>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <dt className="text-muted">Delivery</dt>
                    <dd className="font-bold tabular-nums text-content">
                      {quoteLoading
                        ? "Calculating…"
                        : quoteData
                          ? quoteData.freeDelivery
                            ? "Free"
                            : formatBdt(quoteData.deliveryFee)
                          : "—"}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-muted">Platform fee</dt>
                    <dd className="font-bold tabular-nums text-content">
                      {formatBdt(quoteData?.platformFee ?? 5)}
                    </dd>
                  </div>
                </dl>

                {freeDeliveryRemaining > 0 && (
                  <p className="mt-2 text-[11px] text-muted">
                    Add {formatBdt(freeDeliveryRemaining)} more for free
                    delivery.
                  </p>
                )}
              </div>
            </details>

            <div className="mt-5 flex items-center justify-between gap-3 border-t border-line pt-5">
              <p className="text-lg font-black tracking-tight text-content">
                Total payable
              </p>
              <p
                aria-live="polite"
                className="text-lg font-black tabular-nums tracking-tight text-brand-700 dark:text-brand-300"
              >
                {quoteLoading
                  ? "Calculating…"
                  : quoteData
                    ? formatBdt(quoteData.total)
                    : "—"}
              </p>
            </div>

            {point && quoteError && (
              <div
                id="checkout-quote-error"
                role="alert"
                className="mt-3 rounded-2xl border border-red-200 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle
                    size={15}
                    className="mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{quoteError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setQuoteRetry((value) => value + 1)}
                  className="mt-2 inline-flex min-h-11 items-center rounded-xl border border-current/30 px-3 text-xs font-bold"
                >
                  Try again
                </button>
              </div>
            )}

            {point && quoteLoading && (
              <p
                id="checkout-quote-loading"
                className="mt-2 flex items-center justify-end gap-1.5 text-[11px] font-semibold text-subtle"
              >
                <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                Calculating exact delivery fee…
              </p>
            )}

            {!point && (
              <div
                id="checkout-pin-required"
                className="mt-3 rounded-2xl border border-amber-300 bg-amber-50 p-1.5 dark:border-amber-900 dark:bg-amber-950/40"
              >
                <button
                  type="button"
                  onClick={openLocationSheet}
                  className="flex min-h-11 w-full items-center gap-2 rounded-xl px-2.5 text-left text-xs font-bold text-amber-900 dark:text-amber-200"
                >
                  <MapPin size={16} className="shrink-0" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    Pin your delivery location to place the order
                  </span>
                  <ArrowRight size={15} className="shrink-0" aria-hidden="true" />
                </button>
              </div>
            )}

            <div className="mt-4">
              <CheckoutSubmitButton
                disabled={submitDisabled}
                describedBy={submitDescribedBy}
                totalLabel={submitTotalLabel}
              />
            </div>

            <p className="mt-3 text-center text-[11px] text-subtle">
              You can cancel while the order is still pending. Once we start
              preparing it, message support from the order page to make changes.
            </p>
          </section>
        </div>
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
            className="animate-sheet-up relative flex max-h-[85dvh] w-full flex-col rounded-t-[28px] border border-line bg-surface shadow-lift sm:max-w-md sm:rounded-[28px]"
          >
            <div className="mx-auto mt-2.5 h-1.5 w-12 rounded-full bg-line sm:hidden" aria-hidden="true" />

            <div className="flex items-start gap-2 px-4 pb-2 pt-3 sm:px-5">
              <div className="min-w-0 flex-1">
                <h2
                  id="zone-sheet-title"
                  className="text-lg font-black tracking-tight text-content"
                >
                  Choose delivery zone
                </h2>
                <p className="mt-0.5 text-xs text-muted">
                  Search by zone or area — fees update instantly.
                </p>
              </div>
              <button
                type="button"
                onClick={closeZoneSheet}
                aria-label="Close zone selector"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted transition hover:text-content"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="px-4 pb-2 sm:px-5">
              <div className="relative">
                <Search
                  size={16}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-subtle"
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
                  className="min-h-12 w-full rounded-full border border-line bg-surface-2 pl-10 pr-10 text-base text-content outline-none transition placeholder:text-subtle focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10"
                />
                {zoneSearch.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setZoneSearch("")}
                    aria-label="Clear zone search"
                    className="absolute right-0.5 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-subtle transition hover:bg-surface hover:text-content"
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
                              {formatBdt(Number(entry.per_km_rate))}/km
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
              Fees use driving distance to the delivery pin.
            </p>
          </div>
        </div>
      )}

      {locationSheetOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
          <button
            type="button"
            aria-label="Close location picker"
            onClick={closeLocationSheet}
            className="absolute inset-0 cursor-default bg-black/50"
            tabIndex={-1}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="location-sheet-title"
            className="animate-sheet-up relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[28px] border border-line bg-surface shadow-lift sm:max-w-2xl sm:rounded-[28px]"
          >
            <div
              className="mx-auto mt-2.5 h-1.5 w-12 rounded-full bg-line sm:hidden"
              aria-hidden="true"
            />

            <div className="flex items-start gap-3 px-4 pb-3 pt-3 sm:px-6 sm:pt-5">
              <span className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300">
                <MapPin size={24} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1 pt-0.5">
                <h2
                  id="location-sheet-title"
                  className="text-lg font-black tracking-tight text-content sm:text-xl"
                >
                  Choose Exact Location
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-muted sm:text-sm">
                  Tap the map or search to set your delivery point
                </p>
              </div>
              <button
                type="button"
                onClick={closeLocationSheet}
                aria-label="Close location picker"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted transition hover:text-content"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 sm:px-6">
              <DeliveryMap
                origin={center}
                value={draftPoint}
                onChange={(next) => {
                  setDraftPoint(next);
                  if (!next) {
                    setDraftAddress("");
                  }
                }}
                onAddressSelect={(label) => setDraftAddress(label)}
                onLocatingChange={setLocating}
                large
                searchFocusSignal={searchFocusSignal}
              />

              <div className="mt-4 flex items-center gap-3 rounded-2xl bg-brand-50 px-3.5 py-3 dark:bg-brand-950/40">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-700 text-white">
                  <Check size={16} strokeWidth={3} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-black text-content">
                    Selected Location
                  </p>
                  <p className="truncate text-xs text-muted">
                    {draftPoint
                      ? draftAddress.trim() ||
                        `Pinned at ${draftPoint.lat.toFixed(4)}, ${draftPoint.lng.toFixed(4)}`
                      : "No location selected yet"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSearchFocusSignal((value) => value + 1)}
                  className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-brand-600 bg-surface px-4 text-xs font-bold text-brand-700 transition hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-950/60"
                >
                  <Pencil size={13} aria-hidden="true" />
                  Change
                </button>
              </div>
            </div>

            <div className="safe-bottom border-t border-line bg-surface px-4 pb-4 pt-3 sm:px-6">
              <button
                type="button"
                onClick={confirmLocation}
                disabled={!draftPoint || locating}
                className={`inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full px-6 text-base font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                  !draftPoint || locating
                    ? "cursor-not-allowed bg-surface-2 text-subtle"
                    : "bg-brand-700 text-white shadow-glow hover:bg-brand-800 active:scale-[0.99]"
                }`}
              >
                <ShieldCheck size={18} aria-hidden="true" />
                {locating ? "Locating…" : "Confirm Location"}
              </button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}

"use client";

import {
  Banknote,
  Bike,
  CheckCircle2,
  Clock3,
  MapPin,
  Navigation,
  Phone,
  RefreshCw,
  ShieldAlert,
  Store,
  Truck,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { claimOrder, loadRiderDispatch } from "@/app/rider/actions";
import RiderLiveGps from "@/components/rider/RiderLiveGps";
import { DeliveryForm, PickupForm } from "@/components/rider/RiderOrderActions";
import OrderStatusPill from "@/components/storefront/OrderStatusPill";
import { createClient } from "@/lib/supabase/client";
import { pushRiderLocation as pushRiderLocationRpc } from "@/lib/supabase/rider-location";
import { formatBdt, formatNumber } from "@/lib/utils/format";
import type {
  RiderActiveOrder,
  RiderMyOrdersPayload,
  RiderPoolOrder,
} from "@/types/database";

type Tab = "pool" | "active" | "cash";

type Toast = {
  tone: "error" | "success";
  message: string;
};

function minutesAgo(iso: string): number {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) {
    return 0;
  }

  return Math.floor(ms / 60000);
}

function ageLabel(iso: string): string {
  const mins = minutesAgo(iso);
  if (mins < 1) {
    return "just now";
  }
  if (mins < 60) {
    return `${mins}m ago`;
  }

  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hours}h ${rem}m ago` : `${hours}h ago`;
}

function mapHref(lat: number | null, lng: number | null, address: string): string {
  if (lat !== null && lng !== null) {
    return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  }

  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    address,
  )}`;
}

function PickupStops({
  stops,
}: {
  stops: RiderPoolOrder["pickup_stops"];
}) {
  if (stops.length === 0) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
        Pickup details are being prepared by admin. Check item list before
        leaving.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {stops.map((stop, index) => {
        const hub = stop.kind === "hub";

        return (
          <div
            key={`${stop.kind}-${stop.label}-${index}`}
            className={`rounded-xl border px-3 py-2.5 ${
              hub
                ? "border-brand-200 bg-brand-50"
                : "border-amber-200 bg-amber-50"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
                  {hub ? (
                    <Store size={13} className="text-brand-700" aria-hidden="true" />
                  ) : (
                    <Truck size={13} className="text-amber-700" aria-hidden="true" />
                  )}
                  {hub ? "Pickup stop · Zingo hub" : "Pickup stop · Supplier"}
                </p>
                <p className="mt-1 text-sm font-bold text-slate-900">
                  {stop.label}
                </p>
                {stop.area && (
                  <p className="mt-0.5 text-xs text-slate-600">{stop.area}</p>
                )}
              </div>

              {!hub && stop.phone && (
                <a
                  href={`tel:${stop.phone}`}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-2 text-xs font-bold text-amber-800 ring-1 ring-inset ring-amber-300 hover:bg-amber-100"
                >
                  <Phone size={13} aria-hidden="true" />
                  Call
                </a>
              )}
            </div>

            {stop.items.length > 0 && (
              <ul className="mt-2 space-y-1">
                {stop.items.map((item, itemIndex) => (
                  <li
                    key={`${item.name}-${itemIndex}`}
                    className="flex items-center justify-between gap-2 text-xs text-slate-700"
                  >
                    <span className="min-w-0 truncate">{item.name}</span>
                    <span className="shrink-0 font-semibold">
                      × {formatNumber(item.quantity)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}

function ClaimButton({
  claiming,
  onClaim,
}: {
  claiming: boolean;
  onClaim: () => void;
}) {
  return (
    <button
      type="button"
      disabled={claiming}
      onClick={onClaim}
      className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-brand-600 px-4 py-3 text-sm font-black text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
    >
      <Bike size={18} aria-hidden="true" />
      {claiming ? "Claiming…" : "Accept Order"}
    </button>
  );
}

function PoolCard({
  order,
  claiming,
  onClaim,
}: {
  order: RiderPoolOrder;
  claiming: boolean;
  onClaim: (orderId: string) => void;
}) {
  const age = ageLabel(order.created_at);
  const mins = minutesAgo(order.created_at);
  const urgent = mins >= 10;

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-black tracking-tight text-slate-900">
              {order.order_number}
            </span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-slate-700 ring-1 ring-inset ring-slate-200">
              {order.zone_name}
            </span>
            <OrderStatusPill status={order.status} />
            {urgent && (
              <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-red-700 ring-1 ring-inset ring-red-200">
                Waiting {age}
              </span>
            )}
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1">
              <Clock3 size={12} aria-hidden="true" />
              {age}
            </span>
            <span className="inline-flex items-center gap-1">
              <MapPin size={12} aria-hidden="true" />
              {formatNumber(order.distance_km)} km
            </span>
            <span>{formatNumber(order.item_count)} item(s)</span>
          </p>
        </div>

        <div className="rounded-xl bg-emerald-50 px-3 py-2 text-right ring-1 ring-inset ring-emerald-200">
          <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">
            Earn / Collect COD
          </p>
          <p className="text-lg font-black text-emerald-900">
            {formatBdt(order.total_payable)}
          </p>
        </div>
      </div>

      <div className="mt-3">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">
          Pickup checklist
        </p>
        <PickupStops stops={order.pickup_stops} />
      </div>

      <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2.5">
        <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
          Drop-off
        </p>
        <p className="mt-1 text-sm font-semibold text-slate-900">
          {order.customer_name}
        </p>
        <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">
          {order.delivery_address}
        </p>
      </div>

      <div className="mt-3">
        <ClaimButton claiming={claiming} onClaim={() => onClaim(order.id)} />
      </div>
    </article>
  );
}
function ActiveOrderCard({
  order,
  onChanged,
}: {
  order: RiderActiveOrder;
  onChanged: (message: string) => void;
}) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-black tracking-tight text-slate-900">
              {order.order_number}
            </span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-slate-700 ring-1 ring-inset ring-slate-200">
              {order.zone_name}
            </span>
            <OrderStatusPill status={order.status} />
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {formatNumber(order.distance_km)} km · {ageLabel(order.created_at)}
          </p>
        </div>
        <div className="text-right">
          <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">
            Collect COD
          </p>
          <p className="text-lg font-black text-slate-900">
            {formatBdt(order.total_payable)}
          </p>
        </div>
      </div>

      <div className="mt-3">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">
          Pickup checklist
        </p>
        <PickupStops stops={order.pickup_stops} />
      </div>

      <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2.5">
        <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
          Customer
        </p>
        <p className="mt-1 text-sm font-semibold text-slate-900">
          {order.customer_name}
        </p>
        <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">
          {order.delivery_address}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <a
            href={`tel:${order.customer_phone}`}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
          >
            <Phone size={14} aria-hidden="true" />
            Call customer
          </a>
          <a
            href={mapHref(order.delivery_lat, order.delivery_lng, order.delivery_address)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
          >
            <Navigation size={14} aria-hidden="true" />
            Open map
          </a>
        </div>
      </div>

      {order.status === "ready_for_pickup" && (
        <div className="mt-3 rounded-2xl border border-brand-200 bg-brand-50 p-3">
          <p className="mb-2 text-xs font-semibold text-brand-900">
            Picked up all items? Start the trip so the customer sees you are on
            the way.
          </p>
          <PickupForm orderId={order.id} onSuccess={() => onChanged("Pickup confirmed. Head to the customer.")} />
        </div>
      )}

      {order.status === "out_for_delivery" && (
        <div className="mt-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-3">
          <p className="mb-2 text-xs font-semibold text-emerald-900">
            Delivered? Confirm and collect the exact cash amount.
          </p>
          <DeliveryForm
            orderId={order.id}
            total={order.total_payable}
            onSuccess={() =>
              onChanged("Delivery completed. Cash added to your COD ledger.")
            }
          />
        </div>
      )}

      {(order.status === "confirmed" || order.status === "preparing") && (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
          <p className="flex items-center gap-1.5 font-semibold">
            <Clock3 size={13} aria-hidden="true" />
            Admin is still preparing this order.
          </p>
          <p className="mt-0.5">
            Review pickup stops now. The pickup button will appear when the
            order is marked ready.
          </p>
        </div>
      )}
    </article>
  );
}
export default function RiderDispatch({
  initialPool,
  initialMine,
  riderName,
  initialError,
}: {
  initialPool: RiderPoolOrder[];
  initialMine: RiderMyOrdersPayload;
  riderName: string | null;
  initialError: string | null;
}) {
  const router = useRouter();
  const activeSectionRef = useRef<HTMLElement | null>(null);
  const supabaseRef = useRef<ReturnType<typeof createClient> | null>(null);
  const [tab, setTab] = useState<Tab>("pool");
  const [pool, setPool] = useState(initialPool);
  const [mine, setMine] = useState(initialMine);
  const [toast, setToast] = useState<Toast | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claimingOrderId, setClaimingOrderId] = useState<string | null>(null);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const knownPoolIds = useRef<Set<string>>(new Set(initialPool.map((o) => o.id)));
  const initialized = useRef(false);
  const claimingRef = useRef<string | null>(null);
  const optimisticClaimsRef = useRef<Map<string, RiderActiveOrder>>(new Map());

  const refresh = useCallback(async (silent: boolean) => {
    if (!silent) {
      setRefreshing(true);
    }

    try {
      const result = await loadRiderDispatch();
      const nextIds = new Set(result.pool.map((order) => order.id));

      if (initialized.current) {
        const hasNew = result.pool.some((order) => !knownPoolIds.current.has(order.id));
        if (hasNew && typeof navigator !== "undefined" && "vibrate" in navigator) {
          navigator.vibrate([200, 100, 200]);
        }
      }

      knownPoolIds.current = nextIds;
      initialized.current = true;

      // A refresh can land while the claim RPC is still committing. Merge
      // optimistic claims and filter them from the pool so the card never
      // flickers back to "Accept Order" after a successful claim.
      const serverActiveIds = new Set(result.mine.active.map((order) => order.id));

      for (const id of [...optimisticClaimsRef.current.keys()]) {
        const onServer = serverActiveIds.has(id);
        const stillInPool = nextIds.has(id);
        if (onServer && !stillInPool) {
          optimisticClaimsRef.current.delete(id);
        }
      }

      const optimisticIds = new Set(optimisticClaimsRef.current.keys());
      const optimisticActive = [...optimisticClaimsRef.current.values()].filter(
        (order) => !serverActiveIds.has(order.id),
      );

      setPool(result.pool.filter((order) => !optimisticIds.has(order.id)));
      setMine({
        ...result.mine,
        active: [...optimisticActive, ...result.mine.active],
      });
      setLastUpdated(new Date());
      if (result.error) {
        setToast({ tone: "error", message: result.error });
      } else {
        setToast((current) =>
          current && current.tone === "error" ? null : current,
        );
      }
    } catch {
      setToast({
        tone: "error",
        message: "Could not refresh deliveries. Check your connection and retry.",
      });
    } finally {
      setRefreshing(false);
    }
  }, []);

  const seedRiderLocation = useCallback((orderId: string) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocationNotice(
        "This browser cannot share GPS. The customer map will show you at the Zingo hub until your device supports location.",
      );
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const supabase = supabaseRef.current ?? createClient();
        supabaseRef.current = supabase;

        void pushRiderLocationRpc(supabase, {
          orderId,
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          heading: position.coords.heading,
        }).then(({ error }) => {
          setLocationNotice(
            error
              ? `Order claimed, but the first GPS ping failed: ${error.message}`
              : null,
          );
        });
      },
      (error) => {
        setLocationNotice(
          error.code === error.PERMISSION_DENIED
            ? "Location permission is blocked. Allow it for this site so the customer can see you live on the map."
            : "Could not read your GPS fix. Move to an open area and keep location on.",
        );
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 3000 },
    );
  }, []);

  useEffect(() => {
    initialized.current = true;
    const id = window.setInterval(() => {
      if (claimingRef.current !== null) {
        return;
      }
      void refresh(true);
    }, 10000);

    return () => window.clearInterval(id);
  }, [refresh]);

  useEffect(() => {
    if (!toast) {
      return;
    }

    const id = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(id);
  }, [toast]);

  const activeCount = mine.active.length;
  const poolCount = pool.length;
  const deliveredTodayCount = mine.delivered_today.length;
  const pendingCash = mine.cash.pending_total;
  const cashLimit = mine.cash.limit || 5000;
  const cashRatio = Math.min(1, Math.max(0, pendingCash / cashLimit));

  const handleClaim = async (orderId: string) => {
    if (claimingOrderId !== null) {
      return;
    }

    setClaimingOrderId(orderId);
    claimingRef.current = orderId;
    setClaimError(null);

    const claimed = pool.find((order) => order.id === orderId) ?? null;

    try {
      const form = new FormData();
      form.set("order_id", orderId);
      const result = await claimOrder({ error: null, success: null }, form);

      if (result.error) {
        setClaimError(result.error);
        await refresh(true);
        return;
      }

      // Optimistic: drop it from the pool and show it under Active instantly.
      setPool((current) => current.filter((order) => order.id !== orderId));

      if (claimed) {
        const optimistic: RiderActiveOrder = { ...claimed };
        optimisticClaimsRef.current.set(orderId, optimistic);
        setMine((current) => ({
          ...current,
          active: current.active.some((order) => order.id === orderId)
            ? current.active
            : [optimistic, ...current.active],
        }));
      }

      setToast({ tone: "success", message: result.success ?? "Order claimed." });
      setTab("active");

      // Refresh both RPC lists before releasing the claim button.
      await refresh(true);
      router.refresh();

      seedRiderLocation(orderId);

      window.setTimeout(() => {
        activeSectionRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 120);
    } catch {
      setClaimError(
        "Could not reach the server while claiming. Check your connection and try again.",
      );
      await refresh(true);
    } finally {
      claimingRef.current = null;
      setClaimingOrderId(null);
    }
  };

  const onOrderChanged = (message: string) => {
    setToast({ tone: "success", message });
    router.refresh();
    void refresh(true);
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-black uppercase tracking-[0.18em] text-brand-600">
            Rider dispatch
          </p>
          <h1 className="mt-1 text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
            {riderName ? `Hi, ${riderName}` : "Your deliveries"}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Claim orders, follow pickup stops, collect COD, deposit cash.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refresh(false)}
          disabled={refreshing}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} aria-hidden="true" />
          {refreshing ? "Refreshing" : "Refresh"}
        </button>
      </div>

      {initialError && (
        <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          {initialError}
        </p>
      )}

      {claimError && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-3 py-2.5 text-sm text-red-800 shadow-sm"
        >
          <ShieldAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <p className="min-w-0 flex-1 font-medium">{claimError}</p>
          <button
            type="button"
            onClick={() => setClaimError(null)}
            aria-label="Dismiss claim error"
            className="rounded-lg p-1 text-red-700 transition hover:bg-red-100"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      )}

      {locationNotice && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-900 shadow-sm">
          <MapPin size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <p className="min-w-0 flex-1 font-medium">{locationNotice}</p>
          <button
            type="button"
            onClick={() => setLocationNotice(null)}
            aria-label="Dismiss location notice"
            className="rounded-lg p-1 text-amber-800 transition hover:bg-amber-100"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      )}

      {toast && (
        <div
          className={`mt-3 rounded-xl border px-3 py-2 text-sm ${
            toast.tone === "error"
              ? "border-red-200 bg-red-50 text-red-700"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
          role={toast.tone === "error" ? "alert" : "status"}
        >
          {toast.message}
        </div>
      )}

      <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Pool</p>
          <p className="mt-1 text-2xl font-black tracking-tight text-brand-700">{formatNumber(poolCount)}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Active</p>
          <p className="mt-1 text-2xl font-black tracking-tight text-slate-900">{formatNumber(activeCount)}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Cash in hand</p>
          <p className="mt-1 text-2xl font-black tracking-tight text-amber-700">{formatBdt(pendingCash)}</p>
        </div>
      </div>

      <div className="mt-4 -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {([
          { key: "pool" as const, label: `New Pool · ${poolCount}` },
          { key: "active" as const, label: `My Active · ${activeCount}` },
          { key: "cash" as const, label: `Delivered & Cash · ${deliveredTodayCount}` },
        ]).map((item) => {
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`shrink-0 rounded-full border px-3.5 py-2 text-xs font-bold transition ${
                active
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:border-brand-300 hover:text-brand-700"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <p className="mt-2 text-[11px] text-slate-500">
        Auto-refreshes every 10 seconds{lastUpdated ? ` · Updated ${lastUpdated.toLocaleTimeString()}` : ""}.
      </p>

      <div className="mt-3">
        <RiderLiveGps orders={mine.active} />
      </div>

      {tab === "pool" && (
        <section className="mt-4 space-y-3">
          {pool.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
              <Bike size={30} className="mx-auto text-slate-400" aria-hidden="true" />
              <p className="mt-3 text-base font-bold text-slate-900">No orders in the pool</p>
              <p className="mt-1 text-sm text-slate-600">New confirmed orders will appear here automatically.</p>
            </div>
          ) : (
            pool.map((order) => (
              <PoolCard
                key={order.id}
                order={order}
                claiming={claimingOrderId === order.id}
                onClaim={handleClaim}
              />
            ))
          )}
        </section>
      )}

      {tab === "active" && (
        <section ref={activeSectionRef} className="mt-4 scroll-mt-16 space-y-3">
          {mine.active.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
              <Truck size={30} className="mx-auto text-slate-400" aria-hidden="true" />
              <p className="mt-3 text-base font-bold text-slate-900">No active deliveries</p>
              <p className="mt-1 text-sm text-slate-600">Claim an order from the New Pool to start.</p>
            </div>
          ) : (
            mine.active.map((order) => (
              <ActiveOrderCard
                key={order.id}
                order={order}
                onChanged={onOrderChanged}
              />
            ))
          )}
        </section>
      )}

      {tab === "cash" && (
        <section className="mt-4 space-y-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Cash in hand (undeposited)</p>
                <p className="mt-1 text-3xl font-black tracking-tight text-amber-700">{formatBdt(pendingCash)}</p>
                <p className="mt-1 text-xs text-slate-500">{formatNumber(mine.cash.pending_count)} pending deposit(s) · limit {formatBdt(cashLimit)}</p>
              </div>
              <div className={`rounded-xl px-3 py-2 text-xs font-bold ${pendingCash >= cashLimit ? "bg-red-50 text-red-700 ring-1 ring-red-200" : "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"}`}>
                {pendingCash >= cashLimit ? "Limit reached" : "Within limit"}
              </div>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
              <div className={`h-full rounded-full ${pendingCash >= cashLimit ? "bg-red-500" : "bg-amber-500"}`} style={{ width: `${cashRatio * 100}%` }} />
            </div>
            {pendingCash >= cashLimit && (
              <p className="mt-2 flex items-start gap-1.5 text-xs text-red-700">
                <ShieldAlert size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
                Deposit cash with admin before claiming new orders.
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">Delivered today</h2>
            {mine.delivered_today.length === 0 ? (
              <p className="mt-3 text-sm text-slate-600">No deliveries completed today yet.</p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100">
                {mine.delivered_today.map((order) => (
                  <li key={order.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900">{order.order_number}</p>
                      <p className="truncate text-xs text-slate-500">{order.customer_name} · {order.zone_name}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-black text-slate-900">{formatBdt(order.total_payable)}</p>
                      <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                        <CheckCircle2 size={12} aria-hidden="true" />
                        Delivered
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <p className="flex items-center gap-1.5 font-bold">
              <Banknote size={14} aria-hidden="true" />
              COD rule
            </p>
            <p className="mt-1">Collect exact cash on delivery. Keep cash under ৳5,000. Deposit with admin from the COD desk.</p>
          </div>
        </section>
      )}
    </div>
  );
}

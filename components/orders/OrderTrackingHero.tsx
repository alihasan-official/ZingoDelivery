"use client";

import {
  Bike,
  Clock3,
  MapPin,
  Phone,
  RefreshCw,
  Route,
  Wallet,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { MapPoint } from "@/components/map/mapConfig";
import OrderStatusPill from "@/components/storefront/OrderStatusPill";
import { useOsrmRoute } from "@/lib/hooks/use-osrm-route";
import {
  parseLiveOrderTracking,
  parseTrackingErrorCode,
} from "@/lib/orders/tracking";
import { createClient } from "@/lib/supabase/client";
import { formatBdt, formatNumber } from "@/lib/utils/format";
import type { LiveOrderTracking, OrderStatus } from "@/types/database";

const LiveTrackingMapInner = dynamic(
  () => import("@/components/maps/LiveTrackingMapInner"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full animate-pulse items-center justify-center bg-surface-2 text-xs font-medium text-muted">
        Loading live map…
      </div>
    ),
  },
);

const STAGES = ["Placed", "Preparing", "On the Way", "Delivered"] as const;

const ACTIVE_STATUSES: OrderStatus[] = [
  "pending",
  "confirmed",
  "preparing",
  "ready_for_pickup",
  "out_for_delivery",
];

const FALLBACK_POLL_MS = 15000;
// Matches get_live_order_tracking()'s 60-second staleness definition.
const RIDER_STALE_MS = 60_000;

type RiderLocationRealtimeRow = {
  rider_id: string;
  latitude: number;
  longitude: number;
  accuracy_meters: number | null;
  updated_at: string;
};

function parseRiderLocationRow(
  value: unknown,
): RiderLocationRealtimeRow | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const record = value as Record<string, unknown>;
  const accuracy = record.accuracy_meters;

  if (
    typeof record.rider_id !== "string" ||
    typeof record.latitude !== "number" ||
    !Number.isFinite(record.latitude) ||
    record.latitude < -90 ||
    record.latitude > 90 ||
    typeof record.longitude !== "number" ||
    !Number.isFinite(record.longitude) ||
    record.longitude < -180 ||
    record.longitude > 180 ||
    typeof record.updated_at !== "string" ||
    (accuracy !== null &&
      accuracy !== undefined &&
      (typeof accuracy !== "number" ||
        !Number.isFinite(accuracy) ||
        accuracy < 0))
  ) {
    return null;
  }

  return {
    rider_id: record.rider_id,
    latitude: record.latitude,
    longitude: record.longitude,
    accuracy_meters: typeof accuracy === "number" ? accuracy : null,
    updated_at: record.updated_at,
  };
}

function stageIndex(status: OrderStatus): number {
  switch (status) {
    case "pending":
    case "confirmed":
      return 0;
    case "preparing":
    case "ready_for_pickup":
      return 1;
    case "out_for_delivery":
      return 2;
    case "delivered":
      return 3;
    default:
      return -1;
  }
}

function agoLabel(iso: string | null): string | null {
  if (!iso) {
    return null;
  }

  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) {
    return "just now";
  }

  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) {
    return `${seconds}s ago`;
  }

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    return `${minutes}m ago`;
  }

  const hours = Math.floor(minutes / 60);
  return `${hours}h ago`;
}

function headlineFor(
  tracking: LiveOrderTracking,
  riderHasFix: boolean,
  riderStale: boolean,
  riderAssigned: boolean,
): { title: string; detail: string } {
  switch (tracking.status) {
    case "pending":
      return {
        title: "Order received",
        detail: "We are confirming your order.",
      };
    case "confirmed":
      return riderAssigned
        ? {
            title: "Rider assigned",
            detail: "Your delivery partner is on the way to collect your order.",
          }
        : {
            title: "Order confirmed",
            detail: "Your items are being gathered for packing.",
          };
    case "preparing":
      return riderAssigned
        ? {
            title: "Rider assigned",
            detail: "Your delivery partner will collect your order shortly.",
          }
        : {
            title: "Preparing your order",
            detail: "Your items are being packed right now.",
          };
    case "ready_for_pickup":
      return riderAssigned
        ? {
            title: "Rider assigned",
            detail: "Heading to pickup — collecting your order.",
          }
        : {
            title: "Waiting for a nearby rider",
            detail: "We are assigning the closest Zingo delivery partner.",
          };
    case "out_for_delivery": {
      const stopsBefore =
        tracking.stops_before_mine !== null && tracking.stops_before_mine > 0
          ? ` · ${tracking.stops_before_mine} stop${
              tracking.stops_before_mine === 1 ? "" : "s"
            } before you`
          : "";
      return {
        title: "On the way",
        detail:
          riderHasFix && !riderStale && tracking.eta_minutes !== null
            ? `Arriving in ~${tracking.eta_minutes} min(s)${stopsBefore}`
            : `Rider is on the way to you!${stopsBefore}`,
      };
    }
    case "delivered":
      return {
        title: "Delivered — enjoy!",
        detail: "Thanks for ordering with ZingoDelivery.",
      };
    case "cancelled":
      return {
        title: "Order cancelled",
        detail: "This order was cancelled. No cash is due.",
      };
  }
}

export default function OrderTrackingHero({
  orderNumber,
  customerPhone,
}: {
  orderNumber: string;
  customerPhone: string;
}) {
  const [tracking, setTracking] = useState<LiveOrderTracking | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const supabase = useMemo(() => createClient(), []);
  const isMountedRef = useRef(false);
  const loadInFlightRef = useRef(false);
  const latestLocationAtRef = useRef(0);
  const assignedRiderRef = useRef<string | null>(null);
  const statusRef = useRef<string | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadTracking = useCallback(async () => {
    if (!isMountedRef.current || loadInFlightRef.current) {
      return;
    }

    loadInFlightRef.current = true;

    try {
      const { data, error: rpcError } = await supabase.rpc(
        "get_live_order_tracking",
        {
          p_phone: customerPhone,
          p_order_number: orderNumber,
        },
      );

      if (!isMountedRef.current) {
        return;
      }

      if (rpcError) {
        setError("Live tracking will resume shortly. Check your connection.");
        setLoading(false);
        return;
      }

      const trackingError = parseTrackingErrorCode(data);
      if (trackingError) {
        setError(
          trackingError === "rate_limited"
            ? "Too many lookups for this number. Wait a few minutes and try again."
            : "This order could not be found with that phone number.",
        );
        setLoading(false);
        return;
      }

      const parsed = parseLiveOrderTracking(data);

      if (!parsed) {
        setError("Live tracking could not read this order.");
        setLoading(false);
        return;
      }

      const parsedTimestamp =
        parsed.rider_location_updated_at !== null &&
        Number.isFinite(Date.parse(parsed.rider_location_updated_at))
          ? Date.parse(parsed.rider_location_updated_at)
          : null;

      // Reassignment must not let the previous rider's newer timestamp block
      // the new rider's first Realtime fix.
      if (assignedRiderRef.current !== parsed.rider_id) {
        assignedRiderRef.current = parsed.rider_id;
        latestLocationAtRef.current = 0;
      }

      const latestTimestamp = latestLocationAtRef.current;
      const hasNewerRealtimeLocation =
        latestTimestamp > 0 &&
        (parsedTimestamp === null || parsedTimestamp < latestTimestamp);

      if (parsedTimestamp !== null) {
        latestLocationAtRef.current = Math.max(
          latestLocationAtRef.current,
          parsedTimestamp,
        );
      }

      setTracking((previous) => {
        if (
          hasNewerRealtimeLocation &&
          previous &&
          previous.id === parsed.id &&
          previous.rider_id === parsed.rider_id &&
          previous.rider_lat !== null &&
          previous.rider_lng !== null
        ) {
          // A Realtime event arrived while this RPC was in flight. Accept
          // the snapshot's order metadata, but do not let its older (or
          // not-yet-populated) coordinates replace the newer live fix.
          return {
            ...parsed,
            rider_lat: previous.rider_lat,
            rider_lng: previous.rider_lng,
            rider_location_updated_at: previous.rider_location_updated_at,
            rider_accuracy_meters: previous.rider_accuracy_meters,
            rider_location_source: previous.rider_location_source,
            rider_is_stale: previous.rider_is_stale,
          };
        }

        return parsed;
      });
      statusRef.current = parsed.status;
      setError(null);
      setLoading(false);
    } finally {
      loadInFlightRef.current = false;
    }
  }, [customerPhone, orderNumber, supabase]);

  // Snapshot polling is the recovery path. It runs every 15 seconds even
  // while Realtime is connected, and immediately on foreground/network return.
  useEffect(() => {
    void loadTracking();

    const interval = window.setInterval(() => {
      // Pause while the tab is hidden and stop once the order is terminal.
      if (document.visibilityState !== "visible") return;
      if (
        statusRef.current === "delivered" ||
        statusRef.current === "cancelled"
      ) {
        return;
      }
      void loadTracking();
    }, FALLBACK_POLL_MS);

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void loadTracking();
      }
    };
    const onOnline = () => void loadTracking();

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
    };
  }, [loadTracking, refreshKey]);

  const assignedRiderId = tracking?.rider_id ?? null;
  const trackingOrderId = tracking?.id ?? null;
  const trackingStatus = tracking?.status ?? null;

  // Reset the timestamp watermark as soon as the assigned rider changes, so a
  // previous rider's newer fix cannot suppress the new rider's first event.
  useEffect(() => {
    if (assignedRiderRef.current !== assignedRiderId) {
      assignedRiderRef.current = assignedRiderId;
      latestLocationAtRef.current = 0;
    }
  }, [assignedRiderId]);

  // Realtime is filtered to the rider returned by the authenticated snapshot.
  // Reassignment changes assignedRiderId, which tears down the old channel
  // and subscribes to the new rider; terminal orders do not subscribe.
  useEffect(() => {
    if (
      !assignedRiderId ||
      !trackingOrderId ||
      !trackingStatus ||
      !ACTIVE_STATUSES.includes(trackingStatus)
    ) {
      return;
    }

    const handleLocationChange = (value: unknown) => {
      if (!isMountedRef.current) {
        return;
      }

      const row = parseRiderLocationRow(value);
      if (!row || row.rider_id !== assignedRiderId) {
        return;
      }

      const updatedAt = Date.parse(row.updated_at);
      if (!Number.isFinite(updatedAt)) {
        return;
      }
      if (updatedAt < latestLocationAtRef.current) {
        return;
      }
      latestLocationAtRef.current = updatedAt;

      setTracking((previous) => {
        if (
          !previous ||
          previous.id !== trackingOrderId ||
          previous.rider_id !== assignedRiderId ||
          !ACTIVE_STATUSES.includes(previous.status)
        ) {
          return previous;
        }

        return {
          ...previous,
          rider_assigned: true,
          rider_lat: row.latitude,
          rider_lng: row.longitude,
          rider_location_updated_at: row.updated_at,
          rider_accuracy_meters: row.accuracy_meters,
          rider_location_source: "live",
          rider_is_stale: Date.now() - updatedAt > RIDER_STALE_MS,
        };
      });
    };

    const channel = supabase
      .channel(`order-${trackingOrderId}-rider-${assignedRiderId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "rider_locations",
          filter: `rider_id=eq.${assignedRiderId}`,
        },
        (payload) => handleLocationChange(payload.new),
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "rider_locations",
          filter: `rider_id=eq.${assignedRiderId}`,
        },
        (payload) => handleLocationChange(payload.new),
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          // Resynchronise after the initial join and after every reconnect.
          void loadTracking();
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [
    assignedRiderId,
    loadTracking,
    supabase,
    trackingOrderId,
    trackingStatus,
  ]);

  const customerPoint = useMemo<MapPoint | null>(() => {
    if (
      tracking === null ||
      tracking.delivery_lat === null ||
      tracking.delivery_lng === null
    ) {
      return null;
    }

    return { lat: tracking.delivery_lat, lng: tracking.delivery_lng };
  }, [tracking]);

  const riderPoint = useMemo<MapPoint | null>(() => {
    if (tracking === null) {
      return null;
    }

    if (tracking.rider_lat !== null && tracking.rider_lng !== null) {
      return { lat: tracking.rider_lat, lng: tracking.rider_lng };
    }

    // Never substitute the origin for a missing fix: the customer must not be
    // shown a fake live rider. A missing or stale fix yields no rider point.
    return null;
  }, [tracking]);

  const riderAssigned = tracking?.rider_assigned ?? false;
  const riderHasFix =
    tracking?.rider_lat !== null && tracking?.rider_lng !== null;

  const riderAge = tracking ? agoLabel(tracking.rider_location_updated_at) : null;
  const riderStale =
    tracking?.rider_is_stale === true ||
    (tracking?.rider_location_updated_at !== null &&
      tracking?.rider_location_updated_at !== undefined &&
      Date.now() - new Date(tracking.rider_location_updated_at).getTime() >
        RIDER_STALE_MS);

  // The route (and any ETA badge) only makes sense with a live rider fix.
  // With no fix, show the status/stops-before text and no ETA.
  const fromPoint =
    riderPoint &&
    !riderStale &&
    tracking?.rider_location_source === "live"
      ? riderPoint
      : null;
  const routePoints =
    fromPoint && customerPoint
      ? [fromPoint, customerPoint]
      : [];
  const routeState = useOsrmRoute(routePoints);
  const active = tracking !== null && ACTIVE_STATUSES.includes(tracking.status);
  const currentStage = tracking ? stageIndex(tracking.status) : -1;
  const headline = tracking
    ? headlineFor(
        tracking,
        riderHasFix,
        riderStale,
        riderAssigned,
      )
    : { title: "Connecting live tracking", detail: "Loading your delivery status…" };

  return (
    <div className="relative">
      <div className="relative h-[340px] w-full overflow-hidden rounded-b-4xl bg-surface-2 shadow-soft sm:h-[420px]">
        {tracking && (customerPoint || riderPoint) ? (
          <LiveTrackingMapInner
            origin={customerPoint ?? riderPoint}
            customer={customerPoint}
            rider={riderPoint}
            riderStale={riderStale}
            route={routeState?.geometry ?? null}
            routeFallback={routeState?.source === "fallback"}
            mapClassName="h-full w-full"
            recenterClassName="bottom-9 right-3"
            showLiveBadge={false}
          />
        ) : (
          <>
            <div className="absolute inset-0 animate-pulse bg-gradient-to-br from-surface-2 via-surface to-surface-2" />
            <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 px-6 text-center">
              <span className="glass inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-bold text-muted shadow-sm">
                {error ? (
                  <RefreshCw size={13} aria-hidden="true" />
                ) : !tracking ? (
                  <RefreshCw
                    size={13}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <MapPin size={13} aria-hidden="true" />
                )}
                {error
                  ? "Reconnecting live map…"
                  : !tracking
                    ? "Connecting live tracking…"
                    : "Location will appear once the rider is on the way."}
              </span>
            </div>
          </>
        )}

        <div className="pointer-events-none absolute left-3 top-3 z-[500] inline-flex items-center gap-1.5 rounded-full bg-ink/80 px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.16em] text-white shadow-sm backdrop-blur">
          {active && riderHasFix && !riderStale && (
            <span className="zingo-live-pulse text-brand-400" aria-hidden="true" />
          )}
          {active
            ? riderHasFix && !riderStale
              ? "Live tracking"
              : "Tracking rider…"
            : tracking
              ? `Order ${tracking.status.replace(/_/g, " ")}`
              : "Connecting…"}
        </div>
      </div>

      <div className="relative z-10 mx-3 -mt-6 rounded-3xl border border-line bg-surface p-4 shadow-lift sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-[0.16em] text-brand-700 dark:text-brand-300">
              Order {orderNumber}
            </p>
            <h2 className="mt-1 text-xl font-black leading-tight tracking-tight text-content sm:text-2xl">
              {headline.title}
            </h2>
            <p className="mt-1 text-sm text-muted">{headline.detail}</p>
          </div>

          {active &&
            tracking?.pickup_state === "collected" &&
            (tracking.eta_minutes ?? null) !== null ? (
            <span className="shrink-0 rounded-2xl bg-gradient-to-b from-brand-500 to-brand-600 px-3 py-2 text-center text-white shadow-glow">
              <span className="block text-[9px] font-bold uppercase tracking-[0.12em] text-white/80">
                Arriving
              </span>
              <span className="block text-lg font-black leading-none">
                ~{tracking.eta_minutes}m
              </span>
            </span>
          ) : tracking ? (
            <span className="shrink-0">
              <OrderStatusPill status={tracking.status} />
            </span>
          ) : null}
        </div>

        {tracking && (
          <div className="mt-4 flex items-end gap-1.5">
            {STAGES.map((label, index) => {
              const done = currentStage >= index;
              const current = active && currentStage === index;

              return (
                <div key={label} className="flex-1">
                  <div
                    className={`relative h-1.5 rounded-full ${
                      done
                        ? "bg-gradient-to-r from-brand-500 to-brand-600"
                        : "bg-surface-2"
                    }`}
                  >
                    {current && (
                      <span
                        className="absolute inset-0 animate-pulse rounded-full bg-brand-400 shadow-[0_0_12px_2px_rgba(16,185,129,0.55)]"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <p
                    className={`mt-1.5 text-[10px] leading-tight ${
                      current
                        ? "font-black text-brand-700 dark:text-brand-300"
                        : done
                          ? "font-semibold text-muted"
                          : "text-subtle"
                    }`}
                  >
                    {label}
                  </p>
                </div>
              );
            })}
          </div>
        )}

        {routeState && tracking && active && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-content px-2.5 py-1 text-[11px] font-bold text-surface">
              <Clock3 size={11} aria-hidden="true" />
              {routeState.etaMin} min
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[11px] font-bold text-muted">
              <Route size={11} aria-hidden="true" />
              {formatNumber(routeState.distanceKm)} km
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-wide ring-1 ring-inset ${
                routeState.source === "osrm"
                  ? "bg-brand-50 text-brand-700 ring-brand-200 dark:bg-brand-950/50 dark:text-brand-300 dark:ring-brand-900"
                  : "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-900"
              }`}
            >
              {routeState.source === "osrm" ? "OSRM route" : "Approx route"}
            </span>
          </div>
        )}

        {active && (
          <div className="mt-3">
            {riderAssigned ? (
              <div className="flex items-center gap-3 rounded-2xl border border-brand-200 bg-brand-50/70 p-3 dark:border-brand-900 dark:bg-brand-950/40">
                <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-glow">
                  <Bike size={20} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-black text-content">
                    {tracking?.rider_name ?? "Your rider"}
                  </p>
                  <p className="text-[11px] font-bold text-brand-700 dark:text-brand-300">
                    Zingo Delivery Partner
                  </p>
                  <p className="text-[11px] text-subtle">
                    {riderHasFix
                      ? riderStale
                        ? `Last GPS ${riderAge ?? "a while ago"}`
                        : `GPS live · ${riderAge ?? "just now"}`
                      : "No live GPS fix yet — live tracking starts on pickup"}
                  </p>
                </div>
                {tracking?.rider_phone && (
                  <a
                    href={`tel:${tracking.rider_phone}`}
                    className="btn btn-md btn-primary shrink-0 px-4"
                  >
                    <Phone size={15} aria-hidden="true" />
                    <span className="hidden sm:inline">Call Rider</span>
                  </a>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-3 dark:border-amber-900 dark:bg-amber-950/40">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-500 text-white">
                  <Bike size={17} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-content">
                    Finding a nearby rider
                  </p>
                  <p className="text-[11px] text-muted">
                    The map updates automatically once a rider accepts.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {tracking && active && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs font-semibold text-muted">
            <Wallet
              size={14}
              className="text-brand-600 dark:text-brand-400"
              aria-hidden="true"
            />
            Keep {formatBdt(tracking.total_payable)} ready in cash.
          </div>
        )}

        {error && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 dark:border-amber-900 dark:bg-amber-950/40">
            <p className="text-xs font-medium text-amber-800 dark:text-amber-300">
              {error}
            </p>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setLoading(true);
                setRefreshKey((value) => value + 1);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-surface px-2.5 py-1.5 text-[11px] font-bold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:text-amber-300 dark:hover:bg-amber-950/60"
            >
              <RefreshCw size={12} aria-hidden="true" />
              Retry
            </button>
          </div>
        )}

        {!tracking && !error && loading && (
          <div className="mt-4 space-y-2">
            <div className="h-2 w-2/3 animate-pulse rounded-full bg-surface-2" />
            <div className="h-2 w-1/2 animate-pulse rounded-full bg-surface-2" />
          </div>
        )}
      </div>
    </div>
  );
}

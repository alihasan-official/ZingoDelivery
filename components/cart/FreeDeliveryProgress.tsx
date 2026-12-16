"use client";

import { CheckCircle2, Truck } from "lucide-react";
import { useEffect, useState } from "react";

import { createClient } from "@/lib/supabase/client";
import { formatBdt } from "@/lib/utils/format";

type DeliveryZoneSummary = {
  id: string;
  name: string;
  free_delivery_min: number | null;
};

const AREA_STORAGE_KEY = "zingo-delivery-area-v1";

/**
 * Shows zone-specific free-delivery progress for the shopper's selected
 * delivery area (saved by the home area selector). Checkout still computes
 * the real fee from the pinned address, so this is guidance only.
 */
export default function FreeDeliveryProgress({
  subtotal,
  className = "mb-3",
}: {
  subtotal: number;
  className?: string;
}) {
  const [selectedZone, setSelectedZone] = useState<DeliveryZoneSummary | null>(
    null,
  );
  const [hasFreeDeliveryZone, setHasFreeDeliveryZone] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const supabase = createClient();
        const { data } = await supabase
          .from("zones")
          .select("id, name, free_delivery_min")
          .eq("is_open", true);
        if (cancelled) {
          return;
        }
        const zones: DeliveryZoneSummary[] = data ?? [];
        setHasFreeDeliveryZone(
          zones.some((zone) => zone.free_delivery_min !== null),
        );
        let storedId: string | null = null;
        try {
          storedId = window.localStorage.getItem(AREA_STORAGE_KEY);
        } catch {
          storedId = null;
        }
        setSelectedZone(zones.find((zone) => zone.id === storedId) ?? null);
      } catch {
        if (!cancelled) {
          setSelectedZone(null);
          setHasFreeDeliveryZone(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const freeThreshold =
    selectedZone && selectedZone.free_delivery_min !== null
      ? Number(selectedZone.free_delivery_min)
      : null;
  // A selected zone that offers no free-delivery threshold has nothing to
  // show; don't ask the shopper to select an area they already picked.
  if (selectedZone && freeThreshold === null) {
    return null;
  }
  const freeRemaining =
    freeThreshold !== null && Number.isFinite(freeThreshold)
      ? Math.max(0, freeThreshold - subtotal)
      : null;
  const freePct =
    freeThreshold !== null && freeThreshold > 0
      ? Math.min(100, (subtotal / freeThreshold) * 100)
      : 100;
  const progressMax =
    freeThreshold !== null && freeThreshold > 0 ? freeThreshold : 100;
  const progressNow =
    freeRemaining === 0
      ? progressMax
      : Math.min(subtotal, Math.max(1, progressMax));

  if (freeRemaining !== null && selectedZone) {
    return (
      <div className={className}>
        <p className="flex items-center gap-1.5 text-[11px] font-bold text-content">
          {freeRemaining > 0 ? (
            <>
              <Truck
                size={13}
                className="shrink-0 text-brand-700 dark:text-brand-300"
                aria-hidden="true"
              />
              Add {formatBdt(freeRemaining)} more for free delivery in{" "}
              {selectedZone.name}
            </>
          ) : (
            <>
              <CheckCircle2
                size={13}
                className="shrink-0 text-brand-700 dark:text-brand-300"
                aria-hidden="true"
              />
              Free delivery unlocked in {selectedZone.name}
            </>
          )}
        </p>
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={progressMax}
          aria-valuenow={Math.round(progressNow)}
          aria-label={`Free delivery progress in ${selectedZone.name}`}
          className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2"
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-brand-600 to-brand-700 transition-[width] duration-500 ease-out"
            style={{ width: `${freePct}%` }}
          />
        </div>
      </div>
    );
  }

  if (hasFreeDeliveryZone) {
    return (
      <p
        className={`${className} flex items-center gap-1.5 text-[11px] font-medium text-subtle`}
      >
        <Truck size={13} aria-hidden="true" />
        Select your delivery area on the home screen to see free-delivery
        progress.
      </p>
    );
  }

  return null;
}

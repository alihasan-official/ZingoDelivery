"use client";

import { MapPin } from "lucide-react";
import { useEffect, useState } from "react";

import {
  LOCATION_CHANGED_EVENT,
  readSavedLocation,
  requestLocationGate,
} from "@/components/location/locationStore";

export default function LocationPill() {
  const [label, setLabel] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => {
      setLabel(readSavedLocation()?.label ?? null);
    };

    sync();
    window.addEventListener(LOCATION_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);

    return () => {
      window.removeEventListener(LOCATION_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return (
    <button
      type="button"
      onClick={requestLocationGate}
      aria-label={
        label
          ? `Delivery location: ${label}. Change location`
          : "Set your delivery location"
      }
      title={label ? `Deliver to ${label}` : "Set delivery location"}
      className="inline-flex h-10 max-w-[11rem] items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs font-bold text-content shadow-sm transition hover:border-brand-300 sm:max-w-[13rem]"
    >
      <MapPin
        size={14}
        className="shrink-0 text-brand-600 dark:text-brand-400"
        aria-hidden="true"
      />
      <span className="hidden truncate min-[400px]:inline">
        {label ?? "Set location"}
      </span>
    </button>
  );
}

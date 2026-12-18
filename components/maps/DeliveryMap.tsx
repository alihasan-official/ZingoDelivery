"use client";

import dynamic from "next/dynamic";

import type { MapPoint } from "@/components/map/mapConfig";

const ChittagongMapPicker = dynamic(
  () => import("@/components/ChittagongMapPicker"),
  {
    ssr: false,
    loading: () => (
      <div className="zingo-map-canvas flex w-full animate-pulse items-center justify-center rounded-2xl border border-line bg-surface-2 text-xs font-medium text-muted">
        Loading Chittagong map…
      </div>
    ),
  },
);

export default function DeliveryMap({
  origin,
  value,
  onChange,
  onAddressSelect,
  onLocatingChange,
  mapOpen,
  large = false,
  searchFocusSignal = 0,
}: {
  origin: MapPoint;
  value: MapPoint | null;
  onChange: (point: MapPoint | null) => void;
  onAddressSelect?: (label: string) => void;
  onLocatingChange?: (locating: boolean) => void;
  mapOpen?: boolean;
  large?: boolean;
  searchFocusSignal?: number;
}) {
  return (
    <ChittagongMapPicker
      origin={origin}
      value={value}
      onChange={onChange}
      onAddressSelect={onAddressSelect}
      onLocatingChange={onLocatingChange}
      mapOpen={mapOpen}
      large={large}
      searchFocusSignal={searchFocusSignal}
    />
  );
}

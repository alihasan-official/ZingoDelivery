"use client";

import dynamic from "next/dynamic";

import type { MapPoint } from "@/components/map/mapConfig";

const ChittagongMapPicker = dynamic(
  () => import("@/components/ChittagongMapPicker"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[220px] w-full animate-pulse items-center justify-center rounded-2xl border border-line bg-surface-2 text-xs font-medium text-muted sm:h-[260px]">
        Loading Chittagong map…
      </div>
    ),
  },
);

export default function DeliveryMap({
  hub,
  value,
  onChange,
  onAddressSelect,
  onLocatingChange,
  mapOpen,
}: {
  hub: MapPoint;
  value: MapPoint | null;
  onChange: (point: MapPoint | null) => void;
  onAddressSelect?: (label: string) => void;
  onLocatingChange?: (locating: boolean) => void;
  mapOpen?: boolean;
}) {
  return (
    <ChittagongMapPicker
      hub={hub}
      value={value}
      onChange={onChange}
      onAddressSelect={onAddressSelect}
      onLocatingChange={onLocatingChange}
      mapOpen={mapOpen}
    />
  );
}

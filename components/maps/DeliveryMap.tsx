"use client";

import dynamic from "next/dynamic";

import type { MapPoint } from "@/components/map/mapConfig";

const ChittagongMapPicker = dynamic(
  () => import("@/components/ChittagongMapPicker"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-64 w-full animate-pulse items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 text-xs font-medium text-slate-500 sm:h-72">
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
}: {
  hub: MapPoint;
  value: MapPoint | null;
  onChange: (point: MapPoint | null) => void;
  onAddressSelect?: (label: string) => void;
  onLocatingChange?: (locating: boolean) => void;
}) {
  return (
    <ChittagongMapPicker
      hub={hub}
      value={value}
      onChange={onChange}
      onAddressSelect={onAddressSelect}
      onLocatingChange={onLocatingChange}
    />
  );
}

"use client";

import dynamic from "next/dynamic";

import type { MapPoint } from "./LeafletPicker";

const LeafletPicker = dynamic(() => import("./LeafletPicker"), {
  ssr: false,
  loading: () => (
    <div className="flex h-64 w-full animate-pulse items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 text-xs font-medium text-slate-500">
      Loading map…
    </div>
  ),
});

export default function DeliveryMap({
  hub,
  value,
  onChange,
}: {
  hub: MapPoint;
  value: MapPoint | null;
  onChange: (point: MapPoint) => void;
}) {
  return <LeafletPicker hub={hub} value={value} onChange={onChange} />;
}

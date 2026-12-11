"use client";

import dynamic from "next/dynamic";

import type { RiderRouteMapInnerProps } from "@/components/maps/RiderRouteMapInner";

const RiderRouteMapInner = dynamic(
  () => import("@/components/maps/RiderRouteMapInner"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-60 w-full animate-pulse items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 text-xs font-semibold text-slate-500">
        Loading road map…
      </div>
    ),
  },
);

export type RiderRouteMapProps = RiderRouteMapInnerProps;

export default function RiderRouteMap(props: RiderRouteMapProps) {
  return <RiderRouteMapInner {...props} />;
}

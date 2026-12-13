import type { Metadata } from "next";

import { loadRiderDispatch } from "@/app/rider/actions";
import RiderDispatch from "@/components/rider/RiderDispatch";
import { requireRider } from "@/lib/auth/require-rider";

export const metadata: Metadata = { title: "Deliveries · Zingo Rider" };

export default async function RiderHomePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const { profile } = await requireRider();
  const { pool, mine, openTrips, activeTrip, error } =
    await loadRiderDispatch();
  const firstName = profile.full_name?.trim().split(/\s+/)[0] ?? null;

  return (
    <RiderDispatch
      initialPool={pool}
      initialMine={mine}
      initialOpenTrips={openTrips}
      initialActiveTrip={activeTrip}
      initialTab={tab === "active" ? "active" : "pool"}
      riderName={firstName}
      initialError={error}
      isAvailable={profile.is_available !== false}
    />
  );
}

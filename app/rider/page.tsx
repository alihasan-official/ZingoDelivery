import type { Metadata } from "next";
import Link from "next/link";

import { loadRiderDispatch } from "@/app/rider/actions";
import RiderDispatch from "@/components/rider/RiderDispatch";
import { requireRider } from "@/lib/auth/require-rider";

export const metadata: Metadata = { title: "Deliveries · Zingo Rider" };

export default async function RiderHomePage() {
  const { profile } = await requireRider();
  const { pool, mine, openTrips, activeTrip, error } =
    await loadRiderDispatch();
  const firstName = profile.full_name?.trim().split(/\s+/)[0] ?? null;

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-6 pb-16">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex gap-2">
          <Link
            href="/profile"
            className="rounded-xl border border-line bg-surface px-3 py-2 text-sm font-semibold text-muted shadow-sm hover:bg-surface-2"
          >
            Profile
          </Link>
          <Link
            href="/rider/earnings"
            className="rounded-xl border border-line bg-surface px-3 py-2 text-sm font-semibold text-muted shadow-sm hover:bg-surface-2"
          >
            Earnings &amp; cash
          </Link>
        </div>
        <p className="text-[11px] text-muted">
          Orders assigned by admin also appear in <strong>My Active</strong>.
        </p>
      </div>

      <RiderDispatch
        initialPool={pool}
        initialMine={mine}
        initialOpenTrips={openTrips}
        initialActiveTrip={activeTrip}
        riderName={firstName}
        initialError={error}
        isAvailable={profile.is_available !== false}
        pushPublicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? ""}
      />
    </main>
  );
}

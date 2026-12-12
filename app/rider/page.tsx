import type { Metadata } from "next";
import Link from "next/link";

import { loadRiderDispatch } from "@/app/rider/actions";
import RiderDispatch from "@/components/rider/RiderDispatch";
import { requireRider } from "@/lib/auth/require-rider";

export const metadata: Metadata = { title: "Deliveries · Zingo Rider" };

export default async function RiderHomePage() {
  const { profile } = await requireRider();
  const { pool, mine, error } = await loadRiderDispatch();
  const firstName = profile.full_name?.trim().split(/\s+/)[0] ?? null;

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-6 pb-16">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex gap-2">
          <Link
            href="/profile"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
          >
            Profile
          </Link>
          <Link
            href="/rider/earnings"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
          >
            Earnings &amp; cash
          </Link>
        </div>
        <p className="text-[11px] text-slate-500">
          Orders assigned by admin also appear in <strong>My Active</strong>.
        </p>
      </div>

      <RiderDispatch
        initialPool={pool}
        initialMine={mine}
        riderName={firstName}
        initialError={error}
        isAvailable={profile.is_available !== false}
      />
    </main>
  );
}

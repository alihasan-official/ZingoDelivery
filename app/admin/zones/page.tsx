import { MapPin } from "lucide-react";
import type { Metadata } from "next";

import PageHeader from "@/components/admin/PageHeader";
import ZoneCard from "@/components/admin/zones/ZoneCard";
import { requireAdmin } from "@/lib/auth/require-admin";
import { adminCard } from "@/lib/ui/admin";
import { formatNumber } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Zones · Zingo Admin" };

export default async function AdminZonesPage() {
  const { supabase } = await requireAdmin();

  const { data: zones, error } = await supabase
    .from("zones")
    .select("*")
    .order("name", { ascending: true });

  const rows = zones ?? [];
  const openCount = rows.filter((zone) => zone.is_open).length;

  return (
    <div>
      <PageHeader
        eyebrow="Delivery"
        title="Zones"
        description="Chittagong delivery coverage, fees, and distance hubs."
      />

      {error && (
        <p
          role="alert"
          className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-200 dark:border-red-900"
        >
          Zones could not be loaded. Refresh to retry.
        </p>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3">
        <div className={`${adminCard} p-3`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
            Total zones
          </p>
          <p className="text-xl font-black text-content">
            {formatNumber(rows.length)}
          </p>
        </div>
        <div className={`${adminCard} p-3`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
            Open now
          </p>
          <p className="text-xl font-black text-emerald-700">
            {formatNumber(openCount)}
          </p>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className={`${adminCard} px-6 py-12 text-center`}>
          <MapPin
            size={28}
            className="mx-auto text-subtle"
            aria-hidden="true"
          />
          <p className="mt-3 text-sm font-semibold text-content">
            No zones configured
          </p>
          <p className="mt-1 text-sm text-muted">
            Run the schema seed to load the Chittagong zones.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {rows.map((zone) => (
            <ZoneCard key={zone.id} zone={zone} />
          ))}
        </div>
      )}
    </div>
  );
}

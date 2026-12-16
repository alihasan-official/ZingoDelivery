import { Store, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";

import PageHeader from "@/components/admin/PageHeader";
import StatusPill from "@/components/admin/StatusPill";
import MerchantAdminActions from "@/components/admin/merchants/MerchantAdminActions";
import { requireAdmin } from "@/lib/auth/require-admin";
import { adminCard } from "@/lib/ui/admin";
import { formatDhakaDateTime } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Merchants · Zingo Admin" };

export default async function AdminMerchantsPage() {
  const { supabase } = await requireAdmin();
  const { data: merchants, error } = await supabase
    .from("merchants")
    .select("*")
    .order("created_at", { ascending: false });

  const rows = merchants ?? [];
  const ownerIds = [...new Set(rows.map((merchant) => merchant.owner_id))];
  const { data: owners } =
    ownerIds.length > 0
      ? await supabase
          .from("profiles")
          .select("id, full_name, phone, is_active")
          .in("id", ownerIds)
      : { data: [] };
  const ownerById = new Map((owners ?? []).map((owner) => [owner.id, owner]));

  return (
    <div>
      <PageHeader
        eyebrow="Storefront & network"
        title="Merchants"
        description="Approve merchant stores, suspend stores that break policy and set platform commission rates."
      />

      {error && (
        <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          Merchants could not be loaded. Refresh to retry.
        </p>
      )}

      {rows.length === 0 ? (
        <div className={`${adminCard} p-8 text-center`}>
          <Store size={28} className="mx-auto text-subtle" aria-hidden="true" />
          <p className="mt-2 text-sm font-bold text-content">No merchant stores yet</p>
          <p className="mx-auto mt-1 max-w-md text-xs text-muted">
            Merchant accounts appear here after they create a store profile in the merchant panel.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((merchant) => {
            const owner = ownerById.get(merchant.owner_id);
            return (
              <li key={merchant.id} className={`${adminCard} p-4 sm:p-5`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-surface-2">
                      {merchant.logo_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={merchant.logo_url}
                          alt={merchant.store_name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Store size={20} className="text-subtle" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="truncate text-base font-black text-content">
                          {merchant.store_name}
                        </h2>
                        {merchant.is_suspended ? (
                          <StatusPill tone="red">Suspended</StatusPill>
                        ) : merchant.is_active ? (
                          <StatusPill tone="emerald">Live</StatusPill>
                        ) : (
                          <StatusPill tone="amber">Awaiting approval</StatusPill>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-muted">
                        Owner: {owner?.full_name?.trim() || "Unnamed"}
                        {owner?.phone ? ` · ${owner.phone}` : ""}
                        {owner && !owner.is_active ? " · account inactive" : ""}
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted">
                        {merchant.slug} · {merchant.area || "No area"} · prep {merchant.prep_time_minutes}m · created{" "}
                        {formatDhakaDateTime(merchant.created_at)}
                      </p>
                      {merchant.phone && (
                        <p className="mt-0.5 text-[11px] text-muted">
                          Store contact: {merchant.phone} · {merchant.address || "No pickup address"}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {merchant.is_suspended && (
                  <p className="mt-3 flex items-start gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
                    <TriangleAlert size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
                    Suspended stores cannot accept orders or edit their storefront and catalog.
                  </p>
                )}

                <div className="mt-4 border-t border-line pt-4">
                  <MerchantAdminActions
                    merchantId={merchant.id}
                    isActive={merchant.is_active}
                    isSuspended={merchant.is_suspended}
                    commissionRate={Number(merchant.commission_rate)}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

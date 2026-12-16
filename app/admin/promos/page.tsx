import { Percent, TicketPercent } from "lucide-react";
import type { Metadata } from "next";

import PageHeader from "@/components/admin/PageHeader";
import StatusPill from "@/components/admin/StatusPill";
import AdminPromoActions from "@/components/admin/promos/AdminPromoActions";
import AdminPromoForm from "@/components/admin/promos/AdminPromoForm";
import { requireAdmin } from "@/lib/auth/require-admin";
import { adminCard } from "@/lib/ui/admin";
import { formatBdt, formatDhakaDateTime } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Promo codes · Zingo Admin" };

export default async function AdminPromosPage() {
  const { supabase } = await requireAdmin();
  const { data: promos, error } = await supabase
    .from("promos")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);

  const rows = promos ?? [];
  const merchantIds = [
    ...new Set(
      rows
        .map((promo) => promo.merchant_id)
        .filter((value): value is string => Boolean(value)),
    ),
  ];
  const { data: merchants } =
    merchantIds.length > 0
      ? await supabase
          .from("merchants")
          .select("id, store_name")
          .in("id", merchantIds)
      : { data: [] };
  const merchantById = new Map((merchants ?? []).map((merchant) => [merchant.id, merchant.store_name]));

  return (
    <div>
      <PageHeader
        eyebrow="Operations & finance"
        title="Promo codes"
        description="Global platform promotions and merchant-funded codes in one place."
      />

      <AdminPromoForm />

      {error ? (
        <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          Promo codes could not be loaded. Refresh to retry.
        </p>
      ) : rows.length === 0 ? (
        <div className={`${adminCard} mt-4 p-8 text-center`}>
          <TicketPercent size={26} className="mx-auto text-subtle" aria-hidden="true" />
          <p className="mt-2 text-sm font-bold text-content">No promo codes yet</p>
          <p className="mt-1 text-xs text-muted">Create a global code above or wait for merchants to create store promos.</p>
        </div>
      ) : (
        <ul className="mt-4 space-y-2.5">
          {rows.map((promo) => {
            const now = Date.now();
            const expired = promo.ends_at ? new Date(promo.ends_at).getTime() <= now : false;
            const scheduled = promo.starts_at ? new Date(promo.starts_at).getTime() > now : false;
            const soldOut = promo.usage_limit !== null && promo.used_count >= promo.usage_limit;
            const live = promo.is_active && !expired && !scheduled && !soldOut;
            return (
              <li key={promo.id} className={`${adminCard} p-4`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-black tracking-wide text-content">{promo.code}</span>
                      {live ? (
                        <StatusPill tone="emerald">Live</StatusPill>
                      ) : promo.is_active ? (
                        <StatusPill tone="amber">{expired ? "Expired" : soldOut ? "Limit reached" : "Scheduled"}</StatusPill>
                      ) : (
                        <StatusPill tone="slate">Paused</StatusPill>
                      )}
                      <StatusPill tone={promo.merchant_id ? "brand" : "blue"}>
                        {promo.merchant_id
                          ? merchantById.get(promo.merchant_id) ?? "Merchant store"
                          : "Global"}
                      </StatusPill>
                    </div>
                    <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-brand-700 dark:text-brand-300">
                      <Percent size={12} aria-hidden="true" />
                      {promo.discount_type === "percent"
                        ? `${Number(promo.discount_value)}% off`
                        : `${formatBdt(Number(promo.discount_value))} off`}
                      {Number(promo.min_order_amount) > 0 && ` · min ${formatBdt(Number(promo.min_order_amount))}`}
                      {promo.max_discount !== null && ` · cap ${formatBdt(Number(promo.max_discount))}`}
                    </p>
                    {promo.description && <p className="mt-1 text-xs text-muted">{promo.description}</p>}
                    <p className="mt-1 text-[11px] text-muted">
                      Used {promo.used_count}{promo.usage_limit !== null ? ` / ${promo.usage_limit}` : " times"}
                      {promo.starts_at ? ` · starts ${formatDhakaDateTime(promo.starts_at)}` : ""}
                      {promo.ends_at ? ` · ends ${formatDhakaDateTime(promo.ends_at)}` : ""}
                    </p>
                  </div>
                  <AdminPromoActions promoId={promo.id} isActive={promo.is_active} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

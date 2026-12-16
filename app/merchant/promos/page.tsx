import { Percent, TicketPercent } from "lucide-react";
import type { Metadata } from "next";

import PageHeader from "@/components/admin/PageHeader";
import StatusPill from "@/components/admin/StatusPill";
import MerchantPromoActions from "@/components/merchant/MerchantPromoActions";
import MerchantPromoForm from "@/components/merchant/MerchantPromoForm";
import { requireMerchant } from "@/lib/auth/require-merchant";
import { adminCard } from "@/lib/ui/admin";
import { formatBdt, formatDhakaDateTime } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Merchant promos · ZingoDelivery" };

function discountLabel(type: string, value: number): string {
  return type === "percent" ? `${value}% off` : `${formatBdt(value)} off`;
}

export default async function MerchantPromosPage() {
  const { supabase, user } = await requireMerchant();
  const { data: store } = await supabase
    .from("merchants")
    .select("id, is_suspended")
    .eq("owner_id", user.id)
    .maybeSingle();

  if (!store) {
    return (
      <div>
        <PageHeader eyebrow="Store operations" title="Promo codes" />
        <div className={`${adminCard} p-6 text-sm text-muted`}>
          Set up your store profile before creating promo codes.
        </div>
      </div>
    );
  }

  const { data: promos, error } = await supabase
    .from("promos")
    .select("*")
    .eq("merchant_id", store.id)
    .order("created_at", { ascending: false });

  return (
    <div>
      <PageHeader
        eyebrow="Store operations"
        title="Promo codes"
        description="Offer discounts on your store's orders. Customers enter the code at checkout."
      />

      {store.is_suspended && (
        <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          Your store is suspended. Promo changes are disabled until an admin reactivates it.
        </p>
      )}

      {!store.is_suspended && <MerchantPromoForm />}

      {error ? (
        <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          Promo codes could not be loaded. Refresh to retry.
        </p>
      ) : (promos ?? []).length === 0 ? (
        <div className={`${adminCard} mt-4 p-8 text-center`}>
          <TicketPercent size={26} className="mx-auto text-subtle" aria-hidden="true" />
          <p className="mt-2 text-sm font-bold text-content">No promo codes yet</p>
          <p className="mt-1 text-xs text-muted">
            Create a code above to run your first store promotion.
          </p>
        </div>
      ) : (
        <ul className="mt-4 space-y-2.5">
          {(promos ?? []).map((promo) => {
            const expired = promo.ends_at ? new Date(promo.ends_at).getTime() <= Date.now() : false;
            const soldOut = promo.usage_limit !== null && promo.used_count >= promo.usage_limit;
            const now = Date.now();
            const scheduled = promo.starts_at ? new Date(promo.starts_at).getTime() > now : false;
            const live = promo.is_active && !expired && !soldOut && !scheduled;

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
                    </div>
                    <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-brand-700 dark:text-brand-300">
                      <Percent size={12} aria-hidden="true" />
                      {discountLabel(promo.discount_type, Number(promo.discount_value))}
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
                  <MerchantPromoActions
                    promoId={promo.id}
                    isActive={promo.is_active}
                    canEdit={promo.created_by === user.id}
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

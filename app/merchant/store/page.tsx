import { ShieldAlert } from "lucide-react";
import type { Metadata } from "next";

import PageHeader from "@/components/admin/PageHeader";
import MerchantStoreForm from "@/components/merchant/MerchantStoreForm";
import { requireMerchant } from "@/lib/auth/require-merchant";

export const metadata: Metadata = { title: "Merchant store profile · ZingoDelivery" };

export default async function MerchantStorePage() {
  const { supabase, user } = await requireMerchant();
  const { data: store, error } = await supabase
    .from("merchants")
    .select("*")
    .eq("owner_id", user.id)
    .maybeSingle();

  return (
    <div>
      <PageHeader
        eyebrow="Store operations"
        title="Store profile"
        description="This information appears on your storefront and helps riders collect orders."
      />

      {error && (
        <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          Store profile could not be loaded. Refresh to retry.
        </p>
      )}

      {store?.is_suspended && (
        <div role="alert" className="mb-4 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          <ShieldAlert size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <p>
            Your store is suspended. Profile changes are disabled until an admin
            reactivates it.
          </p>
        </div>
      )}

      {!store && !error && (
        <p role="status" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          Create your store profile below. An admin will review and approve it
          before customers can order.
        </p>
      )}

      {!store?.is_suspended && <MerchantStoreForm store={store ?? null} />}
    </div>
  );
}

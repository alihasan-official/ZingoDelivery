import type { Metadata } from "next";
import type { ReactNode } from "react";

import MerchantShell from "@/components/merchant/MerchantShell";
import { requireMerchant } from "@/lib/auth/require-merchant";

export const metadata: Metadata = {
  title: "Merchant · ZingoDelivery",
  description: "Manage your store, catalog, orders and payouts on ZingoDelivery.",
};

export default async function MerchantLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { supabase, user, profile } = await requireMerchant();
  const { data: store } = await supabase
    .from("merchants")
    .select("store_name")
    .eq("owner_id", user.id)
    .maybeSingle();

  const displayName = profile.full_name?.trim() || user.email || "Merchant";

  return (
    <MerchantShell
      merchantName={displayName}
      storeName={store?.store_name ?? null}
    >
      {children}
    </MerchantShell>
  );
}

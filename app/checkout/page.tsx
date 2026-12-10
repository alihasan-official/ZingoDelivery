import type { Metadata } from "next";

import CheckoutForm from "@/components/checkout/CheckoutForm";
import { requireUser } from "@/lib/auth/require-user";

export const metadata: Metadata = { title: "Checkout · ZingoDelivery" };

export default async function CheckoutPage() {
  const { supabase, profile } = await requireUser();

  const { data: zones } = await supabase
    .from("zones")
    .select("*")
    .eq("is_open", true)
    .order("min_order_amount", { ascending: true })
    .order("name", { ascending: true });

  return (
    <main className="min-h-[calc(100vh-3.5rem)] bg-slate-50 pb-16">
      <CheckoutForm
        zones={zones ?? []}
        defaults={{
          name: profile?.full_name ?? "",
          phone: profile?.phone ?? "",
          address: profile?.default_address ?? "",
          zoneId: profile?.default_zone_id ?? "",
        }}
      />
    </main>
  );
}

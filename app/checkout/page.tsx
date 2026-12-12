import type { Metadata } from "next";

import CheckoutForm from "@/components/checkout/CheckoutForm";
import { requireUser } from "@/lib/auth/require-user";
import type { UserAddressRow } from "@/types/database";

export const metadata: Metadata = { title: "Checkout · ZingoDelivery" };

export default async function CheckoutPage() {
  const { supabase, user, profile } = await requireUser();

  const [zonesResult, addressesResult] = await Promise.all([
    supabase
      .from("zones")
      .select("*")
      .eq("is_open", true)
      .order("min_order_amount", { ascending: true })
      .order("name", { ascending: true }),
    // Additive: empty until migration 011 is applied.
    supabase
      .from("user_addresses")
      .select("*")
      .eq("user_id", user.id)
      .order("is_default", { ascending: false })
      .order("created_at", { ascending: true }),
  ]);

  const savedAddresses: UserAddressRow[] = addressesResult.data ?? [];
  const preferred =
    savedAddresses.find((address) => address.is_default) ??
    savedAddresses[0] ??
    null;

  return (
    <main className="min-h-[calc(100dvh-4rem)] bg-canvas">
      <CheckoutForm
        zones={zonesResult.data ?? []}
        savedAddresses={savedAddresses}
        defaults={{
          name: preferred?.recipient_name ?? profile?.full_name ?? "",
          phone: preferred?.phone ?? profile?.phone ?? "",
          address: preferred?.address_text ?? profile?.default_address ?? "",
          zoneId: preferred?.zone_id ?? profile?.default_zone_id ?? "",
          point:
            preferred && preferred.lat !== null && preferred.lng !== null
              ? { lat: preferred.lat, lng: preferred.lng }
              : null,
        }}
      />
    </main>
  );
}

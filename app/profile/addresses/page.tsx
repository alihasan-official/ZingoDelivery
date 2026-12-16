import { ArrowLeft, MapPin, Pencil, Star } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import {
  createAddress,
  deleteAddress,
  setDefaultAddress,
  updateAddress,
} from "@/app/profile/addresses/actions";
import AddressCardActions from "@/components/profile/AddressCardActions";
import AddressForm from "@/components/profile/AddressForm";
import { requireUser } from "@/lib/auth/require-user";
import { formatNumber } from "@/lib/utils/format";

export const metadata: Metadata = {
  title: "Saved addresses · ZingoDelivery",
};

export default async function SavedAddressesPage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string }>;
}) {
  const { edit: editId } = await searchParams;
  const { supabase, user } = await requireUser();

  const [addressesResult, zonesResult] = await Promise.all([
    supabase
      .from("user_addresses")
      .select("*")
      .eq("user_id", user.id)
      .order("is_default", { ascending: false })
      .order("created_at", { ascending: true }),
    supabase
      .from("zones")
      .select("id, name")
      .eq("is_open", true)
      .order("name", { ascending: true }),
  ]);

  const addresses = addressesResult.data ?? [];
  const zones = zonesResult.data ?? [];
  const zoneName = new Map(zones.map((zone) => [zone.id, zone.name]));
  const editing =
    editId != null
      ? (addresses.find((address) => address.id === editId) ?? null)
      : null;

  return (
    <main className="min-h-[calc(100dvh-4rem)] bg-canvas pb-16">
      <div className="container-page max-w-3xl py-6 sm:py-8">
        <Link
          href="/profile"
          className="inline-flex min-h-11 items-center gap-1 text-xs font-bold text-muted transition hover:text-brand-700"
        >
          <ArrowLeft size={13} aria-hidden="true" />
          Profile
        </Link>

        <h1 className="title-1 mt-2 flex items-center gap-2 text-content">
          <MapPin size={22} className="text-brand-600" aria-hidden="true" />
          Saved addresses
        </h1>
        <p className="mt-1 text-sm text-muted">
          Home and work addresses fill checkout in one tap — pin included when
          saved.
        </p>

        {addressesResult.error ? (
          <div className="card mt-5 px-5 py-8 text-center">
            <p className="text-sm font-semibold text-content">
              Saved addresses are not available yet
            </p>
            <p className="mt-1 text-sm text-muted">
              They will appear here once the latest database update is applied.
            </p>
          </div>
        ) : (
          <>
            {addresses.length > 0 && (
              <ul className="mt-5 space-y-3">
                {addresses.map((address) => (
                  <li key={address.id} className="card p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-brand-50 px-2.5 py-1 text-[11px] font-black uppercase tracking-wide text-brand-700 ring-1 ring-inset ring-brand-200">
                        {address.label}
                      </span>
                      {address.is_default && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                          <Star size={11} aria-hidden="true" />
                          Default
                        </span>
                      )}
                      {address.lat !== null && address.lng !== null && (
                        <span className="rounded-full bg-surface-2 px-2.5 py-1 text-[11px] font-semibold text-muted ring-1 ring-inset ring-line">
                          Pin saved
                        </span>
                      )}
                    </div>

                    <p className="mt-2.5 text-sm font-bold text-content">
                      {address.recipient_name}
                      <span className="ml-2 font-medium text-muted">
                        {address.phone}
                      </span>
                    </p>
                    <p className="mt-0.5 text-sm text-muted">
                      {address.address_text}
                      {address.zone_id && zoneName.get(address.zone_id)
                        ? ` · ${zoneName.get(address.zone_id)}`
                        : ""}
                    </p>
                    {address.delivery_note && (
                      <p className="mt-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
                        Note: {address.delivery_note}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <Link
                        href={`/profile/addresses?edit=${address.id}`}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-bold text-muted shadow-sm transition hover:bg-surface-2"
                      >
                        <Pencil size={13} aria-hidden="true" />
                        Edit
                      </Link>
                      <AddressCardActions
                        addressId={address.id}
                        isDefault={address.is_default}
                        setDefaultAction={setDefaultAddress}
                        deleteAction={deleteAddress}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <section className="card mt-5 p-4 sm:p-5" aria-live="polite">
              <div className="mb-4 flex items-center justify-between gap-3">
                <h2 className="text-base font-black text-content">
                  {editing ? "Edit address" : "Add an address"}
                </h2>
                <span className="text-[11px] font-semibold text-subtle">
                  {formatNumber(addresses.length)} saved
                </span>
              </div>

              <AddressForm
                key={editing?.id ?? "new"}
                zones={zones}
                initial={editing}
                action={editing ? updateAddress : createAddress}
                submitLabel={editing ? "Save changes" : "Save address"}
              />

              {editing && (
                <Link
                  href="/profile/addresses"
                  className="mt-3 inline-flex min-h-11 items-center text-xs font-bold text-brand-700 hover:text-brand-800"
                >
                  Cancel editing
                </Link>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}

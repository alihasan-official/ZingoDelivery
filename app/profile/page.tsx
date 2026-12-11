import { ArrowRight, ClipboardList, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import FormFeedback from "@/components/admin/FormFeedback";
import LogoutButton from "@/components/LogoutButton";
import ProfileForm from "@/components/profile/ProfileForm";
import { requireUser } from "@/lib/auth/require-user";

export const metadata: Metadata = { title: "Profile · ZingoDelivery" };

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  const { saved } = await searchParams;
  const { supabase, user, profile } = await requireUser();

  if (!profile) {
    redirect("/login");
  }

  const { data: zones } = await supabase
    .from("zones")
    .select("id, name")
    .eq("is_open", true)
    .order("name", { ascending: true });

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-6 pb-16">
      <div className="mb-5">
        <h1 className="text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
          Profile
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          These details prefill your checkout. Customers never see sourcing
          data.
        </p>
      </div>

      {saved === "1" && (
        <FormFeedback error={null} success="Profile saved." />
      )}

      <ProfileForm
        email={user.email ?? ""}
        defaults={{
          fullName: profile.full_name ?? "",
          phone: profile.phone ?? "",
          address: profile.default_address ?? "",
          zoneId: profile.default_zone_id ?? "",
        }}
        zones={zones ?? []}
      />

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Link
          href="/orders"
          className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-brand-300 hover:text-brand-700"
        >
          <ClipboardList
            size={19}
            className="text-brand-600"
            aria-hidden="true"
          />
          My orders
          <ArrowRight size={15} className="ml-auto" aria-hidden="true" />
        </Link>

        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600 shadow-sm">
          <ShieldCheck
            size={19}
            className="text-emerald-600"
            aria-hidden="true"
          />
          <span>
            Account role:{" "}
            <strong className="capitalize text-slate-900">{profile.role}</strong>
          </span>
        </div>
      </div>

      <div className="mt-4">
        <LogoutButton />
      </div>
    </main>
  );
}

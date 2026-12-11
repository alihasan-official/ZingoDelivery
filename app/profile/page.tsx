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
    <main className="min-h-[calc(100dvh-4rem)] bg-canvas pb-16">
      <div className="container-page max-w-3xl py-7 sm:py-10">
        <div className="mb-6">
          <p className="eyebrow">Account</p>
          <h1 className="title-1 mt-1.5 text-content">Profile</h1>
          <p className="mt-1.5 text-sm text-muted">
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
            className="card card-hover flex items-center gap-3 p-4 text-sm font-bold text-content"
          >
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300">
              <ClipboardList size={19} aria-hidden="true" />
            </span>
            <span className="min-w-0">
              My orders
              <span className="block text-[11px] font-medium text-subtle">
                Track deliveries and receipts
              </span>
            </span>
            <ArrowRight size={15} className="ml-auto" aria-hidden="true" />
          </Link>

          <div className="card flex items-center gap-3 p-4 text-sm text-muted">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300">
              <ShieldCheck size={19} aria-hidden="true" />
            </span>
            <span>
              Account role:{" "}
              <strong className="capitalize text-content">
                {profile.role}
              </strong>
            </span>
          </div>
        </div>

        <div className="mt-4">
          <LogoutButton />
        </div>
      </div>
    </main>
  );
}

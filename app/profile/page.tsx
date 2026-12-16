import {
  ArrowRight,
  Bell,
  ClipboardList,
  Heart,
  LifeBuoy,
  MapPin,
  ShieldCheck,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import FormFeedback from "@/components/admin/FormFeedback";
import LogoutButton from "@/components/LogoutButton";
import ChangePasswordForm from "@/components/profile/ChangePasswordForm";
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

  const displayName = profile.full_name?.trim() || user.email || "Zingo customer";
  const initials =
    displayName
      .split(/\s+/)
      .map((part) => part[0])
      .slice(0, 2)
      .join("")
      .toUpperCase() || "Z";

  return (
    <main className="min-h-[calc(100dvh-4rem)] bg-canvas pb-16">
      <div className="container-page max-w-3xl py-7 sm:py-10">
        <div className="mb-6 flex items-center gap-3.5">
          <span
            aria-hidden="true"
            className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-3xl bg-gradient-to-br from-brand-500 to-brand-700 text-lg font-black text-white shadow-glow"
          >
            {initials}
          </span>
          <div className="min-w-0">
            <p className="eyebrow">Account</p>
            <h1 className="title-1 mt-1 truncate text-content">
              {displayName}
            </h1>
            <p className="mt-0.5 truncate text-sm text-muted">{user.email}</p>
          </div>
          <span className="badge ml-auto hidden shrink-0 border border-line bg-surface text-muted shadow-sm sm:inline-flex">
            <ShieldCheck size={12} aria-hidden="true" />
            <span className="capitalize">{profile.role}</span>
          </span>
        </div>

        {saved === "1" && (
          <div className="mb-4">
            <FormFeedback error={null} success="Profile saved." />
          </div>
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

        <div className="mt-4">
          <ChangePasswordForm email={user.email ?? ""} />
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Link
            href="/orders"
            className="card card-hover flex items-center gap-3 p-4 text-sm font-bold text-content"
          >
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300">
              <ClipboardList size={19} aria-hidden="true" />
            </span>
            <span className="min-w-0">
              My orders
              <span className="block text-[11px] font-medium text-subtle">
                Track deliveries and receipts
              </span>
            </span>
            <ArrowRight size={15} className="ml-auto shrink-0" aria-hidden="true" />
          </Link>

          <Link
            href="/profile/addresses"
            className="card card-hover flex items-center gap-3 p-4 text-sm font-bold text-content"
          >
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300">
              <MapPin size={19} aria-hidden="true" />
            </span>
            <span className="min-w-0">
              Saved addresses
              <span className="block text-[11px] font-medium text-subtle">
                Home &amp; work addresses for one-tap checkout
              </span>
            </span>
            <ArrowRight size={15} className="ml-auto shrink-0" aria-hidden="true" />
          </Link>

          <Link
            href="/favorites"
            className="card card-hover flex items-center gap-3 p-4 text-sm font-bold text-content"
          >
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300">
              <Heart size={19} aria-hidden="true" />
            </span>
            <span className="min-w-0">
              Saved items
              <span className="block text-[11px] font-medium text-subtle">
                Products you hearted for later
              </span>
            </span>
            <ArrowRight size={15} className="ml-auto shrink-0" aria-hidden="true" />
          </Link>

          <Link
            href="/notifications"
            className="card card-hover flex items-center gap-3 p-4 text-sm font-bold text-content"
          >
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300">
              <Bell size={19} aria-hidden="true" />
            </span>
            <span className="min-w-0">
              Notifications
              <span className="block text-[11px] font-medium text-subtle">
                Order updates and support replies
              </span>
            </span>
            <ArrowRight size={15} className="ml-auto shrink-0" aria-hidden="true" />
          </Link>

          <Link
            href="/support"
            className="card card-hover flex items-center gap-3 p-4 text-sm font-bold text-content"
          >
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300">
              <LifeBuoy size={19} aria-hidden="true" />
            </span>
            <span className="min-w-0">
              Support
              <span className="block text-[11px] font-medium text-subtle">
                Help with any order, in-app
              </span>
            </span>
            <ArrowRight size={15} className="ml-auto shrink-0" aria-hidden="true" />
          </Link>

          <div className="card flex items-center gap-3 p-4 text-sm text-muted">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300">
              <ShieldCheck size={19} aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-[11px] font-medium text-subtle">
                Account type
              </span>
              <strong className="block capitalize text-content">
                {profile.role} account
              </strong>
            </span>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between gap-3 border-t border-line pt-4">
          <p className="text-[11px] leading-relaxed text-subtle">
            Your profile details stay with your account across visits.
          </p>
          <LogoutButton />
        </div>
      </div>
    </main>
  );
}

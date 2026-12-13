import {
  ArrowRight,
  Bike,
  CalendarDays,
  ChevronRight,
  LifeBuoy,
  Medal,
  Phone,
  Settings,
  Star,
  Truck,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import AvailabilityToggle from "@/components/rider/AvailabilityToggle";
import RiderLogoutButton from "@/components/rider/RiderLogoutButton";
import { requireRider } from "@/lib/auth/require-rider";
import { formatDhakaDate, formatNumber } from "@/lib/utils/format";
import type { Json } from "@/types/database";

export const metadata: Metadata = { title: "Profile · Zingo Rider" };

type Tier = { min: number; label: string };

const TIERS: Tier[] = [
  { min: 0, label: "Getting started" },
  { min: 10, label: "Rising Rider" },
  { min: 50, label: "Pro Rider" },
  { min: 200, label: "Elite Rider" },
];

function isObject(
  value: Json | undefined,
): value is { [key: string]: Json | undefined } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function tierFor(totalDeliveries: number): {
  label: string;
  nextLabel: string | null;
  progress: number;
  remaining: number | null;
} {
  let current: Tier = TIERS[0]!;
  let next: Tier | null = null;

  for (let i = 0; i < TIERS.length; i += 1) {
    const tier = TIERS[i]!;
    if (totalDeliveries >= tier.min) {
      current = tier;
      next = TIERS[i + 1] ?? null;
    }
  }

  if (!next) {
    return { label: current.label, nextLabel: null, progress: 1, remaining: null };
  }

  const span = next.min - current.min;
  const progress = Math.min(
    1,
    Math.max(0, (totalDeliveries - current.min) / span),
  );

  return {
    label: current.label,
    nextLabel: next.label,
    progress,
    remaining: next.min - totalDeliveries,
  };
}

function initialsFor(name: string | null): string {
  if (!name) {
    return "R";
  }
  return (
    name
      .trim()
      .split(/\s+/)
      .map((part) => part[0])
      .slice(0, 2)
      .join("")
      .toUpperCase() || "R"
  );
}

export default async function RiderProfilePage() {
  const { supabase, user, profile } = await requireRider();

  const { data: statsData } = await supabase.rpc("get_rider_stats");
  const stats = isObject((statsData ?? undefined) as Json | undefined)
    ? ((statsData ?? undefined) as { [key: string]: Json | undefined })
    : null;

  const ratingRaw = stats?.rating_avg;
  const ratingAvg =
    typeof ratingRaw === "number" && Number.isFinite(ratingRaw)
      ? ratingRaw
      : null;
  const ratingCount =
    typeof stats?.rating_count === "number" ? Math.round(stats.rating_count) : 0;
  const totalDeliveries =
    typeof stats?.total_deliveries === "number"
      ? Math.max(0, Math.round(stats.total_deliveries))
      : 0;

  const displayName = profile.full_name?.trim() || user.email || "Zingo rider";
  const tier = tierFor(totalDeliveries);

  const menu = [
    {
      href: "/rider?tab=active",
      icon: Truck,
      label: "My active delivery",
      hint: "Pickup stops, route and COD",
    },
    {
      href: "/rider/earnings",
      icon: Wallet,
      label: "Earnings & cash",
      hint: "Payouts and COD deposits",
    },
    {
      href: "/rider/settings",
      icon: Settings,
      label: "Settings",
      hint: "Alerts, location and theme",
    },
    {
      href: "/support",
      icon: LifeBuoy,
      label: "Help & support",
      hint: "Message the Zingo team",
    },
  ];

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pt-4">
      <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-brand-950 via-brand-900 to-brand-700 p-4 text-white shadow-glow sm:p-5">
        <div className="flex items-start gap-3.5">
          <span
            aria-hidden="true"
            className="inline-flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-white/15 text-xl font-black ring-2 ring-inset ring-white/30"
          >
            {initialsFor(profile.full_name)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-brand-200">
              Rider profile
            </p>
            <h1 className="mt-0.5 truncate text-xl font-black tracking-tight">
              {displayName}
            </h1>
            <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-brand-100">
              <Phone size={12} aria-hidden="true" />
              {profile.phone || user.email || "No phone on file"}
            </p>
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-black uppercase tracking-wide ring-1 ring-inset ring-white/20">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  profile.is_available !== false ? "bg-emerald-300" : "bg-brand-200/70"
                }`}
                aria-hidden="true"
              />
              {profile.is_available !== false ? "Online now" : "Offline now"}
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-2xl bg-white/10 p-3.5 ring-1 ring-inset ring-white/15">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-sm font-black">
              <Medal size={15} aria-hidden="true" className="text-amber-300" />
              {tier.label}
            </p>
            <p className="text-[11px] text-brand-100">
              {formatNumber(totalDeliveries)} lifetime deliveries
            </p>
          </div>
          <div
            className="mt-2.5 h-2 overflow-hidden rounded-full bg-black/25"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(tier.progress * 100)}
            aria-label={`Progress to ${tier.nextLabel ?? "top level"}`}
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-300 to-amber-400"
              style={{ width: `${Math.max(tier.progress * 100, totalDeliveries > 0 ? 4 : 0)}%` }}
            />
          </div>
          <p className="mt-1.5 text-[11px] text-brand-100">
            {tier.nextLabel && tier.remaining !== null
              ? `${formatNumber(tier.remaining)} more deliveries to become ${tier.nextLabel}`
              : "Top rider level reached — keep it up."}
          </p>
        </div>
      </section>

      <div className="mt-3 grid grid-cols-3 gap-2">
        <div className="rounded-2xl border border-line bg-surface p-3 shadow-sm">
          <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-muted">
            <Bike size={11} aria-hidden="true" />
            Deliveries
          </p>
          <p className="mt-1 text-lg font-black tracking-tight text-content">
            {formatNumber(totalDeliveries)}
          </p>
          <p className="text-[10px] text-subtle">Lifetime</p>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-3 shadow-sm">
          <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-muted">
            <Star size={11} aria-hidden="true" className="fill-amber-400 text-amber-400" />
            Rating
          </p>
          <p className="mt-1 text-lg font-black tracking-tight text-content">
            {ratingAvg === null ? "—" : ratingAvg.toFixed(1)}
            {ratingAvg !== null && (
              <span className="ml-0.5 text-xs font-bold text-subtle">/5</span>
            )}
          </p>
          <p className="text-[10px] text-subtle">
            {ratingCount > 0
              ? `${formatNumber(ratingCount)} ratings`
              : "No ratings yet"}
          </p>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-3 shadow-sm">
          <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-muted">
            <CalendarDays size={11} aria-hidden="true" />
            Member
          </p>
          <p className="mt-1 text-lg font-black tracking-tight text-content">
            {formatDhakaDate(profile.created_at)}
          </p>
          <p className="text-[10px] text-subtle">Joined Zingo</p>
        </div>
      </div>

      <div className="mt-4">
        <AvailabilityToggle available={profile.is_available !== false} />
      </div>

      <nav
        aria-label="Rider profile menu"
        className="mt-4 overflow-hidden rounded-3xl border border-line bg-surface shadow-soft"
      >
        <ul className="divide-y divide-line">
          {menu.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="flex min-h-14 items-center gap-3 px-4 py-3 transition hover:bg-surface-2"
                >
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300">
                    <Icon size={18} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold text-content">
                      {item.label}
                    </span>
                    <span className="block truncate text-[11px] text-muted">
                      {item.hint}
                    </span>
                  </span>
                  <ChevronRight size={16} className="shrink-0 text-subtle" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
          <li>
            <Link
              href="/profile"
              className="flex min-h-14 items-center gap-3 px-4 py-3 transition hover:bg-surface-2"
            >
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-surface-2 text-muted">
                <ArrowRight size={18} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-content">
                  Account details
                </span>
                <span className="block truncate text-[11px] text-muted">
                  Name, phone and addresses
                </span>
              </span>
              <ChevronRight size={16} className="shrink-0 text-subtle" aria-hidden="true" />
            </Link>
          </li>
        </ul>
      </nav>

      <div className="mt-4">
        <RiderLogoutButton />
      </div>

      <p className="mt-3 text-center text-[11px] text-subtle">
        Only you can see your rider details. Location is shared live only
        during an active delivery.
      </p>
    </main>
  );
}

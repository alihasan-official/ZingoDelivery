"use client";

import {
  Bell,
  Bike,
  Home,
  Settings,
  UserRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, type ReactNode } from "react";

import RiderOnlineClock from "@/components/rider/RiderOnlineClock";

type NavItem = {
  key: string;
  href: string;
  label: string;
  icon: LucideIcon;
  match: (pathname: string, tab: string | null) => boolean;
};

const NAV_ITEMS: NavItem[] = [
  {
    key: "home",
    href: "/rider",
    label: "Home",
    icon: Home,
    match: (pathname, tab) => pathname === "/rider" && tab !== "active",
  },
  {
    key: "earnings",
    href: "/rider/earnings",
    label: "Earnings",
    icon: Wallet,
    match: (pathname) => pathname.startsWith("/rider/earnings"),
  },
  {
    key: "profile",
    href: "/rider/profile",
    label: "Profile",
    icon: UserRound,
    match: (pathname) => pathname.startsWith("/rider/profile"),
  },
  {
    key: "settings",
    href: "/rider/settings",
    label: "Settings",
    icon: Settings,
    match: (pathname) => pathname.startsWith("/rider/settings"),
  },
];

function BottomNavInner() {
  const pathname = usePathname() ?? "";
  const searchParams = useSearchParams();
  const tab = searchParams.get("tab");

  if (pathname.startsWith("/rider/orders/")) {
    return null;
  }

  const centerActive =
    pathname.startsWith("/rider/orders") ||
    (pathname === "/rider" && tab === "active");

  const left = NAV_ITEMS.slice(0, 2);
  const right = NAV_ITEMS.slice(2);

  const renderItem = (item: NavItem) => {
    const active = item.match(pathname, tab);
    const Icon = item.icon;

    return (
      <Link
        key={item.key}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={`flex min-h-11 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-bold transition ${
          active
            ? "text-brand-700 dark:text-brand-300"
            : "text-subtle hover:text-content"
        }`}
      >
        <span
          className={`inline-flex h-8 w-8 items-center justify-center rounded-xl transition ${
            active
              ? "bg-brand-50 dark:bg-brand-950/60"
              : "bg-transparent"
          }`}
        >
          <Icon size={19} aria-hidden="true" />
        </span>
        {item.label}
      </Link>
    );
  };

  return (
    <nav
      aria-label="Rider navigation"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-surface/95 shadow-[0_-10px_34px_rgba(6,40,26,0.12)] backdrop-blur-xl supports-[backdrop-filter]:bg-surface/85"
    >
      <div className="safe-bottom mx-auto w-full max-w-3xl px-2">
        <div className="grid grid-cols-5 items-end">
          {left.map(renderItem)}
          <Link
            href="/rider?tab=active"
            aria-label="Active delivery"
            aria-current={centerActive ? "page" : undefined}
            className="group flex flex-col items-center justify-end gap-1 pb-1 text-[10px] font-bold"
          >
            <span
              className={`-mt-7 inline-flex h-14 w-14 items-center justify-center rounded-full border-4 border-canvas text-white shadow-glow transition group-active:scale-95 ${
                centerActive
                  ? "bg-gradient-to-br from-brand-600 to-brand-800"
                  : "bg-gradient-to-br from-brand-700 to-brand-900"
              }`}
            >
              <Bike size={25} aria-hidden="true" />
            </span>
            <span
              className={
                centerActive
                  ? "text-brand-700 dark:text-brand-300"
                  : "text-subtle"
              }
            >
              Deliver
            </span>
          </Link>
          {right.map(renderItem)}
        </div>
      </div>
    </nav>
  );
}

function BottomNavFallback() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-x-0 bottom-0 z-50 h-[4.75rem] border-t border-line bg-surface/95 backdrop-blur-xl"
    />
  );
}

export default function RiderShell({
  initials,
  isAvailable,
  unreadCount,
  children,
}: {
  initials: string;
  isAvailable: boolean;
  unreadCount: number;
  children: ReactNode;
}) {
  return (
    <div className="min-h-[100dvh] bg-canvas">
      <RiderOnlineClock active={isAvailable} />

      <header className="safe-top sticky top-0 z-50 bg-gradient-to-br from-brand-950 via-brand-900 to-brand-800 text-white shadow-[0_14px_36px_-22px_rgba(6,78,59,0.9)]">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <Link href="/rider" className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-inset ring-white/20">
              <Bike size={22} aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-[10px] font-black uppercase tracking-[0.24em] text-brand-200">
                Zingo
              </span>
              <span className="block text-base font-black leading-tight tracking-tight">
                Rider
              </span>
            </span>
          </Link>

          <div className="flex items-center gap-1.5">
            <span
              className={`hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wide ring-1 ring-inset sm:inline-flex ${
                isAvailable
                  ? "bg-emerald-400/15 text-emerald-200 ring-emerald-300/30"
                  : "bg-white/10 text-brand-100 ring-white/20"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isAvailable ? "bg-emerald-300" : "bg-brand-200/60"
                }`}
                aria-hidden="true"
              />
              {isAvailable ? "Online" : "Offline"}
            </span>

            <Link
              href="/notifications"
              aria-label={
                unreadCount > 0
                  ? `Notifications, ${unreadCount} unread`
                  : "Notifications"
              }
              className="relative inline-flex h-10 w-10 items-center justify-center rounded-full text-white transition hover:bg-white/10 active:scale-95"
            >
              <Bell size={19} aria-hidden="true" />
              {unreadCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute right-1 top-1 inline-flex min-h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 text-[9px] font-black text-brand-950"
                >
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </Link>

            <Link
              href="/rider/profile"
              aria-label="Rider profile"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-xs font-black text-white ring-1 ring-inset ring-white/25 transition hover:bg-white/20 active:scale-95"
            >
              {initials || <UserRound size={18} aria-hidden="true" />}
            </Link>
          </div>
        </div>
      </header>

      <div className="pb-28">{children}</div>

      <Suspense fallback={<BottomNavFallback />}>
        <BottomNavInner />
      </Suspense>
    </div>
  );
}

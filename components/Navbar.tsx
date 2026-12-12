import {
  Bell,
  Bike,
  LayoutDashboard,
  ReceiptText,
  Sprout,
  Store,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";

import { createClient } from "@/lib/supabase/server";
import type { UserRole } from "@/types/database";

import CartBadge from "./CartBadge";
import LogoutButton from "./LogoutButton";
import ThemeToggle from "./ThemeToggle";

function NavLink({
  href,
  label,
  icon: Icon,
  className = "",
}: {
  href: string;
  label: string;
  icon: LucideIcon;
  className?: string;
}) {
  return (
    <Link
      href={href}
      aria-label={label}
      title={label}
      className={`nav-link ${className}`}
    >
      <Icon size={16} aria-hidden="true" />
      <span className="hidden lg:inline">{label}</span>
    </Link>
  );
}

export default async function Navbar() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let role: UserRole | null = null;
  let isActive = false;
  let unreadCount = 0;

  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role, is_active")
      .eq("id", user.id)
      .maybeSingle();

    role = profile?.role ?? "customer";
    isActive = profile?.is_active ?? false;

    const { count } = await supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("is_read", false);

    unreadCount = count ?? 0;
  }

  return (
    <header className="glass-nav safe-top sticky top-0 z-50">
      <div className="w-full max-w-screen-md mx-auto flex items-center justify-between px-4 h-16">
        <Link
          href="/"
          className="group flex shrink-0 items-center gap-2 sm:gap-2.5"
          aria-label="ZingoDelivery home"
        >
          <span className="icon-tile h-9 w-9 rounded-2xl transition duration-300 group-hover:scale-105 sm:h-10 sm:w-10">
            <Sprout size={18} aria-hidden="true" />
          </span>
          <span className="hidden flex-col leading-none min-[380px]:flex">
            <span className="font-display text-base font-extrabold tracking-tight text-content sm:text-lg">
              Zingo
              <span className="text-brand-600 dark:text-brand-400">
                Delivery
              </span>
            </span>
            <span className="mt-1 hidden text-[9px] font-bold uppercase tracking-[0.24em] text-subtle sm:block">
              Fresh groceries
            </span>
          </span>
        </Link>

        <nav className="ml-auto flex items-center gap-2 sm:gap-1.5">
          <div className="hidden items-center gap-0.5 md:flex">
            <NavLink href="/" label="Shop" icon={Store} />
            <NavLink href="/orders" label="My orders" icon={ReceiptText} />

            {role === "admin" && isActive && (
              <NavLink href="/admin" label="Admin" icon={LayoutDashboard} />
            )}

            {role === "rider" && isActive && (
              <NavLink href="/rider" label="Rider" icon={Bike} />
            )}
          </div>

          <Link
            href="/orders"
            aria-label="My orders and tracking"
            title="My orders"
            className="hit-area inline-flex h-10 w-10 items-center justify-center rounded-full bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-200 transition hover:bg-brand-100 hover:text-brand-800 md:hidden dark:bg-brand-950/50 dark:text-brand-300 dark:ring-brand-900 dark:hover:bg-brand-950"
          >
            <ReceiptText size={16} aria-hidden="true" />
          </Link>

          {user && (
            <Link
              href="/notifications"
              aria-label={
                unreadCount > 0
                  ? `Notifications, ${unreadCount} unread`
                  : "Notifications"
              }
              title="Notifications"
              className="hit-area relative inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface text-muted shadow-sm transition hover:border-brand-300 hover:text-brand-700 dark:hover:border-brand-700 dark:hover:text-brand-300"
            >
              <Bell size={16} aria-hidden="true" />
              {unreadCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -right-0.5 -top-0.5 inline-flex min-h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-black text-white"
                >
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </Link>
          )}

          <CartBadge />
          <ThemeToggle />

          {user ? (
            <>
              <Link
                href="/profile"
                aria-label="Profile"
                title="Profile"
                className="hit-area inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface text-muted shadow-sm transition hover:border-brand-300 hover:text-brand-700 dark:hover:border-brand-700 dark:hover:text-brand-300"
              >
                <UserRound size={16} aria-hidden="true" />
              </Link>
              <span className="hidden sm:inline-flex">
                <LogoutButton />
              </span>
            </>
          ) : (
            <>
              <Link
                href="/login"
                aria-label="Log in"
                title="Log in"
                className="hit-area inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface text-muted shadow-sm transition hover:border-brand-300 hover:text-brand-700 dark:hover:border-brand-700 dark:hover:text-brand-300 sm:hidden"
              >
                <UserRound size={16} aria-hidden="true" />
              </Link>
              <Link
                href="/login"
                className="btn btn-sm btn-primary ml-0.5 hidden px-4 sm:inline-flex"
              >
                Log in
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}

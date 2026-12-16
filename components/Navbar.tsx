import {
  Bell,
  Bike,
  Heart,
  LayoutDashboard,
  LifeBuoy,
  ReceiptText,
  Store,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";

import { createClient } from "@/lib/supabase/server";
import type { UserRole } from "@/types/database";

import { BrandWordmark } from "@/components/brand/BrandLogo";

import CartBadge from "./CartBadge";
import LogoutButton from "./LogoutButton";
import ThemeToggle from "./ThemeToggle";

const iconButtonClass =
  "hit-area inline-flex h-10 w-10 items-center justify-center rounded-full text-content transition hover:bg-surface-2 active:scale-95";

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
    const [{ data: profile }, { count }] = await Promise.all([
      supabase
        .from("profiles")
        .select("role, is_active")
        .eq("id", user.id)
        .maybeSingle(),
      supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .eq("is_read", false),
    ]);

    role = profile?.role ?? "customer";
    isActive = profile?.is_active ?? false;
    unreadCount = count ?? 0;
  }

  return (
    <header className="glass-nav safe-top sticky top-0 z-50">
      <div className="container-page flex h-16 items-center justify-between gap-2">
        <Link
          href="/"
          className="group flex shrink-0 items-center"
          aria-label="ZingoDelivery home"
        >
          <BrandWordmark className="transition duration-300 group-hover:scale-[1.02]" />
        </Link>

        <nav className="ml-auto flex items-center gap-0.5 sm:gap-1">
          <div className="hidden items-center gap-0.5 md:flex">
            <NavLink href="/" label="Shop" icon={Store} />
            <NavLink href="/orders" label="My orders" icon={ReceiptText} />
            {user && (
              <NavLink href="/favorites" label="Saved" icon={Heart} />
            )}
            {user && (
              <NavLink href="/support" label="Help" icon={LifeBuoy} />
            )}

            {role === "admin" && isActive && (
              <NavLink href="/admin" label="Admin" icon={LayoutDashboard} />
            )}

            {role === "rider" && isActive && (
              <NavLink href="/rider" label="Rider" icon={Bike} />
            )}

            {role === "merchant" && isActive && (
              <NavLink href="/merchant" label="Merchant" icon={Store} />
            )}

            {role === "support" && isActive && (
              <NavLink href="/support-desk" label="Support desk" icon={LifeBuoy} />
            )}
          </div>

          <Link
            href="/orders"
            aria-label="My orders and tracking"
            title="My orders"
            className={`${iconButtonClass} md:hidden`}
          >
            <ReceiptText size={19} aria-hidden="true" />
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
              className={`${iconButtonClass} relative`}
            >
              <Bell size={19} aria-hidden="true" />
              {unreadCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute right-1.5 top-1.5 inline-flex min-h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-black text-white"
                >
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </Link>
          )}

          <ThemeToggle />

          {user ? (
            <>
              <Link
                href="/profile"
                aria-label="Profile"
                title="Profile"
                className={iconButtonClass}
              >
                <UserRound size={19} aria-hidden="true" />
              </Link>
              <span className="hidden sm:inline-flex">
                <LogoutButton />
              </span>
            </>
          ) : (
            <Link
              href="/login"
              aria-label="Log in"
              title="Log in"
              className={`${iconButtonClass} sm:hidden`}
            >
              <UserRound size={19} aria-hidden="true" />
            </Link>
          )}

          <CartBadge />

          {!user && (
            <Link
              href="/login"
              className="btn btn-sm btn-primary ml-0.5 hidden px-4 sm:inline-flex"
            >
              Log in
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}

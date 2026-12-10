import {
  Bike,
  LayoutDashboard,
  Package,
  ShoppingCart,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";

import { createClient } from "@/lib/supabase/server";
import type { UserRole } from "@/types/database";

import LogoutButton from "./LogoutButton";

function NavLink({
  href,
  label,
  icon: Icon,
}: {
  href: string;
  label: string;
  icon: LucideIcon;
}) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
    >
      <Icon size={16} aria-hidden="true" />
      <span className="hidden sm:inline">{label}</span>
    </Link>
  );
}

function CartPlaceholder() {
  return (
    <span
      aria-label="Cart, 0 items, coming soon"
      title="Cart coming soon"
      className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600"
    >
      <ShoppingCart size={18} aria-hidden="true" />
      <span className="absolute right-0 top-0 inline-flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-brand-600 px-1 text-[10px] font-bold leading-none text-white">
        0
      </span>
    </span>
  );
}

export default async function Navbar() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let role: UserRole | null = null;
  let displayName: string | null = null;

  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name, role")
      .eq("id", user.id)
      .maybeSingle();

    role = profile?.role ?? "customer";
    displayName = profile?.full_name?.trim() || user.email || null;
  }

  return (
    <header className="sticky top-0 z-50 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-2 px-4">
        <Link href="/" className="flex shrink-0 items-center gap-2">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
            <Bike size={18} aria-hidden="true" />
          </span>
          <span className="text-base font-black tracking-tight text-slate-900">
            Zingo
            <span className="hidden text-brand-600 sm:inline">Delivery</span>
          </span>
        </Link>

        <nav className="ml-auto flex items-center gap-0.5 sm:gap-1">
          {role === "admin" && (
            <NavLink
              href="/admin"
              label="Dashboard"
              icon={LayoutDashboard}
            />
          )}

          {role === "rider" && (
            <NavLink href="/rider" label="Deliveries" icon={Bike} />
          )}

          {user && role === "customer" && (
            <NavLink href="/orders" label="Orders" icon={Package} />
          )}

          {user && (
            <NavLink href="/profile" label="Profile" icon={UserRound} />
          )}

          <CartPlaceholder />

          {displayName && (
            <span className="hidden max-w-[10rem] truncate text-xs font-medium text-slate-500 lg:block">
              {displayName}
            </span>
          )}

          {user ? (
            <LogoutButton />
          ) : (
            <>
              <Link
                href="/register"
                className="hidden rounded-lg px-2.5 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 sm:inline-flex"
              >
                Register
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700"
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

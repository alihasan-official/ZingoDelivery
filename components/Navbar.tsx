import {
  Bike,
  LayoutDashboard,
  MapPin,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";

import { createClient } from "@/lib/supabase/server";
import type { UserRole } from "@/types/database";

import CartBadge from "./CartBadge";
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
      className="inline-flex items-center gap-1.5 rounded-lg px-2 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
    >
      <Icon size={16} aria-hidden="true" />
      <span className="hidden sm:inline">{label}</span>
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

  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role, is_active")
      .eq("id", user.id)
      .maybeSingle();

    role = profile?.role ?? "customer";
    isActive = profile?.is_active ?? false;
  }

  return (
    <header className="sticky top-0 z-50 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-2 px-3 sm:px-4">
        <Link href="/" className="flex shrink-0 items-center gap-2">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
            <Bike size={18} aria-hidden="true" />
          </span>
          <span className="text-base font-black tracking-tight text-slate-900">
            Zingo
            <span className="hidden text-brand-600 sm:inline">Delivery</span>
          </span>
        </Link>

        <nav className="ml-auto flex items-center gap-1">
          {role === "admin" && isActive && (
            <NavLink href="/admin" label="Admin" icon={LayoutDashboard} />
          )}

          {role === "rider" && isActive && (
            <NavLink href="/rider" label="Rider" icon={Bike} />
          )}

          <Link
            href="/orders"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-brand-50 px-3 py-2 text-xs font-bold text-brand-700 ring-1 ring-inset ring-brand-200 transition hover:bg-brand-100 hover:text-brand-800 sm:text-sm"
          >
            <MapPin size={15} aria-hidden="true" />
            Track Order
          </Link>

          <CartBadge />

          {user ? (
            <>
              <Link
                href="/profile"
                aria-label="Profile"
                title="Profile"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
              >
                <UserRound size={18} aria-hidden="true" />
              </Link>
              <span className="hidden sm:inline-flex">
                <LogoutButton />
              </span>
            </>
          ) : (
            <Link
              href="/login"
              className="inline-flex items-center rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800"
            >
              Log in
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}

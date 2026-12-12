"use client";

import {
  BarChart3,
  Bike,
  ClipboardList,
  LayoutDashboard,
  LifeBuoy,
  MapPin,
  Menu,
  Package,
  RotateCcw,
  Store,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import BrandLogo, { BrandPill } from "@/components/brand/BrandLogo";
import { useEffect, useState, type ReactNode } from "react";

const NAV_ITEMS = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/orders", label: "Orders", icon: ClipboardList },
  { href: "/admin/products", label: "Products", icon: Package },
  { href: "/admin/suppliers", label: "Suppliers", icon: Store },
  { href: "/admin/zones", label: "Zones", icon: MapPin },
  { href: "/admin/riders", label: "Riders", icon: Bike },
  { href: "/admin/cod", label: "COD desk", icon: Wallet },
  { href: "/admin/returns", label: "Returns", icon: RotateCcw },
  { href: "/admin/support", label: "Support", icon: LifeBuoy },
  { href: "/admin/reports", label: "Reports", icon: BarChart3 },
] as const;

function isActive(pathname: string, href: string): boolean {
  return href === "/admin"
    ? pathname === "/admin"
    : pathname === href || pathname.startsWith(`${href}/`);
}

function NavItems({ pathname }: { pathname: string }) {
  return (
    <nav className="space-y-1" aria-label="Admin sections">
      {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href);

        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold transition ${
              active
                ? "bg-brand-50 text-brand-700"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <Icon size={17} aria-hidden="true" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export default function AdminShell({
  adminName,
  children,
}: {
  adminName: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!drawerOpen) {
      return;
    }

    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previous;
    };
  }, [drawerOpen]);

  return (
    <div className="mx-auto flex w-full max-w-7xl gap-6 px-4 py-6">
      <aside className="sticky top-20 hidden h-[calc(100vh-6rem)] w-60 shrink-0 flex-col rounded-2xl border border-slate-200 bg-white p-3 shadow-sm md:flex">
        <div className="px-2 pb-3">
          <Link href="/admin" className="inline-flex" aria-label="Zingo admin home">
            <BrandPill>
              <BrandLogo imgClassName="h-9" />
            </BrandPill>
          </Link>
          <p className="mt-2 text-[10px] font-black uppercase tracking-[0.18em] text-brand-600">
            Admin panel
          </p>
          <p className="mt-1 truncate text-xs text-slate-500">{adminName}</p>
        </div>

        <NavItems pathname={pathname} />

        <div className="mt-auto border-t border-slate-100 pt-3">
          <Link
            href="/"
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <Store size={17} aria-hidden="true" />
            View storefront
          </Link>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <div className="mb-4 flex items-center justify-between gap-3 md:hidden">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm"
          >
            <Menu size={18} aria-hidden="true" />
            Menu
          </button>
          <Link href="/admin" className="inline-flex shrink-0" aria-label="Zingo admin home">
            <BrandPill className="px-2.5 py-1">
              <BrandLogo imgClassName="h-7 min-[400px]:h-8" />
            </BrandPill>
          </Link>
        </div>

        {children}
      </div>

      {drawerOpen && (
        <div
          className="fixed inset-0 z-[60] md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Admin menu"
        >
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setDrawerOpen(false)}
            className="absolute inset-0 h-full w-full bg-slate-900/50"
          />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-white p-4 shadow-xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <BrandPill className="px-2.5 py-1">
                  <BrandLogo imgClassName="h-8" />
                </BrandPill>
                <p className="mt-2 truncate text-sm font-semibold text-slate-900">
                  {adminName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close menu"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <NavItems pathname={pathname} />

            <div className="mt-auto border-t border-slate-100 pt-3">
              <Link
                href="/"
                onClick={() => setDrawerOpen(false)}
                className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100"
              >
                <Store size={17} aria-hidden="true" />
                View storefront
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

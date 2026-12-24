"use client";

import {
  BarChart3,
  Bike,
  ClipboardList,
  FolderTree,
  Globe2,
  Layers,
  LayoutDashboard,
  LayoutTemplate,
  LifeBuoy,
  MapPin,
  Menu,
  Package,
  RotateCcw,
  Route,
  ScrollText,
  Sparkles,
  Store,
  Tag,
  Truck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import BrandLogo, {
  BrandPill,
  BrandWordmark,
} from "@/components/brand/BrandLogo";

const NAV_GROUPS = [
  {
    label: null,
    items: [
      { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
      { href: "/admin/orders", label: "Orders", icon: ClipboardList },
      { href: "/admin/zingodelivery", label: "ZingoDelivery orders", icon: Truck },
    ],
  },
  {
    label: "Catalogue management",
    items: [
      { href: "/admin/categories", label: "Category management", icon: FolderTree },
      { href: "/admin/catalog-cleanup", label: "Catalog cleanup", icon: Layers },
      { href: "/admin/products", label: "Product management", icon: Package },
      { href: "/admin/import-studio", label: "AI Bulk Import Studio", icon: Sparkles },
      { href: "/admin/catalogue/website-importer", label: "Website Importer", icon: Globe2 },
    ],
  },
  {
    label: "Storefront & network",
    items: [
      { href: "/admin/storefront", label: "Storefront management", icon: LayoutTemplate },
      { href: "/admin/suppliers", label: "Suppliers", icon: Store },
      { href: "/admin/zones", label: "Zones", icon: MapPin },
      { href: "/admin/merchants", label: "Merchants", icon: Store },
      { href: "/admin/promos", label: "Promo codes", icon: Tag },
      { href: "/admin/riders", label: "Riders", icon: Bike },
      { href: "/admin/staff", label: "Staff & roles", icon: Users },
    ],
  },
  {
    label: "Operations & finance",
    items: [
      { href: "/admin/dispatch", label: "Trip dispatch", icon: Route },
      { href: "/admin/cod", label: "COD desk", icon: Wallet },
      { href: "/admin/settlements", label: "Settlements", icon: Wallet },
      { href: "/admin/returns", label: "Returns", icon: RotateCcw },
      { href: "/admin/support", label: "Support", icon: LifeBuoy },
      { href: "/admin/reports", label: "Reports", icon: BarChart3 },
      { href: "/admin/audit-logs", label: "Audit logs", icon: ScrollText },
    ],
  },
] as const;

function isActive(pathname: string, href: string): boolean {
  return href === "/admin"
    ? pathname === "/admin"
    : pathname === href || pathname.startsWith(`${href}/`);
}

function NavItems({ pathname }: { pathname: string }) {
  return (
    <div className="space-y-3 overflow-y-auto" aria-label="Admin sections">
      {NAV_GROUPS.map((group, groupIndex) => (
        <nav key={group.label ?? `group-${groupIndex}`} aria-label={group.label ?? "Admin"}>
          {group.label && (
            <p className="mb-1 px-3 text-[10px] font-black uppercase tracking-[0.16em] text-subtle">
              {group.label}
            </p>
          )}
          <div className="space-y-1">
            {group.items.map(({ href, label, icon: Icon }) => {
              const active = isActive(pathname, href);

              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold transition ${
                    active
                      ? "bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300"
                      : "text-muted hover:bg-surface-2 hover:text-content"
                  }`}
                >
                  <Icon size={17} aria-hidden="true" />
                  {label}
                </Link>
              );
            })}
          </div>
        </nav>
      ))}
    </div>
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
      <aside className="sticky top-20 hidden h-[calc(100vh-6rem)] w-60 shrink-0 flex-col rounded-2xl border border-line bg-surface p-3 shadow-sm md:flex">
        <Link
          href="/admin"
          aria-label="ZingoDelivery admin home"
          className="mb-3 block rounded-2xl transition hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2"
        >
          <BrandPill className="w-full justify-between gap-2 px-3 py-2">
            <BrandLogo imgClassName="h-8" />
            <span className="text-[10px] font-black uppercase tracking-[0.16em] text-brand-100">
              Admin
            </span>
          </BrandPill>
        </Link>
        <div className="px-2 pb-3">
          <p className="text-[11px] font-black uppercase tracking-[0.18em] text-brand-700 dark:text-brand-300">
            Admin panel
          </p>
          <p className="mt-1 truncate text-xs text-muted">{adminName}</p>
        </div>

        <NavItems pathname={pathname} />

        <div className="mt-auto border-t border-line pt-3">
          <Link
            href="/"
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-muted transition hover:bg-surface-2 hover:text-content"
          >
            <Store size={17} aria-hidden="true" />
            View storefront
          </Link>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <div className="mb-4 flex items-center justify-between gap-3 md:hidden">
          <Link
            href="/admin"
            aria-label="ZingoDelivery admin home"
            className="inline-flex min-w-0 items-center"
          >
            <BrandWordmark />
          </Link>
          <div className="flex items-center gap-2">
            <span className="rounded-full border border-line bg-surface px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] text-brand-700 dark:text-brand-300">
              Admin
            </span>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open admin menu"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-sm font-semibold text-muted shadow-sm"
            >
              <Menu size={18} aria-hidden="true" />
              Menu
            </button>
          </div>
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
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-surface p-4 shadow-xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-2">
                <Link
                  href="/admin"
                  aria-label="ZingoDelivery admin home"
                  onClick={() => setDrawerOpen(false)}
                  className="inline-flex"
                >
                  <BrandPill className="gap-2 px-3 py-2">
                    <BrandLogo imgClassName="h-8" />
                    <span className="text-[10px] font-black uppercase tracking-[0.16em] text-brand-100">
                      Admin
                    </span>
                  </BrandPill>
                </Link>
                <div>
                  <p className="text-[11px] font-black uppercase tracking-[0.18em] text-brand-700 dark:text-brand-300">
                    Admin panel
                  </p>
                  <p className="mt-0.5 truncate text-sm font-semibold text-content">
                    {adminName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close menu"
                className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-muted hover:bg-surface-2"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <NavItems pathname={pathname} />

            <div className="mt-auto border-t border-line pt-3">
              <Link
                href="/"
                onClick={() => setDrawerOpen(false)}
                className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-muted hover:bg-surface-2"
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

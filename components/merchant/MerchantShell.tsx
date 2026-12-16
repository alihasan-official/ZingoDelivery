"use client";

import {
  BarChart3,
  ClipboardList,
  LayoutDashboard,
  Menu,
  Package,
  Percent,
  Store,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

const NAV_GROUPS = [
  {
    label: null,
    items: [
      { href: "/merchant", label: "Overview", icon: LayoutDashboard },
      { href: "/merchant/orders", label: "Orders", icon: ClipboardList },
    ],
  },
  {
    label: "Store operations",
    items: [
      { href: "/merchant/products", label: "Products & stock", icon: Package },
      { href: "/merchant/store", label: "Store profile", icon: Store },
      { href: "/merchant/promos", label: "Promo codes", icon: Percent },
      { href: "/merchant/earnings", label: "Earnings & payouts", icon: Wallet },
    ],
  },
] as const;

function isActive(pathname: string, href: string): boolean {
  return href === "/merchant"
    ? pathname === "/merchant"
    : pathname === href || pathname.startsWith(`${href}/`);
}

function NavItems({ pathname }: { pathname: string }) {
  return (
    <div className="space-y-3 overflow-y-auto" aria-label="Merchant sections">
      {NAV_GROUPS.map((group, groupIndex) => (
        <nav key={group.label ?? `group-${groupIndex}`} aria-label={group.label ?? "Merchant"}>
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

export default function MerchantShell({
  merchantName,
  storeName,
  children,
}: {
  merchantName: string;
  storeName: string | null;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [drawerOpen]);

  const header = (
    <div className="px-2 pb-3">
      <p className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.18em] text-brand-600">
        <Store size={13} aria-hidden="true" />
        Merchant panel
      </p>
      <p className="mt-1 truncate text-sm font-semibold text-content">
        {storeName || merchantName}
      </p>
      {storeName && <p className="truncate text-xs text-muted">{merchantName}</p>}
    </div>
  );

  return (
    <div className="mx-auto flex w-full max-w-7xl gap-6 px-4 py-6">
      <aside className="sticky top-20 hidden h-[calc(100vh-6rem)] w-60 shrink-0 flex-col rounded-2xl border border-line bg-surface p-3 shadow-sm md:flex">
        {header}
        <NavItems pathname={pathname} />
        <div className="mt-auto border-t border-line pt-3">
          <Link
            href="/"
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-muted transition hover:bg-surface-2 hover:text-content"
          >
            <BarChart3 size={17} aria-hidden="true" />
            View storefront
          </Link>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <div className="mb-4 flex items-center justify-between gap-3 md:hidden">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-sm font-semibold text-muted shadow-sm"
          >
            <Menu size={18} aria-hidden="true" />
            Menu
          </button>
          <span className="truncate text-xs font-bold uppercase tracking-wide text-muted">
            {storeName || "Merchant panel"}
          </span>
        </div>

        {children}
      </div>

      {drawerOpen && (
        <div className="fixed inset-0 z-[60] md:hidden" role="dialog" aria-modal="true" aria-label="Merchant menu">
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setDrawerOpen(false)}
            className="absolute inset-0 h-full w-full bg-slate-900/50"
          />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-surface p-4 shadow-xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              {header}
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close menu"
                className="rounded-lg p-1.5 text-muted hover:bg-surface-2"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <NavItems pathname={pathname} />
          </div>
        </div>
      )}
    </div>
  );
}

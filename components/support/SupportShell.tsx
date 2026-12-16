"use client";

import {
  AlertTriangle,
  ClipboardList,
  LayoutDashboard,
  LifeBuoy,
  Menu,
  MessageSquareText,
  Search,
  Store,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

const NAV_GROUPS = [
  {
    label: null,
    items: [
      { href: "/support-desk", label: "Overview", icon: LayoutDashboard },
      { href: "/support-desk/queue", label: "Exception queue", icon: AlertTriangle },
      { href: "/support-desk/tickets", label: "Tickets", icon: MessageSquareText },
      { href: "/support-desk/lookup", label: "Customer lookup", icon: Search },
    ],
  },
] as const;

function isActive(pathname: string, href: string): boolean {
  return href === "/support-desk"
    ? pathname === "/support-desk"
    : pathname === href || pathname.startsWith(`${href}/`);
}

function NavItems({ pathname }: { pathname: string }) {
  return (
    <div className="space-y-1" aria-label="Support desk sections">
      {NAV_GROUPS.flatMap((group) => group.items).map(({ href, label, icon: Icon }) => {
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
  );
}

export default function SupportShell({
  agentName,
  children,
}: {
  agentName: string;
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
        <LifeBuoy size={13} aria-hidden="true" />
        Support desk
      </p>
      <p className="mt-1 truncate text-xs text-muted">{agentName}</p>
    </div>
  );

  return (
    <div className="mx-auto flex w-full max-w-7xl gap-6 px-4 py-6">
      <aside className="sticky top-20 hidden h-[calc(100vh-6rem)] w-60 shrink-0 flex-col rounded-2xl border border-line bg-surface p-3 shadow-sm md:flex">
        {header}
        <NavItems pathname={pathname} />
        <div className="mt-auto space-y-1 border-t border-line pt-3">
          <Link
            href="/support-desk/lookup"
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-muted transition hover:bg-surface-2 hover:text-content"
          >
            <ClipboardList size={17} aria-hidden="true" />
            Search records
          </Link>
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
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-sm font-semibold text-muted shadow-sm"
          >
            <Menu size={18} aria-hidden="true" />
            Menu
          </button>
          <span className="text-xs font-bold uppercase tracking-wide text-muted">
            Support desk
          </span>
        </div>
        {children}
      </div>

      {drawerOpen && (
        <div className="fixed inset-0 z-[60] md:hidden" role="dialog" aria-modal="true" aria-label="Support menu">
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

import {
  ChevronRight,
  Globe,
  Info,
  LifeBuoy,
  Lock,
  PhoneCall,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import DarkModeRow from "@/components/rider/DarkModeRow";
import LocationStatusRow from "@/components/rider/LocationStatusRow";
import PushSubscribeButton from "@/components/rider/PushSubscribeButton";
import { requireRider } from "@/lib/auth/require-rider";

export const metadata: Metadata = { title: "Settings · Zingo Rider" };

function RowShell({
  children,
  divided = true,
}: {
  children: React.ReactNode;
  divided?: boolean;
}) {
  return (
    <div className={divided ? "border-t border-line first:border-t-0" : ""}>
      {children}
    </div>
  );
}

export default async function RiderSettingsPage() {
  await requireRider();
  const pushPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pt-4">
      <p className="text-[11px] font-black uppercase tracking-[0.18em] text-brand-600">
        Rider settings
      </p>
      <h1 className="mt-1 text-2xl font-black tracking-tight text-content sm:text-3xl">
        Settings
      </h1>
      <p className="mt-1 text-sm text-muted">
        Alerts, location and display for this device.
      </p>

      {pushPublicKey ? (
        <div className="mt-4">
          <PushSubscribeButton publicKey={pushPublicKey} />
        </div>
      ) : (
        <p className="mt-4 rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted shadow-sm">
          Push alerts are not configured on this deployment yet. New requests
          still appear in the pool every 10 seconds while the panel is open.
        </p>
      )}

      <section
        aria-label="Device preferences"
        className="mt-4 overflow-hidden rounded-3xl border border-line bg-surface shadow-soft"
      >
        <RowShell divided={false}>
          <LocationStatusRow />
        </RowShell>
        <RowShell>
          <DarkModeRow />
        </RowShell>
        <RowShell>
          <div className="flex items-center gap-3 px-4 py-3.5">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300">
              <Globe size={18} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-content">
                Language — English
              </span>
              <span className="block text-[11px] text-muted">
                বাংলা support is on the roadmap
              </span>
            </span>
            <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[9px] font-black uppercase tracking-wide text-subtle ring-1 ring-inset ring-line">
              Soon
            </span>
          </div>
        </RowShell>
      </section>

      <nav
        aria-label="Privacy and help"
        className="mt-4 overflow-hidden rounded-3xl border border-line bg-surface shadow-soft"
      >
        <ul>
          <li className="border-b border-line">
            <Link
              href="/support"
              className="flex min-h-14 items-center gap-3 px-4 py-3 transition hover:bg-surface-2"
            >
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300">
                <Lock size={18} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-content">
                  Privacy &amp; location sharing
                </span>
                <span className="block text-[11px] leading-relaxed text-muted">
                  Your live position is visible to the customer only while a
                  delivery is active. Questions? Message support.
                </span>
              </span>
              <ChevronRight size={16} className="shrink-0 text-subtle" aria-hidden="true" />
            </Link>
          </li>
          <li>
            <div className="flex items-center gap-3 px-4 py-3.5">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300">
                <Info size={18} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-content">
                  About Zingo Rider
                </span>
                <span className="block text-[11px] text-muted">
                  ZingoDelivery v3.0 · Chittagong rider panel
                </span>
              </span>
            </div>
          </li>
        </ul>
      </nav>

      <section className="mt-4 overflow-hidden rounded-3xl bg-gradient-to-br from-brand-950 via-brand-900 to-brand-700 p-4 text-white shadow-glow sm:p-5">
        <p className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.18em] text-brand-200">
          <LifeBuoy size={12} aria-hidden="true" />
          Need help on the road?
        </p>
        <p className="mt-1 text-lg font-black tracking-tight">
          The Zingo team replies in-app
        </p>
        <p className="mt-0.5 max-w-md text-xs leading-relaxed text-brand-100">
          Stuck at a pickup, customer unreachable, or COD question? Send a
          message and we’ll help you finish the delivery.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link
            href="/support"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl bg-white px-4 py-2.5 text-xs font-black text-brand-900 shadow-sm transition hover:bg-brand-50"
          >
            <LifeBuoy size={15} aria-hidden="true" />
            Message support
          </Link>
          <Link
            href="/rider?tab=active"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl bg-white/10 px-4 py-2.5 text-xs font-black text-white ring-1 ring-inset ring-white/25 transition hover:bg-white/20"
          >
            <PhoneCall size={15} aria-hidden="true" />
            Back to deliveries
          </Link>
        </div>
      </section>
    </main>
  );
}

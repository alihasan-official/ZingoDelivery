import {
  Bike,
  MapPin,
  ShieldCheck,
  ShoppingBasket,
  Wallet,
} from "lucide-react";

import SearchBar from "@/components/storefront/SearchBar";
import type { CatalogQuery } from "@/lib/utils/catalog";
import { formatBdt, formatNumber } from "@/lib/utils/format";

type OpenZone = {
  name: string;
  min_order_amount: number;
  free_delivery_min: number | null;
};

export default function HomeHero({
  query,
  openZones,
}: {
  query: CatalogQuery;
  openZones: OpenZone[];
}) {
  const deliveryFloor = openZones.length
    ? Math.min(...openZones.map((zone) => Number(zone.min_order_amount)))
    : null;

  return (
    <section className="relative overflow-hidden border-b border-line/70">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
      >
        <div className="absolute -left-28 -top-32 h-80 w-80 rounded-full bg-brand-200/50 blur-3xl dark:bg-brand-900/30" />
        <div className="absolute right-0 top-4 h-72 w-72 rounded-full bg-emerald-100/70 blur-3xl dark:bg-emerald-900/20" />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-canvas to-transparent" />
      </div>

      <div className="container-page grid items-center gap-8 py-9 sm:py-12 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14 lg:py-16">
        <div className="animate-fade-up">
          <span className="badge border border-brand-200 bg-brand-50 text-brand-700 dark:border-brand-800 dark:bg-brand-950/50 dark:text-brand-300">
            <Bike size={13} aria-hidden="true" />
            Chittagong · Cash on delivery
          </span>

          <h1 className="display-1 mt-4 text-content">
            Fresh groceries,{" "}
            <span className="relative inline-block text-brand-600 dark:text-brand-400">
              delivered with care.
              <svg
                aria-hidden="true"
                viewBox="0 0 240 10"
                preserveAspectRatio="none"
                className="absolute -bottom-1.5 left-0 hidden h-2.5 w-full text-brand-300 dark:text-brand-700 sm:block"
              >
                <path
                  d="M2 7c40-5 82-6 120-3s76 4 116 1"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </h1>

          <p className="lede mt-4 max-w-xl">
            Hand-picked essentials from trusted Chittagong shops, at your door.
            Pay in cash when it arrives — no cards, no surprises.
          </p>

          <SearchBar query={query} />

          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-semibold text-muted">
            <span className="inline-flex items-center gap-1.5">
              <Wallet
                size={14}
                className="text-brand-600 dark:text-brand-400"
                aria-hidden="true"
              />
              Cash on delivery
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MapPin
                size={14}
                className="text-brand-600 dark:text-brand-400"
                aria-hidden="true"
              />
              {formatNumber(openZones.length)} zones open
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck
                size={14}
                className="text-brand-600 dark:text-brand-400"
                aria-hidden="true"
              />
              Prices in BDT
            </span>
          </div>
        </div>

        <div className="relative mx-auto hidden w-full max-w-md lg:block">
          <div className="animate-float">
            <div className="relative overflow-hidden rounded-[2.5rem] bg-gradient-to-br from-brand-500 via-brand-600 to-brand-800 p-7 text-white shadow-lift">
              <div
                aria-hidden="true"
                className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10 blur-2xl"
              />
              <div
                aria-hidden="true"
                className="absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-emerald-300/20 blur-3xl"
              />

              <div className="relative">
                <div className="flex items-center justify-between gap-2">
                  <span className="badge bg-white/15 text-white ring-1 ring-inset ring-white/25">
                    <span
                      className="zingo-live-pulse text-emerald-200"
                      aria-hidden="true"
                    />
                    Live in Chittagong
                  </span>
                  <ShoppingBasket
                    size={22}
                    className="text-white/80"
                    aria-hidden="true"
                  />
                </div>

                <p className="mt-8 text-[11px] font-bold uppercase tracking-[0.22em] text-white/70">
                  Zones open now
                </p>
                <p className="mt-1 flex items-end gap-2">
                  <span className="text-6xl font-black leading-none tracking-tighter">
                    {formatNumber(openZones.length)}
                  </span>
                  <span className="pb-1.5 text-sm font-semibold leading-tight text-white/80">
                    neighbourhoods
                    <br />
                    covered
                  </span>
                </p>

                <div className="mt-6 space-y-2.5 border-t border-white/15 pt-5 text-sm">
                  <div className="flex items-center gap-2">
                    <Wallet
                      size={16}
                      className="text-emerald-200"
                      aria-hidden="true"
                    />
                    <span className="text-white/90">Cash on delivery</span>
                    <span className="ml-auto text-xs font-bold uppercase tracking-wide text-white/70">
                      BDT
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <ShieldCheck
                      size={16}
                      className="text-emerald-200"
                      aria-hidden="true"
                    />
                    <span className="text-white/90">
                      Prices locked at checkout
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Bike
                      size={16}
                      className="text-emerald-200"
                      aria-hidden="true"
                    />
                    <span className="text-white/90">
                      Local shops, local riders
                    </span>
                  </div>
                </div>

                {deliveryFloor !== null && (
                  <div className="mt-5 rounded-2xl bg-white/10 px-4 py-3 ring-1 ring-inset ring-white/15">
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/65">
                      Orders from
                    </p>
                    <p className="text-lg font-black">
                      {formatBdt(deliveryFloor)}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="absolute -left-6 top-28 hidden rounded-2xl border border-line bg-surface/95 px-4 py-3 shadow-lift backdrop-blur sm:block">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-subtle">
              Riders
            </p>
            <p className="text-sm font-black text-content">Local &amp; fast</p>
          </div>
          <div className="absolute -right-5 bottom-16 hidden rounded-2xl border border-line bg-surface/95 px-4 py-3 shadow-lift backdrop-blur sm:block">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-subtle">
              Payment
            </p>
            <p className="text-sm font-black text-content">Cash on arrival</p>
          </div>
        </div>
      </div>
    </section>
  );
}

import { MapPin, ShieldCheck, Wallet } from "lucide-react";
import Link from "next/link";

import BrandLogo, { BrandPill } from "@/components/brand/BrandLogo";

const linkClass =
  "inline-flex min-h-11 items-center text-muted transition hover:text-brand-700 dark:hover:text-brand-300";

export default function SiteFooter() {
  return (
    <footer className="mt-14 border-t border-line bg-surface">
      <div className="container-page grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-4">
        <div className="max-w-xs">
          <Link href="/" className="inline-flex" aria-label="ZingoDelivery home">
            <BrandPill>
              <BrandLogo imgClassName="h-10" />
            </BrandPill>
          </Link>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Fresh groceries and everyday essentials from Chittagong shops —
            delivered to your door with cash on delivery.
          </p>
        </div>

        <nav aria-label="Shop">
          <h2 className="text-[11px] font-bold uppercase tracking-[0.18em] text-subtle">
            Shop
          </h2>
          <ul className="mt-3 space-y-2 text-sm">
            <li>
              <Link href="/" className={linkClass}>
                All products
              </Link>
            </li>
            <li>
              <Link href="/cart" className={linkClass}>
                Your cart
              </Link>
            </li>
            <li>
              <Link href="/orders" className={linkClass}>
                My orders
              </Link>
            </li>
          </ul>
        </nav>

        <nav aria-label="Account">
          <h2 className="text-[11px] font-bold uppercase tracking-[0.18em] text-subtle">
            Account
          </h2>
          <ul className="mt-3 space-y-2 text-sm">
            <li>
              <Link href="/profile" className={linkClass}>
                Profile
              </Link>
            </li>
            <li>
              <Link href="/login" className={linkClass}>
                Log in
              </Link>
            </li>
            <li>
              <Link href="/register" className={linkClass}>
                Create account
              </Link>
            </li>
          </ul>
        </nav>

        <div>
          <h2 className="text-[11px] font-bold uppercase tracking-[0.18em] text-subtle">
            Why Zingo
          </h2>
          <ul className="mt-3 space-y-2 text-sm text-muted">
            <li className="flex items-center gap-2">
              <Wallet
                size={15}
                className="shrink-0 text-brand-600 dark:text-brand-400"
                aria-hidden="true"
              />
              Cash on delivery
            </li>
            <li className="flex items-center gap-2">
              <MapPin
                size={15}
                className="shrink-0 text-brand-600 dark:text-brand-400"
                aria-hidden="true"
              />
              Chittagong-wide zones
            </li>
            <li className="flex items-center gap-2">
              <ShieldCheck
                size={15}
                className="shrink-0 text-brand-600 dark:text-brand-400"
                aria-hidden="true"
              />
              Transparent BDT pricing
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-line/70">
        <div className="container-page flex flex-col gap-2 py-5 text-xs text-subtle sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} ZingoDelivery. All rights reserved.</p>
          <p>Made for Chittagong · Cash on delivery</p>
        </div>
      </div>
    </footer>
  );
}

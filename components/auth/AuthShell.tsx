import { Bike, ShieldCheck, Sprout, Wallet } from "lucide-react";
import type { ReactNode } from "react";

export default function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <main className="relative min-h-[calc(100dvh-4rem)] overflow-hidden bg-canvas">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
      >
        <div className="absolute -left-24 top-10 h-72 w-72 rounded-full bg-brand-200/40 blur-3xl dark:bg-brand-900/30" />
        <div className="absolute right-0 top-1/3 h-80 w-80 rounded-full bg-emerald-100/60 blur-3xl dark:bg-emerald-900/20" />
      </div>

      <div className="container-page relative grid min-h-[calc(100dvh-4rem)] items-center gap-10 py-10 lg:grid-cols-2 lg:gap-16 lg:py-14">
        <section className="hidden lg:block">
          <div className="relative overflow-hidden rounded-[2.5rem] bg-gradient-to-br from-brand-600 via-brand-700 to-brand-900 p-10 text-white shadow-lift">
            <div
              aria-hidden="true"
              className="absolute -right-20 -top-20 h-64 w-64 rounded-full bg-white/10 blur-2xl"
            />
            <div
              aria-hidden="true"
              className="absolute -bottom-28 -left-20 h-72 w-72 rounded-full bg-emerald-300/20 blur-3xl"
            />

            <div className="relative">
              <span className="badge bg-white/15 text-white ring-1 ring-inset ring-white/25">
                <Sprout size={13} aria-hidden="true" />
                Fresh groceries · Chittagong
              </span>

              <h2 className="display-2 mt-7 max-w-sm text-white">
                Good food, at your door, without the fuss.
              </h2>
              <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/80">
                Shop trusted local essentials, track your rider live, and pay
                in cash when your order arrives.
              </p>

              <ul className="mt-8 space-y-3 text-sm">
                <li className="flex items-center gap-3">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/15">
                    <Wallet size={17} aria-hidden="true" />
                  </span>
                  <span className="text-white/90">Cash on delivery, always</span>
                </li>
                <li className="flex items-center gap-3">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/15">
                    <Bike size={17} aria-hidden="true" />
                  </span>
                  <span className="text-white/90">Live rider tracking</span>
                </li>
                <li className="flex items-center gap-3">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/15">
                    <ShieldCheck size={17} aria-hidden="true" />
                  </span>
                  <span className="text-white/90">
                    Transparent BDT pricing
                  </span>
                </li>
              </ul>

              <div className="mt-10 flex items-center gap-3 border-t border-white/15 pt-6">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-white/15">
                  <Sprout size={20} aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-black">ZingoDelivery</p>
                  <p className="text-[11px] font-medium text-white/70">
                    Everyday essentials, delivered with care
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto w-full max-w-md">
          <div className="mb-6 flex items-center gap-2.5 lg:hidden">
            <span className="icon-tile h-10 w-10 rounded-2xl">
              <Sprout size={19} aria-hidden="true" />
            </span>
            <span className="font-display text-lg font-extrabold tracking-tight text-content">
              Zingo
              <span className="text-brand-600 dark:text-brand-400">
                Delivery
              </span>
            </span>
          </div>

          <h1 className="title-1 text-content">{title}</h1>
          <p className="mt-2 text-sm text-muted">{subtitle}</p>

          <div className="card mt-6 rounded-3xl p-5 sm:p-7">{children}</div>

          <div className="mt-5 text-center text-sm text-muted">{footer}</div>

          <ul className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] font-semibold text-subtle lg:hidden">
            <li className="inline-flex items-center gap-1">
              <Wallet size={12} aria-hidden="true" />
              Cash on delivery
            </li>
            <li className="inline-flex items-center gap-1">
              <Bike size={12} aria-hidden="true" />
              Chittagong riders
            </li>
            <li className="inline-flex items-center gap-1">
              <ShieldCheck size={12} aria-hidden="true" />
              Secure account
            </li>
          </ul>
        </section>
      </div>
    </main>
  );
}

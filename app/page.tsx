import {
  Bike,
  MapPin,
  PackageCheck,
  ShieldCheck,
  Wallet,
} from "lucide-react";

const foundations = [
  {
    icon: PackageCheck,
    title: "Customer Storefront",
    body: "Mobile-first ordering for households across Chittagong.",
  },
  {
    icon: MapPin,
    title: "Live Delivery Maps",
    body: "OpenStreetMap routing with OSRM driving distances.",
  },
  {
    icon: Bike,
    title: "Rider PWA",
    body: "Installable delivery app for the road, built for Android.",
  },
  {
    icon: Wallet,
    title: "Cash on Delivery",
    body: "Every order settles in BDT at the doorstep. No cards.",
  },
] as const;

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] w-full max-w-3xl flex-col justify-center gap-10 px-5 py-12">
      <header className="space-y-4">
        <span className="inline-flex items-center gap-2 rounded-full bg-brand-100 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-brand-700">
          <ShieldCheck size={14} aria-hidden="true" />
          Version 3.0
        </span>
        <h1 className="text-4xl font-black tracking-tight text-slate-900 sm:text-5xl">
          Zingo<span className="text-brand-600">Delivery</span>
        </h1>
        <p className="max-w-xl text-base leading-relaxed text-slate-600">
          Hybrid inventory and delivery for Chittagong City. The foundation is
          in place and the build is green — ready for the next step.
        </p>
      </header>

      <section
        aria-label="Project status"
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-500">
              Scaffold status
            </p>
            <p className="text-lg font-semibold text-slate-900">
              Next.js 15 · React 19 · Tailwind v3
            </p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-sm font-semibold text-emerald-700">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Ready
          </span>
        </div>
      </section>

      <section
        aria-label="Platform foundations"
        className="grid gap-4 sm:grid-cols-2"
      >
        {foundations.map(({ icon: Icon, title, body }) => (
          <article
            key={title}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <Icon size={20} aria-hidden="true" />
            </div>
            <h2 className="text-base font-semibold text-slate-900">{title}</h2>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">
              {body}
            </p>
          </article>
        ))}
      </section>

      <footer className="border-t border-slate-200 pt-5 text-sm text-slate-500">
        Cash on Delivery only · Prices in BDT (৳) · Chittagong, Bangladesh
      </footer>
    </main>
  );
}

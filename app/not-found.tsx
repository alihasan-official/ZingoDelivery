import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[60dvh] w-full max-w-md flex-col items-center justify-center px-4 py-16 text-center">
      <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-subtle">
        404 · Page not found
      </p>
      <h1 className="title-1 mt-2 text-content">This page is not here</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        The link may be old or the product may have moved. Head back to the
        shop, or check your orders if you were expecting a delivery.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <Link href="/" className="btn btn-md btn-primary">
          Back to shop
        </Link>
        <Link href="/orders" className="btn btn-md btn-secondary">
          My orders
        </Link>
        <Link href="/support" className="btn btn-md btn-ghost">
          Get help
        </Link>
      </div>
    </main>
  );
}

"use client";

import { ArrowRight, Package, ShieldCheck, ShoppingBag, Trash2 } from "lucide-react";
import Link from "next/link";

import QuantityStepper from "@/components/cart/QuantityStepper";
import { useCart } from "@/context/CartContext";
import { formatBdt } from "@/lib/utils/format";

export default function CartPage() {
  const { items, isReady, subtotal, itemCount, remove, clear } = useCart();

  if (!isReady) {
    return (
      <main className="container-page max-w-5xl py-10">
        <div className="skeleton h-8 w-40" />
        <div className="mt-5 space-y-3">
          {[0, 1].map((row) => (
            <div key={row} className="skeleton h-24" />
          ))}
        </div>
      </main>
    );
  }

  if (items.length === 0) {
    return (
      <main className="container-page flex min-h-[calc(100dvh-4rem)] max-w-md flex-col items-center justify-center py-16 text-center">
        <span className="icon-tile h-16 w-16 rounded-3xl">
          <ShoppingBag size={28} aria-hidden="true" />
        </span>
        <h1 className="title-1 mt-5 text-content">Your cart is empty</h1>
        <p className="mt-1.5 text-sm text-muted">
          Browse the Chittagong catalog and add your essentials.
        </p>
        <Link href="/" className="btn btn-md btn-primary mt-6">
          Start shopping
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </main>
    );
  }

  return (
    <main className="container-page max-w-5xl py-6 pb-20 sm:py-10">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Your basket</p>
          <h1 className="title-1 mt-1.5 text-content">Your cart</h1>
          <p className="mt-1 text-sm text-muted">
            {itemCount} item{itemCount === 1 ? "" : "s"} ready for checkout
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (window.confirm("Remove all items from your cart?")) {
              clear();
            }
          }}
          className="text-xs font-bold text-subtle transition hover:text-red-600 dark:hover:text-red-400"
        >
          Clear cart
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <ul className="space-y-3">
          {items.map((item) => (
            <li
              key={item.id}
              className="card flex gap-3.5 rounded-3xl p-3.5 sm:p-4"
            >
              <Link
                href={`/products/${item.slug}`}
                className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-line bg-surface-2 sm:h-20 sm:w-20"
              >
                {item.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.imageUrl}
                    alt={item.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Package
                    size={22}
                    className="text-subtle"
                    aria-hidden="true"
                  />
                )}
              </Link>

              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      href={`/products/${item.slug}`}
                      className="line-clamp-2 text-sm font-bold text-content transition hover:text-brand-700 dark:hover:text-brand-300"
                    >
                      {item.name}
                    </Link>
                    <p className="mt-1 text-xs text-subtle">
                      {item.unitLabel} · {formatBdt(item.price)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => remove(item.id)}
                    aria-label={`Remove ${item.name}`}
                    className="rounded-full p-1.5 text-subtle transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </div>

                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
                  <QuantityStepper product={item} size="sm" />
                  <p className="text-base font-black tracking-tight text-content">
                    {formatBdt(item.price * item.quantity)}
                  </p>
                </div>

                {item.quantity >= item.maxStock && (
                  <p className="mt-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                    Only {item.maxStock} available
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>

        <aside className="card h-fit rounded-3xl p-5 lg:sticky lg:top-24">
          <h2 className="eyebrow">Order summary</h2>

          <dl className="mt-4 space-y-2.5 text-sm">
            <div className="flex items-center justify-between">
              <dt className="text-muted">Subtotal</dt>
              <dd className="font-bold text-content">{formatBdt(subtotal)}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-muted">Delivery</dt>
              <dd className="text-xs font-medium text-subtle">
                Calculated at checkout
              </dd>
            </div>
            <div className="flex items-center justify-between border-t border-line pt-3">
              <dt className="font-bold text-content">Total for goods</dt>
              <dd className="text-xl font-black tracking-tight text-content">
                {formatBdt(subtotal)}
              </dd>
            </div>
          </dl>

          <Link
            href="/checkout"
            className="btn btn-lg btn-primary btn-block mt-5"
          >
            Continue to checkout
            <ArrowRight size={15} aria-hidden="true" />
          </Link>

          <p className="mt-3 flex items-start justify-center gap-1.5 text-center text-[11px] leading-relaxed text-subtle">
            <ShieldCheck
              size={13}
              className="mt-0.5 shrink-0 text-brand-600 dark:text-brand-400"
              aria-hidden="true"
            />
            Cash on delivery only. Zone minimums and delivery fees apply.
          </p>
        </aside>
      </div>
    </main>
  );
}

"use client";

import { ArrowRight, Package, ShoppingBag, Trash2 } from "lucide-react";
import Link from "next/link";

import QuantityStepper from "@/components/cart/QuantityStepper";
import { useCart } from "@/context/CartContext";
import { formatBdt } from "@/lib/utils/format";

export default function CartPage() {
  const { items, isReady, subtotal, itemCount, remove, clear } = useCart();

  if (!isReady) {
    return (
      <main className="mx-auto w-full max-w-4xl px-4 py-10">
        <div className="h-8 w-40 animate-pulse rounded-lg bg-slate-200" />
        <div className="mt-5 space-y-3">
          {[0, 1].map((row) => (
            <div
              key={row}
              className="h-24 animate-pulse rounded-2xl bg-slate-200"
            />
          ))}
        </div>
      </main>
    );
  }

  if (items.length === 0) {
    return (
      <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] w-full max-w-md flex-col items-center justify-center px-4 py-16 text-center">
        <span className="inline-flex h-16 w-16 items-center justify-center rounded-3xl bg-brand-50 text-brand-600">
          <ShoppingBag size={28} aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-2xl font-black tracking-tight text-slate-900">
          Your cart is empty
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Browse the Chittagong catalog and add your essentials.
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-700"
        >
          Start shopping
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-6 pb-16">
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-slate-900">
            Your cart
          </h1>
          <p className="text-sm text-slate-500">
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
          className="text-xs font-semibold text-slate-500 hover:text-red-600"
        >
          Clear cart
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <ul className="space-y-3">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm"
            >
              <Link
                href={`/products/${item.slug}`}
                className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-100 bg-slate-50"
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
                    className="text-slate-400"
                    aria-hidden="true"
                  />
                )}
              </Link>

              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      href={`/products/${item.slug}`}
                      className="line-clamp-2 text-sm font-semibold text-slate-900 hover:text-brand-700"
                    >
                      {item.name}
                    </Link>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {item.unitLabel} · {formatBdt(item.price)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => remove(item.id)}
                    aria-label={`Remove ${item.name}`}
                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </div>

                <div className="mt-auto flex items-center justify-between pt-2">
                  <QuantityStepper product={item} size="sm" />
                  <p className="text-sm font-black text-slate-900">
                    {formatBdt(item.price * item.quantity)}
                  </p>
                </div>

                {item.quantity >= item.maxStock && (
                  <p className="mt-1 text-[11px] font-medium text-amber-700">
                    Only {item.maxStock} available
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>

        <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:sticky lg:top-20">
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
            Order summary
          </h2>

          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <dt className="text-slate-600">Subtotal</dt>
              <dd className="font-semibold text-slate-900">
                {formatBdt(subtotal)}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-600">Delivery</dt>
              <dd className="text-xs font-medium text-slate-500">
                Calculated at checkout
              </dd>
            </div>
            <div className="flex items-center justify-between border-t border-slate-100 pt-2">
              <dt className="font-bold text-slate-900">Total for goods</dt>
              <dd className="text-lg font-black text-slate-900">
                {formatBdt(subtotal)}
              </dd>
            </div>
          </dl>

          <Link
            href="/checkout"
            className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700"
          >
            Continue to checkout
            <ArrowRight size={15} aria-hidden="true" />
          </Link>

          <p className="mt-2 text-center text-[11px] text-slate-500">
            Cash on delivery only. Zone minimums and delivery fees apply.
          </p>
        </aside>
      </div>
    </main>
  );
}

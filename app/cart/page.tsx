"use client";

import {
  ArrowRight,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import FreeDeliveryProgress from "@/components/cart/FreeDeliveryProgress";
import QuantityStepper from "@/components/cart/QuantityStepper";
import ProductImage from "@/components/storefront/ProductImage";
import { useCart } from "@/context/CartContext";
import { formatBdt } from "@/lib/utils/format";

export default function CartPage() {
  const {
    items,
    isReady,
    subtotal,
    itemCount,
    remove,
    clear,
    priceNotice,
    dismissPriceNotice,
    refreshCart,
  } = useCart();
  const [confirmingClear, setConfirmingClear] = useState(false);

  // Re-check prices/stock whenever the cart page is opened so stale local
  // snapshots surface here rather than at checkout.
  useEffect(() => {
    if (isReady) {
      void refreshCart();
    }
  }, [isReady, refreshCart]);

  if (!isReady) {
    return (
      <main className="container-page max-w-5xl py-6 pb-20 sm:py-10">
        <div className="mb-6 flex items-end justify-between gap-3">
          <div>
            <div className="skeleton h-2.5 w-20" />
            <div className="skeleton mt-3 h-8 w-40" />
            <div className="skeleton mt-2 h-3 w-32" />
          </div>
          <div className="skeleton h-8 w-20" />
        </div>
        <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
          <div className="space-y-3">
            {[0, 1, 2].map((row) => (
              <div key={row} className="skeleton h-28 rounded-3xl" />
            ))}
          </div>
          <div className="skeleton h-72 rounded-3xl" />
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
        <p className="mt-5 inline-flex items-center gap-1.5 text-[11px] font-semibold text-subtle">
          <Wallet size={13} aria-hidden="true" />
          Cash on delivery · No card needed
        </p>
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

        {confirmingClear ? (
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-muted">
              Clear cart?
            </span>
            <button
              type="button"
              onClick={() => {
                clear();
                setConfirmingClear(false);
              }}
              className="inline-flex min-h-11 items-center rounded-full bg-red-600 px-3.5 text-xs font-bold text-white transition hover:bg-red-700"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => setConfirmingClear(false)}
              className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-3.5 text-xs font-bold text-muted transition hover:text-content"
            >
              Keep
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmingClear(true)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 text-xs font-bold text-subtle transition hover:text-red-600 dark:hover:text-red-400"
          >
            <Trash2 size={14} aria-hidden="true" />
            Clear cart
          </button>
        )}
      </div>

      {priceNotice && (
        <div
          role="status"
          className="alert alert-info mb-4 items-start text-xs"
        >
          <Wallet size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span className="flex-1">{priceNotice}</span>
          <button
            type="button"
            onClick={dismissPriceNotice}
            aria-label="Dismiss cart update notice"
            className="-my-2 -mr-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-surface hover:text-content"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <ul className="space-y-3">
          {items.map((item) => {
            const atCap = item.quantity >= item.maxStock;

            return (
              <li
                key={item.id}
                className="card flex gap-3 rounded-3xl p-3 sm:gap-4 sm:p-4"
              >
                <Link
                  href={`/products/${item.slug}`}
                  tabIndex={-1}
                  aria-hidden="true"
                  className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-line bg-surface-2 sm:h-24 sm:w-24"
                >
                  <ProductImage
                    src={item.imageUrl}
                    alt=""
                    iconSize={22}
                    className="h-full w-full object-cover"
                  />
                </Link>

                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        href={`/products/${item.slug}`}
                        className="line-clamp-2 text-sm font-bold text-content transition hover:text-brand-700 dark:hover:text-brand-300 sm:text-base"
                      >
                        {item.name}
                      </Link>
                      <p className="mt-1 text-xs text-subtle">
                        {item.unitLabel} ·{" "}
                        <span className="tabular-nums">
                          {formatBdt(item.price)}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => remove(item.id)}
                      aria-label={`Remove ${item.name} from cart`}
                      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-subtle transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>

                  <div className="mt-auto flex flex-wrap items-end justify-between gap-2 pt-3">
                    <QuantityStepper product={item} size="sm" />
                    <div className="text-right">
                      <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-subtle">
                        Line total
                      </p>
                      <p className="text-base font-black tabular-nums tracking-tight text-content">
                        {formatBdt(item.price * item.quantity)}
                      </p>
                    </div>
                  </div>

                  {atCap && (
                    <p className="mt-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                      Only {item.maxStock} available
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        <aside className="card h-fit rounded-3xl p-5 lg:sticky lg:top-24">
          <div className="flex items-center justify-between gap-2">
            <h2 className="eyebrow">Order summary</h2>
            <span className="badge bg-surface-2 text-muted">
              {itemCount} item{itemCount === 1 ? "" : "s"}
            </span>
          </div>

          <div className="mt-4">
            <FreeDeliveryProgress
              subtotal={subtotal}
              className="mb-4 rounded-2xl border border-line bg-surface-2/50 p-3"
            />
          </div>

          <dl className="mt-4 space-y-2.5 text-sm">
            <div className="flex items-center justify-between">
              <dt className="text-muted">Subtotal</dt>
              <dd className="font-bold tabular-nums text-content">
                {formatBdt(subtotal)}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-muted">Delivery</dt>
              <dd className="text-xs font-medium text-subtle">
                Calculated at checkout
              </dd>
            </div>
            <div className="flex items-center justify-between border-t border-line pt-3">
              <dt className="font-bold text-content">Total for goods</dt>
              <dd
                aria-live="polite"
                className="text-xl font-black tabular-nums tracking-tight text-content"
              >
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

          <div className="alert alert-info mt-4 text-[11px]">
            <Wallet size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              Pay cash when your order arrives. Delivery fees apply.
            </span>
          </div>

          <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-[11px] leading-relaxed text-subtle">
            <ShieldCheck
              size={13}
              className="shrink-0 text-brand-600 dark:text-brand-400"
              aria-hidden="true"
            />
            Your cart is saved on this device.
          </p>

          <Link
            href="/"
            className="mt-2 flex min-h-11 items-center justify-center gap-1 text-xs font-bold text-muted transition hover:text-brand-700 dark:hover:text-brand-300"
          >
            Continue shopping
            <ArrowRight size={13} aria-hidden="true" />
          </Link>
        </aside>
      </div>
    </main>
  );
}

"use client";

import {
  ArrowRight,
  CheckCircle2,
  ShoppingBag,
  Trash2,
  Truck,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import QuantityStepper from "@/components/cart/QuantityStepper";
import ProductImage from "@/components/storefront/ProductImage";
import { useCart } from "@/context/CartContext";
import { createClient } from "@/lib/supabase/client";
import { formatBdt } from "@/lib/utils/format";

type DrawerZone = {
  id: string;
  name: string;
  free_delivery_min: number | null;
};

const AREA_STORAGE_KEY = "zingo-delivery-area-v1";

/**
 * Slide-over cart drawer: opened from the header cart badge and the
 * sticky cart bar. Keeps shoppers in the storefront flow — quantities,
 * removal, and subtotal update in place; checkout/cart-page links close
 * the drawer first.
 */
export default function CartDrawer() {
  const {
    items,
    isReady,
    isCartOpen,
    closeCart,
    itemCount,
    subtotal,
    remove,
  } = useCart();
  const closeRef = useRef<HTMLButtonElement>(null);
  const [selectedZone, setSelectedZone] = useState<DrawerZone | null>(null);
  const [hasFreeDeliveryZone, setHasFreeDeliveryZone] = useState(false);

  // Free-delivery progress is zone-specific: resolve the shopper's
  // selected area (localStorage from the home selector) against the
  // live zones table. Checkout recomputes the real fee for the chosen
  // address, so this is guidance, never the charged amount.
  useEffect(() => {
    if (!isCartOpen) {
      return;
    }
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const { data } = await supabase
        .from("zones")
        .select("id, name, free_delivery_min")
        .eq("is_open", true);
      if (cancelled) {
        return;
      }
      const zones: DrawerZone[] = data ?? [];
      setHasFreeDeliveryZone(
        zones.some((zone) => zone.free_delivery_min !== null),
      );
      let storedId: string | null = null;
      try {
        storedId = window.localStorage.getItem(AREA_STORAGE_KEY);
      } catch {
        storedId = null;
      }
      setSelectedZone(
        zones.find((zone) => zone.id === storedId) ?? null,
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [isCartOpen]);

  useEffect(() => {
    if (!isCartOpen) {
      return;
    }
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeCart();
      }
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isCartOpen, closeCart]);

  const freeThreshold =
    selectedZone && selectedZone.free_delivery_min !== null
      ? Number(selectedZone.free_delivery_min)
      : null;
  const freeRemaining =
    freeThreshold !== null && freeThreshold > 0
      ? Math.max(0, freeThreshold - subtotal)
      : null;
  const freePct =
    freeThreshold !== null && freeThreshold > 0
      ? Math.min(100, (subtotal / freeThreshold) * 100)
      : 0;

  if (!isCartOpen) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-[80]" role="presentation">
      <button
        type="button"
        aria-label="Close cart"
        onClick={closeCart}
        className="absolute inset-0 bg-ink/50 backdrop-blur-[2px]"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Your cart"
        className="animate-sheet-up absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-surface shadow-lift"
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3.5">
          <h2 className="text-base font-black tracking-tight text-content">
            Your cart{" "}
            <span className="text-sm font-semibold text-muted">
              ({isReady ? itemCount : 0})
            </span>
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={closeCart}
            aria-label="Close cart"
            className="hit-area inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface text-muted shadow-sm transition hover:bg-surface-2 hover:text-content"
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>

        {!isReady || items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
            <span className="icon-tile h-16 w-16 rounded-3xl">
              <ShoppingBag size={28} aria-hidden="true" />
            </span>
            <p className="mt-4 text-base font-bold text-content">
              Your cart is empty
            </p>
            <p className="mt-1 text-sm text-muted">
              Add groceries from the shop and they will appear here.
            </p>
            <Link
              href="/"
              onClick={closeCart}
              className="btn btn-md btn-primary mt-6"
            >
              Start shopping
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <>
            <ul className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="card flex gap-3 rounded-2xl p-3"
                >
                  <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-surface-2">
                    <ProductImage
                      src={item.imageUrl}
                      alt=""
                      iconSize={20}
                      className="h-full w-full object-cover"
                    />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="line-clamp-2 text-sm font-bold leading-snug text-content">
                          {item.name}
                        </p>
                        <p className="mt-0.5 text-[11px] text-subtle">
                          {item.unitLabel} · {formatBdt(item.price)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => remove(item.id)}
                        aria-label={`Remove ${item.name} from cart`}
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-subtle transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                    <div className="mt-auto flex items-end justify-between gap-2 pt-2">
                      <QuantityStepper product={item} size="sm" />
                      <p className="text-sm font-black tabular-nums tracking-tight text-content">
                        {formatBdt(item.price * item.quantity)}
                      </p>
                    </div>
                    {item.quantity >= item.maxStock && (
                      <p className="mt-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                        Only {item.maxStock} available
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>

            <div className="safe-bottom border-t border-line px-4 pb-4 pt-3">
              {freeRemaining !== null && selectedZone ? (
                <div className="mb-3">
                  <p className="flex items-center gap-1.5 text-[11px] font-bold text-content">
                    {freeRemaining > 0 ? (
                      <>
                        <Truck
                          size={13}
                          className="shrink-0 text-brand-700 dark:text-brand-300"
                          aria-hidden="true"
                        />
                        Add {formatBdt(freeRemaining)} more for free delivery
                        in {selectedZone.name}
                      </>
                    ) : (
                      <>
                        <CheckCircle2
                          size={13}
                          className="shrink-0 text-brand-700 dark:text-brand-300"
                          aria-hidden="true"
                        />
                        Free delivery unlocked in {selectedZone.name}
                      </>
                    )}
                  </p>
                  <div
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={freeThreshold ?? 100}
                    aria-valuenow={Math.round(
                      Math.min(subtotal, freeThreshold ?? subtotal),
                    )}
                    aria-label={`Free delivery progress in ${selectedZone.name}`}
                    className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2"
                  >
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-brand-600 to-brand-700 transition-[width] duration-500 ease-out"
                      style={{ width: `${freePct}%` }}
                    />
                  </div>
                </div>
              ) : hasFreeDeliveryZone ? (
                <p className="mb-3 flex items-center gap-1.5 text-[11px] font-medium text-subtle">
                  <Truck size={13} aria-hidden="true" />
                  Select your delivery area on the home screen to see
                  free-delivery progress.
                </p>
              ) : null}
              <dl className="space-y-1.5 text-sm">
                <div className="flex items-center justify-between">
                  <dt className="text-muted">Subtotal</dt>
                  <dd className="text-lg font-black tabular-nums tracking-tight text-content">
                    {formatBdt(subtotal)}
                  </dd>
                </div>
                <p className="flex items-center gap-1.5 text-[11px] text-subtle">
                  <Wallet size={13} aria-hidden="true" />
                  Delivery fee calculated at checkout · Cash on delivery
                </p>
              </dl>
              <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
                <Link
                  href="/checkout"
                  onClick={closeCart}
                  className="btn btn-lg btn-primary"
                >
                  Checkout
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
                <Link
                  href="/cart"
                  onClick={closeCart}
                  className="btn btn-lg btn-secondary"
                >
                  View cart
                </Link>
              </div>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}

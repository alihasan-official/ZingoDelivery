"use client";

import { Ban, Loader2, Plus, ShoppingBag } from "lucide-react";
import Link from "next/link";

import QuantityStepper from "@/components/cart/QuantityStepper";
import { useCart, type CartProduct } from "@/context/CartContext";

export default function AddToCart({
  product,
  compact = false,
  square = false,
}: {
  product: CartProduct;
  compact?: boolean;
  /** Reference-style 44×44 square "+" button used on product cards. */
  square?: boolean;
}) {
  const { addItem, quantityOf, isReady } = useCart();
  const quantity = quantityOf(product.id);
  const outOfStock = product.maxStock <= 0;

  if (outOfStock) {
    if (square) {
      return (
        <span
          aria-label="Out of stock"
          title="Out of stock"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-subtle"
        >
          <Ban size={17} aria-hidden="true" />
        </span>
      );
    }

    return (
      <span
        className={`inline-flex items-center justify-center rounded-full bg-surface-2 px-3 font-semibold text-subtle ${
          compact ? "min-h-[44px] w-full text-xs" : "h-11 text-sm"
        }`}
      >
        Out of stock
      </span>
    );
  }

  if (!isReady) {
    if (square) {
      return (
        <span
          aria-label="Loading cart"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-subtle"
        >
          <Loader2 size={16} className="animate-spin" aria-hidden="true" />
        </span>
      );
    }

    return (
      <span
        aria-label="Loading cart"
        className={`inline-flex items-center justify-center rounded-full bg-surface-2 text-subtle ${
          compact ? "min-h-[44px] w-full text-xs" : "h-11 w-28 text-sm"
        }`}
      >
        <Loader2 size={16} className="animate-spin" aria-hidden="true" />
        <span className="sr-only">Loading cart…</span>
      </span>
    );
  }

  if (quantity > 0) {
    if (square) {
      return <QuantityStepper product={product} size="sm" />;
    }

    return (
      <div className="flex w-full items-center gap-2">
        <QuantityStepper product={product} size={compact ? "sm" : "md"} />
        {!compact && (
          <Link
            href="/cart"
            className="inline-flex min-h-11 items-center px-2 text-xs font-bold text-brand-700 transition hover:text-brand-800 dark:text-brand-300 dark:hover:text-brand-200"
          >
            View cart
          </Link>
        )}
      </div>
    );
  }

  if (square) {
    return (
      <button
        type="button"
        onClick={() => addItem(product, 1)}
        aria-label={`Add ${product.name} to cart`}
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-700 text-white shadow-glow transition hover:bg-brand-800 active:scale-95"
      >
        <Plus size={20} aria-hidden="true" />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => addItem(product, 1)}
      aria-label={`Add ${product.name} to cart`}
      className={`btn btn-primary ${
        compact ? "min-h-[44px] w-full px-3 text-xs" : "btn-lg"
      }`}
    >
      {compact ? (
        <Plus size={16} aria-hidden="true" />
      ) : (
        <ShoppingBag size={16} aria-hidden="true" />
      )}
      {compact ? "Add" : "Add to cart"}
    </button>
  );
}

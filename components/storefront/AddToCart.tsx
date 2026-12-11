"use client";

import { Plus, ShoppingBag } from "lucide-react";
import Link from "next/link";

import QuantityStepper from "@/components/cart/QuantityStepper";
import { useCart, type CartProduct } from "@/context/CartContext";

export default function AddToCart({
  product,
  compact = false,
}: {
  product: CartProduct;
  compact?: boolean;
}) {
  const { addItem, quantityOf, isReady } = useCart();
  const quantity = quantityOf(product.id);
  const outOfStock = product.maxStock <= 0;

  if (outOfStock) {
    return (
      <span
        className={`inline-flex items-center justify-center rounded-xl bg-slate-100 px-3 font-semibold text-slate-500 ${
          compact ? "min-h-[44px] w-full text-xs" : "h-11 text-sm"
        }`}
      >
        Out of stock
      </span>
    );
  }

  if (!isReady) {
    return (
      <span
        className={`inline-flex animate-pulse items-center justify-center rounded-xl bg-slate-100 px-3 font-semibold text-slate-400 ${
          compact ? "min-h-[44px] w-full text-xs" : "h-11 w-28 text-sm"
        }`}
      >
        &nbsp;
      </span>
    );
  }

  if (quantity > 0) {
    return (
      <div className="flex w-full items-center gap-2">
        <QuantityStepper product={product} size={compact ? "sm" : "md"} />
        {!compact && (
          <Link
            href="/cart"
            className="text-xs font-semibold text-brand-700 hover:text-brand-800"
          >
            View cart
          </Link>
        )}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => addItem(product, 1)}
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-600 font-semibold text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.98] ${
        compact ? "min-h-[44px] w-full px-3 text-xs" : "h-11 px-4 text-sm"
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

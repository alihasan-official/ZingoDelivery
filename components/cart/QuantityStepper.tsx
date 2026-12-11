"use client";

import { Minus, Plus } from "lucide-react";

import { useCart, type CartProduct } from "@/context/CartContext";

export default function QuantityStepper({
  product,
  size = "md",
}: {
  product: CartProduct;
  size?: "sm" | "md";
}) {
  const { increment, decrement, quantityOf, isReady } = useCart();
  const quantity = quantityOf(product.id);
  const outOfStock = product.maxStock <= 0;
  const atCap = quantity >= product.maxStock;
  const buttonSize = size === "sm" ? "h-11 w-11" : "h-12 w-12";

  return (
    <div
      className="inline-flex items-center rounded-xl border border-slate-300 bg-white shadow-sm"
      aria-label={`Quantity for ${product.name}`}
    >
      <button
        type="button"
        onClick={() => decrement(product.id)}
        disabled={!isReady || quantity <= 0}
        aria-label={`Remove one ${product.name}`}
        className={`${buttonSize} inline-flex items-center justify-center rounded-l-xl text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40`}
      >
        <Minus size={15} aria-hidden="true" />
      </button>

      <span
        className="min-w-[2rem] text-center text-sm font-bold text-slate-900"
        aria-live="polite"
      >
        {isReady ? quantity : 0}
      </span>

      <button
        type="button"
        onClick={() => increment(product)}
        disabled={!isReady || outOfStock || atCap}
        aria-label={`Add one ${product.name}`}
        className={`${buttonSize} inline-flex items-center justify-center rounded-r-xl text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40`}
      >
        <Plus size={15} aria-hidden="true" />
      </button>
    </div>
  );
}

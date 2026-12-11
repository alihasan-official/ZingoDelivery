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
  const buttonSize = size === "sm" ? "h-10 w-10" : "h-11 w-11";

  return (
    <div
      className="inline-flex items-center rounded-full border border-line bg-surface p-0.5 shadow-sm"
      aria-label={`Quantity for ${product.name}`}
    >
      <button
        type="button"
        onClick={() => decrement(product.id)}
        disabled={!isReady || quantity <= 0}
        aria-label={`Remove one ${product.name}`}
        className={`${buttonSize} inline-flex items-center justify-center rounded-full text-muted transition hover:bg-surface-2 hover:text-content disabled:cursor-not-allowed disabled:opacity-40`}
      >
        <Minus size={15} aria-hidden="true" />
      </button>

      <span
        className={`${size === "sm" ? "min-w-[1.25rem]" : "min-w-[2rem]"} text-center text-sm font-bold text-content`}
        aria-live="polite"
      >
        {isReady ? quantity : 0}
      </span>

      <button
        type="button"
        onClick={() => increment(product)}
        disabled={!isReady || outOfStock || atCap}
        aria-label={`Add one ${product.name}`}
        className={`${buttonSize} inline-flex items-center justify-center rounded-full text-muted transition hover:bg-surface-2 hover:text-content disabled:cursor-not-allowed disabled:opacity-40`}
      >
        <Plus size={15} aria-hidden="true" />
      </button>
    </div>
  );
}

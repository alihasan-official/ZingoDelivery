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

  return (
    <div
      className="inline-flex touch-manipulation items-center rounded-full border border-line bg-surface p-0.5 shadow-sm"
      role="group"
      aria-label={`Quantity for ${product.name}`}
    >
      <button
        type="button"
        onClick={() => decrement(product.id)}
        disabled={!isReady || quantity <= 0}
        aria-label={`Remove one ${product.name}`}
        className="inline-flex h-11 w-11 items-center justify-center rounded-full text-muted transition hover:bg-surface-2 hover:text-content active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Minus size={15} aria-hidden="true" />
      </button>

      <span
        className={`${
          size === "sm" ? "min-w-[1.25rem]" : "min-w-[2rem]"
        } text-center text-sm font-bold tabular-nums text-content`}
        aria-live="polite"
      >
        {isReady ? quantity : 0}
      </span>

      <button
        type="button"
        onClick={() => increment(product)}
        disabled={!isReady || outOfStock || atCap}
        aria-label={`Add one ${product.name}`}
        title={atCap ? "Maximum available stock reached" : undefined}
        className="inline-flex h-11 w-11 items-center justify-center rounded-full text-muted transition hover:bg-surface-2 hover:text-content active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Plus size={15} aria-hidden="true" />
      </button>
    </div>
  );
}

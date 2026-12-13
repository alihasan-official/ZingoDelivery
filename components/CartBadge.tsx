"use client";

import { ShoppingCart } from "lucide-react";

import { useCart } from "@/context/CartContext";
import { formatBdt } from "@/lib/utils/format";

export default function CartBadge() {
  const { itemCount, subtotal, isReady, openCart } = useCart();
  const count = isReady ? itemCount : 0;
  const total = isReady ? subtotal : 0;

  return (
    <>
      <button
        type="button"
        onClick={openCart}
        aria-label={`Open cart, ${count} item${count === 1 ? "" : "s"}${count > 0 ? `, ${formatBdt(total)}` : ""}`}
        title="Open cart"
        className="hit-area relative inline-flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-full px-1 text-content transition hover:bg-surface-2 active:scale-95 sm:px-2"
      >
        <ShoppingCart size={19} aria-hidden="true" />
        {count > 0 && (
          <span className="hidden text-xs font-black tabular-nums text-content lg:inline">
            {formatBdt(total)}
          </span>
        )}
        {count > 0 && (
          <span className="absolute right-0 top-1 inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-brand-700 px-1 text-[10px] font-black tabular-nums leading-none text-white shadow-sm ring-2 ring-surface">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>
      <span className="sr-only" role="status" aria-live="polite">
        {isReady && count > 0
          ? `${count} item${count === 1 ? "" : "s"} in cart`
          : ""}
      </span>
    </>
  );
}

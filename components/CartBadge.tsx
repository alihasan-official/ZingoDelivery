"use client";

import { ShoppingBag } from "lucide-react";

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
        className="hit-area relative inline-flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-full border border-line bg-surface px-2.5 text-muted shadow-sm transition hover:border-brand-300 hover:text-brand-700 dark:hover:border-brand-700 dark:hover:text-brand-300 sm:px-3"
      >
        <ShoppingBag size={16} aria-hidden="true" />
        {count > 0 && (
          <span className="hidden text-xs font-black tabular-nums text-content min-[420px]:inline">
            {formatBdt(total)}
          </span>
        )}
        {count > 0 && (
          <span className="absolute -right-1 -top-1 inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-gradient-to-b from-brand-500 to-brand-600 px-1 text-[10px] font-black leading-none text-white shadow-sm ring-2 ring-surface">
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

"use client";

import { ArrowRight, ShoppingBag } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { useCart } from "@/context/CartContext";
import { formatBdt } from "@/lib/utils/format";

export default function StickyCartBar() {
  const { itemCount, subtotal, isReady, isCartOpen, openCart } = useCart();
  const pathname = usePathname();
  const [fieldFocused, setFieldFocused] = useState(false);

  // Yield to the on-screen keyboard: while any text field has focus
  // (e.g. home search) the floating bar would cover the keyboard.
  useEffect(() => {
    const isField = (target: EventTarget | null) =>
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement;
    const onFocusIn = (event: FocusEvent) => {
      if (isField(event.target)) {
        setFieldFocused(true);
      }
    };
    const onFocusOut = (event: FocusEvent) => {
      if (isField(event.target) && !isField(event.relatedTarget)) {
        setFieldFocused(false);
      }
    };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  // The drawer (/cart page and /checkout) already shows the summary;
  // a floating bar there only overlaps content.
  if (
    !isReady ||
    itemCount === 0 ||
    isCartOpen ||
    fieldFocused ||
    pathname === "/cart" ||
    pathname === "/checkout"
  ) {
    return null;
  }

  return (
    <div className="safe-bottom fixed inset-x-3 bottom-0 z-40 sm:inset-x-auto sm:left-1/2 sm:w-[30rem] sm:-translate-x-1/2">
      <button
        type="button"
        onClick={openCart}
        aria-label={`Open cart, ${itemCount} items, ${formatBdt(subtotal)}`}
        className="flex w-full touch-manipulation items-center gap-3 rounded-3xl bg-gradient-to-br from-brand-700 via-brand-800 to-brand-900 p-3.5 text-white shadow-lift ring-1 ring-white/15 transition hover:brightness-105 active:scale-[0.99]"
      >
        <span className="relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/15">
          <ShoppingBag size={19} aria-hidden="true" />
          <span className="absolute -right-1.5 -top-1.5 inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-white px-1 text-[10px] font-black tabular-nums leading-none text-brand-700 shadow-sm">
            {itemCount}
          </span>
        </span>

        <span className="min-w-0 flex-1 text-left">
          <span className="block text-[10px] font-bold uppercase tracking-[0.16em] text-white/90">
            {itemCount} item{itemCount === 1 ? "" : "s"} in cart
          </span>
          <span className="block text-lg font-black tabular-nums leading-tight">
            {formatBdt(subtotal)}
          </span>
        </span>

        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-4 py-2.5 text-sm font-black text-brand-700 shadow-sm">
          View cart
          <ArrowRight size={15} aria-hidden="true" />
        </span>
      </button>
    </div>
  );
}

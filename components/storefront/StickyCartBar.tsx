"use client";

import { ArrowRight, ShoppingCart } from "lucide-react";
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
    <div className="safe-bottom fixed inset-x-3 bottom-0 z-40 sm:inset-x-6">
      <button
        type="button"
        onClick={openCart}
        aria-label={`Open cart, ${itemCount} items, ${formatBdt(subtotal)}`}
        className="mx-auto flex w-full max-w-3xl touch-manipulation items-center gap-3 rounded-2xl bg-gradient-to-r from-brand-700 to-brand-800 p-3 pr-4 text-white shadow-lift ring-1 ring-white/15 transition hover:brightness-105 active:scale-[0.99] sm:rounded-3xl"
      >
        <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15">
          <ShoppingCart size={21} aria-hidden="true" />
        </span>

        <span className="min-w-0 flex-1 text-left">
          <span className="block text-sm font-extrabold leading-tight sm:text-base">
            Your shopping cart
          </span>
          <span className="mt-0.5 block truncate text-[11px] font-semibold text-white/85">
            {itemCount} item{itemCount === 1 ? "" : "s"} ·{" "}
            {formatBdt(subtotal)}
          </span>
        </span>

        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15">
          <ArrowRight size={18} aria-hidden="true" />
        </span>
      </button>
    </div>
  );
}

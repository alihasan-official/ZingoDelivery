"use client";

import { ArrowRight, ShoppingBag } from "lucide-react";
import Link from "next/link";

import { useCart } from "@/context/CartContext";
import { formatBdt } from "@/lib/utils/format";

export default function StickyCartBar() {
  const { itemCount, subtotal, isReady } = useCart();

  if (!isReady || itemCount === 0) {
    return null;
  }

  return (
    <div className="fixed inset-x-3 bottom-3 z-40 sm:inset-x-auto sm:left-1/2 sm:w-[30rem] sm:-translate-x-1/2">
      <Link
        href="/checkout"
        className="flex items-center gap-3 rounded-2xl bg-brand-500 p-3.5 text-white shadow-xl ring-1 ring-brand-400/60 transition hover:bg-brand-600 active:scale-[0.99]"
      >
        <span className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
          <ShoppingBag size={18} aria-hidden="true" />
          <span className="absolute -right-1.5 -top-1.5 inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-slate-900 px-1 text-[10px] font-black leading-none text-white ring-2 ring-brand-500">
            {itemCount}
          </span>
        </span>

        <span className="min-w-0 flex-1">
          <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-white/80">
            {itemCount} item{itemCount === 1 ? "" : "s"} in cart
          </span>
          <span className="block text-lg font-black leading-tight">
            {formatBdt(subtotal)}
          </span>
        </span>

        <span className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-white px-3 py-2 text-sm font-black text-brand-600">
          Checkout
          <ArrowRight size={15} aria-hidden="true" />
        </span>
      </Link>
    </div>
  );
}

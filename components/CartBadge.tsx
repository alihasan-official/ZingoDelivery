"use client";

import { ShoppingCart } from "lucide-react";
import Link from "next/link";

import { useCart } from "@/context/CartContext";

export default function CartBadge() {
  const { itemCount, isReady } = useCart();
  const count = isReady ? itemCount : 0;

  return (
    <Link
      href="/cart"
      aria-label={`Cart, ${count} item${count === 1 ? "" : "s"}`}
      title="View cart"
      className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
    >
      <ShoppingCart size={18} aria-hidden="true" />
      <span className="absolute right-0 top-0 inline-flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-brand-600 px-1 text-[10px] font-bold leading-none text-white">
        {count}
      </span>
    </Link>
  );
}

"use client";

import { RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { useCart, type CartProduct } from "@/context/CartContext";

export type ReorderItem = CartProduct & { quantity: number };

export default function ReorderButton({
  items,
  orderNumber,
}: {
  items: ReorderItem[];
  orderNumber?: string;
}) {
  const { addItem, isReady } = useCart();
  const router = useRouter();
  const [opening, setOpening] = useState(false);

  if (items.length === 0) {
    return null;
  }

  const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0);

  const handleClick = () => {
    if (!isReady || opening) {
      return;
    }

    for (const item of items) {
      addItem(item, item.quantity);
    }

    setOpening(true);
    router.push("/cart");
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={!isReady || opening}
      className="btn btn-primary btn-md"
      aria-label={
        orderNumber
          ? `Buy the ${totalUnits} items from ${orderNumber} again`
          : `Buy these ${totalUnits} items again`
      }
    >
      <RotateCcw size={15} aria-hidden="true" />
      {opening ? "Opening cart…" : "Buy again"}
      <span className="rounded-full bg-white/20 px-1.5 text-[11px] font-bold">
        {totalUnits}
      </span>
    </button>
  );
}

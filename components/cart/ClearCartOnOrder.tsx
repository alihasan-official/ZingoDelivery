"use client";

import { useEffect, useRef } from "react";

import { useCart } from "@/context/CartContext";

/**
 * Clears the local cart once an order has been placed. The confirmation
 * banner stays visible because the `?placed=1` flag is intentionally kept.
 */
export default function ClearCartOnOrder({ clear }: { clear: boolean }) {
  const { clear: clearCart } = useCart();
  const done = useRef(false);

  useEffect(() => {
    if (!clear || done.current) {
      return;
    }

    done.current = true;
    clearCart();
  }, [clear, clearCart]);

  return null;
}

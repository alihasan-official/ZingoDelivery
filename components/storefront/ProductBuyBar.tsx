"use client";

import AddToCart from "@/components/storefront/AddToCart";
import { useCart, type CartProduct } from "@/context/CartContext";
import { formatBdt } from "@/lib/utils/format";

export default function ProductBuyBar({ product }: { product: CartProduct }) {
  const { itemCount } = useCart();

  return (
    <div className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 px-3 pt-2.5 backdrop-blur-xl lg:hidden">
      <div className="mx-auto flex max-w-md items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-subtle">
            {itemCount > 0 ? `${itemCount} in cart` : "Cash on delivery"}
          </p>
          <p className="truncate text-lg font-black leading-tight text-content">
            {formatBdt(product.price)}
          </p>
        </div>
        <div className="w-40 shrink-0">
          <AddToCart product={product} compact />
        </div>
      </div>
    </div>
  );
}

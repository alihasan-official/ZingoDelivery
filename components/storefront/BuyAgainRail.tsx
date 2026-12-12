import { History } from "lucide-react";

import ProductRail from "@/components/storefront/ProductRail";
import type { PublicProductViewRow } from "@/types/database";

export default function BuyAgainRail({
  products,
}: {
  products: PublicProductViewRow[];
}) {
  return (
    <ProductRail
      eyebrow="Buy again"
      eyebrowIcon={History}
      title="Your usuals, one tap away"
      titleId="buy-again"
      linkHref="/orders"
      linkLabel="Order history"
      products={products}
    />
  );
}

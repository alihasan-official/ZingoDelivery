import Link from "next/link";

import AddToCart from "@/components/storefront/AddToCart";
import FavoriteButton from "@/components/storefront/FavoriteButton";
import ProductImage from "@/components/storefront/ProductImage";
import { categoryIcon } from "@/lib/storefront/categoryIcons";
import { formatBdt } from "@/lib/utils/format";
import type { PublicProductViewRow } from "@/types/database";

export default function ProductCard({
  product,
  isFavorite = false,
  isLoggedIn = false,
}: {
  product: PublicProductViewRow;
  isFavorite?: boolean;
  isLoggedIn?: boolean;
}) {
  const available = Math.max(0, product.available_stock);
  const outOfStock = available <= 0;
  const lowStock =
    !outOfStock &&
    product.low_stock_threshold > 0 &&
    available <= product.low_stock_threshold;
  const FallbackIcon = categoryIcon(
    product.category_slug ?? "",
    product.category_name ?? product.name,
  );

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-[22px] border border-line bg-surface p-2.5 shadow-soft transition duration-300 [@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:hover:border-brand-200 [@media(hover:hover)]:hover:shadow-lift dark:[@media(hover:hover)]:hover:border-brand-800">
      <div className="relative">
        <Link
          href={`/products/${product.slug}`}
          tabIndex={-1}
          aria-hidden="true"
          className="block overflow-hidden rounded-2xl bg-[#edf5f0] dark:bg-surface-2"
        >
          <span className="block aspect-[3/2] p-3.5">
            <ProductImage
              src={product.image_url}
              alt=""
              className={`h-full w-full object-contain transition duration-500 [@media(hover:hover)]:group-hover:scale-[1.04] ${
                outOfStock ? "opacity-60 grayscale" : ""
              }`}
              fallback={<FallbackIcon size={48} strokeWidth={1.4} />}
              fallbackClassName="bg-transparent text-brand-700/40 dark:text-brand-300/40"
            />
          </span>
        </Link>

        {lowStock && (
          <span className="badge absolute left-2 top-2 bg-amber-400/95 text-amber-950 shadow-sm">
            Only {available} left
          </span>
        )}

        <div className="absolute right-2 top-2 z-10">
          <FavoriteButton
            productId={product.id}
            productName={product.name}
            initialFavorite={isFavorite}
            isLoggedIn={isLoggedIn}
          />
        </div>

        {outOfStock && (
          <span className="absolute inset-x-2 bottom-2 rounded-xl bg-ink/75 px-2 py-1.5 text-center text-[10px] font-bold uppercase tracking-[0.14em] text-white backdrop-blur">
            Out of stock
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col px-1 pb-1 pt-3">
        <Link
          href={`/products/${product.slug}`}
          className="line-clamp-2 min-h-[2.5rem] text-sm font-extrabold leading-snug text-content transition hover:text-brand-700 dark:hover:text-brand-300"
        >
          {product.name}
        </Link>
        <span className="mt-1 line-clamp-1 text-[11px] font-semibold text-subtle">
          {product.unit_label}
        </span>

        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
          <p className="text-lg font-black tabular-nums tracking-tight text-content">
            {formatBdt(Number(product.selling_price))}
          </p>
          <AddToCart
            product={{
              id: product.id,
              name: product.name,
              slug: product.slug,
              price: Number(product.selling_price),
              imageUrl: product.image_url,
              unitLabel: product.unit_label,
              maxStock: available,
            }}
            square
          />
        </div>
      </div>

      <span className="sr-only">
        {outOfStock
          ? "Out of stock"
          : lowStock
            ? `Only ${available} left in stock`
            : "In stock"}
      </span>
    </article>
  );
}

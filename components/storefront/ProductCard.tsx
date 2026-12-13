import Link from "next/link";

import AddToCart from "@/components/storefront/AddToCart";
import FavoriteButton from "@/components/storefront/FavoriteButton";
import ProductImage from "@/components/storefront/ProductImage";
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

  return (
    <article className="card card-hover group relative flex flex-col overflow-hidden">
      <Link
        href={`/products/${product.slug}`}
        tabIndex={-1}
        aria-hidden="true"
        className="relative block aspect-square overflow-hidden bg-surface-2"
      >
        <ProductImage
          src={product.image_url}
          alt=""
          className={`h-full w-full object-cover transition duration-500 [@media(hover:hover)]:group-hover:scale-[1.04] ${
            outOfStock ? "opacity-60 grayscale" : ""
          }`}
        />

        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-ink/20 to-transparent"
        />

        {lowStock && (
          <span className="badge absolute left-2.5 top-2.5 bg-amber-400/95 text-amber-950 shadow-sm">
            Only {available} left
          </span>
        )}

        {outOfStock && (
          <span className="absolute inset-x-0 bottom-0 bg-ink/75 px-2 py-2 text-center text-[10px] font-bold uppercase tracking-[0.14em] text-white backdrop-blur">
            Out of stock
          </span>
        )}
      </Link>

      <div className="absolute right-2.5 top-2.5 z-10">
        <FavoriteButton
          productId={product.id}
          productName={product.name}
          initialFavorite={isFavorite}
          isLoggedIn={isLoggedIn}
        />
      </div>

      {/* 10px on phones: at 320px the 2-col card is 139px wide and the
          44px-stepper needs ~112px — tighter padding keeps it inside
          the card border instead of touching the edges. */}
      <div className="flex flex-1 flex-col p-2.5 sm:p-3.5">
        <div className="min-w-0 flex-1">
          {product.category_name && (
            <p className="truncate text-[10px] font-bold uppercase tracking-[0.16em] text-brand-700 dark:text-brand-300">
              {product.category_name}
            </p>
          )}
          <Link
            href={`/products/${product.slug}`}
            className="mt-1 line-clamp-2 block text-sm font-bold leading-snug text-content transition hover:text-brand-700 dark:hover:text-brand-300"
          >
            {product.name}
          </Link>
          <span className="mt-1.5 inline-flex max-w-full truncate rounded-md bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold text-muted ring-1 ring-inset ring-line">
            {product.unit_label}
          </span>
        </div>

        <div className="mt-2.5 flex items-baseline justify-between gap-2">
          <p className="text-lg font-black tabular-nums tracking-tight text-content">
            {formatBdt(Number(product.selling_price))}
          </p>
          {!outOfStock && !lowStock && (
            <span className="sr-only">In stock</span>
          )}
          {!outOfStock && !lowStock && (
            <span
              aria-hidden="true"
              className="hidden items-center gap-1 text-[10px] font-semibold text-brand-700 dark:text-brand-300 min-[380px]:inline-flex"
            >
              <span
                className="h-1.5 w-1.5 rounded-full bg-brand-500"
                aria-hidden="true"
              />
              In stock
            </span>
          )}
        </div>

        <div className="mt-2.5">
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
            compact
          />
        </div>
      </div>
    </article>
  );
}

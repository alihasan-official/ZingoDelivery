import { Package } from "lucide-react";
import Link from "next/link";

import AddToCart from "@/components/storefront/AddToCart";
import { formatBdt } from "@/lib/utils/format";
import type { PublicProductViewRow } from "@/types/database";

export default function ProductCard({
  product,
}: {
  product: PublicProductViewRow;
}) {
  const available = Math.max(0, product.available_stock);

  return (
    <article className="card card-hover group flex flex-col overflow-hidden">
      <Link
        href={`/products/${product.slug}`}
        className="relative block aspect-square overflow-hidden bg-surface-2"
      >
        {product.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={product.image_url}
            alt={product.name}
            loading="lazy"
            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
          />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-subtle">
            <Package size={30} aria-hidden="true" />
          </span>
        )}

        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-ink/25 to-transparent"
        />

        {available > 0 && available <= 5 && (
          <span className="badge absolute left-2.5 top-2.5 bg-amber-400/95 text-amber-950 shadow-sm">
            Only {available} left
          </span>
        )}

        {available <= 0 && (
          <span className="absolute inset-x-0 bottom-0 bg-ink/70 px-2 py-2 text-center text-[10px] font-bold uppercase tracking-[0.14em] text-white backdrop-blur">
            Out of stock
          </span>
        )}
      </Link>

      <div className="flex flex-1 flex-col gap-2.5 p-3 sm:p-3.5">
        <div className="min-w-0 flex-1">
          {product.category_name && (
            <p className="truncate text-[10px] font-bold uppercase tracking-[0.16em] text-brand-700 dark:text-brand-300">
              {product.category_name}
            </p>
          )}
          <Link
            href={`/products/${product.slug}`}
            className="mt-1 line-clamp-2 block text-sm font-bold leading-snug text-content hover:text-brand-700 dark:hover:text-brand-300"
          >
            {product.name}
          </Link>
          <p className="mt-1 text-xs text-subtle">{product.unit_label}</p>
        </div>

        <p className="text-lg font-black tracking-tight text-content">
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
          compact
        />
      </div>
    </article>
  );
}

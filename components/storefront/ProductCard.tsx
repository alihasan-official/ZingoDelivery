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
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-md">
      <Link
        href={`/products/${product.slug}`}
        className="relative block aspect-square overflow-hidden bg-slate-100"
      >
        {product.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={product.image_url}
            alt={product.name}
            loading="lazy"
            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-slate-400">
            <Package size={30} aria-hidden="true" />
          </span>
        )}

        {available <= 0 && (
          <span className="absolute inset-x-0 bottom-0 bg-slate-900/75 px-2 py-1 text-center text-[11px] font-bold uppercase tracking-wide text-white">
            Out of stock
          </span>
        )}
        {available > 0 && available <= 5 && (
          <span className="absolute left-2 top-2 rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white shadow">
            Only {available} left
          </span>
        )}
      </Link>

      <div className="flex flex-1 flex-col gap-2 p-3">
        <div className="min-w-0 flex-1">
          {product.category_name && (
            <p className="truncate text-[10px] font-bold uppercase tracking-wide text-brand-600">
              {product.category_name}
            </p>
          )}
          <Link
            href={`/products/${product.slug}`}
            className="mt-0.5 line-clamp-2 block text-sm font-semibold leading-snug text-slate-900 hover:text-brand-700"
          >
            {product.name}
          </Link>
          <p className="mt-0.5 text-xs text-slate-500">{product.unit_label}</p>
        </div>

        <div className="flex items-end justify-between gap-2">
          <p className="text-base font-black tracking-tight text-slate-900">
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
      </div>
    </article>
  );
}

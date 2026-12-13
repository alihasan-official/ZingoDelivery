import { Package, type LucideIcon } from "lucide-react";
import Link from "next/link";

import AddToCart from "@/components/storefront/AddToCart";
import ProductImage from "@/components/storefront/ProductImage";
import { formatBdt } from "@/lib/utils/format";
import type { PublicProductViewRow } from "@/types/database";

export default function ProductRail({
  eyebrow,
  eyebrowIcon: EyebrowIcon,
  title,
  titleId,
  linkHref,
  linkLabel,
  badgeLabel,
  products,
}: {
  eyebrow: string;
  eyebrowIcon?: LucideIcon;
  title: string;
  titleId: string;
  linkHref?: string;
  linkLabel?: string;
  badgeLabel?: string;
  products: PublicProductViewRow[];
}) {
  if (products.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby={titleId} className="container-page pt-6">
      <div className="mb-2.5 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow flex items-center gap-1.5">
            {EyebrowIcon ? (
              <EyebrowIcon size={12} aria-hidden="true" />
            ) : (
              <Package size={12} aria-hidden="true" />
            )}
            {eyebrow}
          </p>
          <h2
            id={titleId}
            className="mt-1 text-lg font-black tracking-tight text-content"
          >
            {title}
          </h2>
        </div>
        {linkHref && linkLabel && (
          <Link
            href={linkHref}
            className="shrink-0 text-xs font-bold text-brand-700 transition hover:text-brand-800 dark:text-brand-300 dark:hover:text-brand-200"
          >
            {linkLabel}
          </Link>
        )}
      </div>

      <ul className="hide-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-4 pb-1 sm:mx-0 sm:px-0">
        {products.map((product) => (
          <RailItem key={product.id} product={product} badgeLabel={badgeLabel} />
        ))}
      </ul>
    </section>
  );
}

function RailItem({
  product,
  badgeLabel,
}: {
  product: PublicProductViewRow;
  badgeLabel?: string;
}) {
  const available = Math.max(0, product.available_stock);

  return (
    <li className="w-[158px] shrink-0 snap-start sm:w-[172px]">
      <div className="card flex h-full flex-col p-2.5">
        <Link
          href={`/products/${product.slug}`}
          className="relative block aspect-square overflow-hidden rounded-xl bg-surface-2"
        >
          <ProductImage
            src={product.image_url}
            alt=""
            iconSize={26}
            className="h-full w-full object-cover"
          />
          {badgeLabel && available > 0 && (
            <span className="badge absolute left-2 top-2 bg-brand-700/95 text-white shadow-sm">
              {badgeLabel}
            </span>
          )}
          {available <= 0 && (
            <span className="absolute inset-x-0 bottom-0 bg-ink/75 px-2 py-1.5 text-center text-[10px] font-bold uppercase tracking-[0.14em] text-white backdrop-blur">
              Out of stock
            </span>
          )}
        </Link>

        <Link
          href={`/products/${product.slug}`}
          className="mt-2 line-clamp-2 min-h-[2rem] text-xs font-bold leading-snug text-content transition hover:text-brand-700 dark:hover:text-brand-300"
        >
          {product.name}
        </Link>
        <span className="mt-1 inline-flex max-w-full truncate rounded-md bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold text-muted ring-1 ring-inset ring-line">
          {product.unit_label}
        </span>
        <p className="mt-1 text-sm font-black tabular-nums tracking-tight text-content">
          {formatBdt(Number(product.selling_price))}
        </p>

        <div className="mt-auto pt-2">
          <AddToCart
            compact
            product={{
              id: product.id,
              name: product.name,
              slug: product.slug,
              price: Number(product.selling_price),
              imageUrl: product.image_url,
              unitLabel: product.unit_label,
              maxStock: available,
            }}
          />
        </div>
      </div>
    </li>
  );
}

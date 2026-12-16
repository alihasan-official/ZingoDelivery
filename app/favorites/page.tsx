import { ArrowLeft, Heart, ShoppingBag } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import ProductCard from "@/components/storefront/ProductCard";
import { requireUser } from "@/lib/auth/require-user";
import { formatNumber } from "@/lib/utils/format";
import type { PublicProductViewRow } from "@/types/database";

export const metadata: Metadata = { title: "Saved items · ZingoDelivery" };

export default async function FavoritesPage() {
  const { supabase, user } = await requireUser();

  const { data: favoriteRows, error: favoritesError } = await supabase
    .from("product_favorites")
    .select("product_id")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  const favoriteIds = (favoriteRows ?? []).map((row) => row.product_id);

  let products: PublicProductViewRow[] = [];
  let productsError = false;
  if (!favoritesError && favoriteIds.length > 0) {
    const { data, error } = await supabase
      .from("public_products_view")
      .select("*")
      .in("id", favoriteIds);

    if (error) {
      productsError = true;
    } else {
      const byId = new Map(
        (data ?? []).map((product) => [product.id, product]),
      );
      products = favoriteIds.flatMap((id) => {
        const product = byId.get(id);
        return product ? [product] : [];
      });
    }
  }

  const unavailableCount = favoritesError
    ? 0
    : Math.max(0, favoriteIds.length - products.length);

  return (
    <main className="min-h-[calc(100dvh-4rem)] bg-canvas pb-16">
      <div className="container-page max-w-5xl py-6 sm:py-8">
        <Link
          href="/profile"
          className="inline-flex min-h-11 items-center gap-1 text-xs font-bold text-muted transition hover:text-brand-700 dark:hover:text-brand-300"
        >
          <ArrowLeft size={13} aria-hidden="true" />
          Profile
        </Link>

        <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow flex items-center gap-1.5">
              <Heart size={13} aria-hidden="true" />
              Favorites
            </p>
            <h1 className="title-1 mt-1 text-content">Saved items</h1>
            <p className="mt-1 text-sm text-muted">
              Products you hearted while browsing — ready when you are.
            </p>
          </div>
          {products.length > 0 && (
            <span className="badge border border-line bg-surface text-muted shadow-sm">
              {formatNumber(products.length)} saved
            </span>
          )}
        </div>

        {favoritesError || productsError ? (
          <div className="card mt-5 px-5 py-10 text-center">
            <Heart size={28} className="mx-auto text-subtle" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-content">
              Saved items are not available right now
            </p>
            <p className="mt-1 text-sm text-muted">
              Refresh to try again. Your favorites are still stored on your
              account.
            </p>
          </div>
        ) : products.length === 0 ? (
          <div className="card mt-5 rounded-3xl border-dashed px-6 py-16 text-center">
            <span className="icon-tile mx-auto h-14 w-14 rounded-2xl">
              <ShoppingBag size={24} aria-hidden="true" />
            </span>
            <p className="mt-4 text-base font-bold text-content">
              No saved items yet
            </p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
              Tap the heart on any product to keep it here for later.
            </p>
            <Link href="/" className="btn btn-md btn-primary mt-5">
              Browse products
            </Link>
          </div>
        ) : (
          <>
            {unavailableCount > 0 && (
              <p className="alert alert-info mt-4 text-xs">
                {formatNumber(unavailableCount)} saved product
                {unavailableCount === 1 ? " is" : "s are"} no longer available
                and {unavailableCount === 1 ? "was" : "were"} hidden.
              </p>
            )}
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
              {products.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  isFavorite
                  isLoggedIn
                />
              ))}
            </div>
          </>
        )}
      </div>
    </main>
  );
}

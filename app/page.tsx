import type { Metadata } from "next";
import { Suspense } from "react";

import Catalog from "@/components/storefront/Catalog";
import CatalogSkeleton from "@/components/storefront/CatalogSkeleton";
import BuyAgainRail from "@/components/storefront/BuyAgainRail";
import HomeHero from "@/components/storefront/HomeHero";
import SiteFooter from "@/components/storefront/SiteFooter";
import StickyCartBar from "@/components/storefront/StickyCartBar";
import { createClient } from "@/lib/supabase/server";
import { normalizeCatalogQuery } from "@/lib/utils/catalog";
import type { PublicProductViewRow } from "@/types/database";

export const metadata: Metadata = {
  title: "ZingoDelivery · Fresh groceries delivered in Chittagong",
  description:
    "Order fresh groceries and household essentials across Chittagong. Cash on delivery, transparent BDT pricing, no cards.",
};

export default async function StorefrontHome({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    category?: string;
    sort?: string;
  }>;
}) {
  const query = normalizeCatalogQuery(await searchParams);
  const supabase = await createClient();

  const [categoriesResult, zonesResult] = await Promise.all([
    supabase
      .from("categories")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    supabase
      .from("zones")
      .select("name, min_order_amount, free_delivery_min")
      .eq("is_open", true),
  ]);

  const categories = categoriesResult.data ?? [];
  const openZones = zonesResult.data ?? [];
  const shellFailed =
    Boolean(categoriesResult.error) || Boolean(zonesResult.error);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  let buyAgainProducts: PublicProductViewRow[] = [];

  if (user) {
    const { data: recentOrders } = await supabase
      .from("orders")
      .select("id")
      .eq("customer_id", user.id)
      .order("created_at", { ascending: false })
      .limit(5);

    const orderIds = (recentOrders ?? []).map((order) => order.id);

    if (orderIds.length > 0) {
      const { data: recentItems } = await supabase
        .from("order_items")
        .select("product_id")
        .in("order_id", orderIds);

      const productIds = [
        ...new Set(
          (recentItems ?? [])
            .map((item) => item.product_id)
            .filter((value): value is string => typeof value === "string"),
        ),
      ];

      if (productIds.length > 0) {
        const { data: productRows } = await supabase
          .from("public_products_view")
          .select("*")
          .in("id", productIds)
          .eq("status", "published")
          .gt("available_stock", 0);

        const rank = new Map(productIds.map((id, index) => [id, index]));
        buyAgainProducts = (productRows ?? [])
          .sort((a, b) => (rank.get(a.id) ?? 99) - (rank.get(b.id) ?? 99))
          .slice(0, 8);
      }
    }
  }

  return (
    <main className="min-h-[calc(100dvh-4rem)] bg-canvas pb-36 sm:pb-32">
      <HomeHero query={query} openZones={openZones} />

      {shellFailed && (
        <div className="container-page pt-4">
          <p role="alert" className="alert alert-error">
            Some storefront details could not be loaded. Refresh the page to
            try again.
          </p>
        </div>
      )}

      <BuyAgainRail products={buyAgainProducts} />

      <div className="container-page">
        <Suspense
          key={`${query.q}|${query.category}|${query.sort}`}
          fallback={<CatalogSkeleton showRail={categories.length > 0} />}
        >
          <Catalog categories={categories} query={query} />
        </Suspense>
      </div>

      <SiteFooter />
      <StickyCartBar />
    </main>
  );
}

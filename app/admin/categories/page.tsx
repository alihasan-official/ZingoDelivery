import { Package } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import CategoryManager from "@/components/admin/categories/CategoryManager";
import PageHeader from "@/components/admin/PageHeader";
import { requireAdmin } from "@/lib/auth/require-admin";
import { adminButtonSecondary } from "@/lib/ui/admin";
import type { CategoryRow } from "@/types/database";

export const metadata: Metadata = { title: "Categories · Zingo Admin" };

export default async function AdminCategoriesPage() {
  const { supabase } = await requireAdmin();

  const [categoriesResult, countRpc, schemaProbe] = await Promise.all([
    supabase
      .from("categories")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    supabase.rpc("get_admin_category_product_counts"),
    supabase.from("categories").select("parent_id").limit(1),
  ]);

  let productCounts: Record<string, number> = {};

  if (!countRpc.error) {
    for (const row of countRpc.data ?? []) {
      productCounts[row.category_id] = Number(row.product_count);
    }
  } else {
    // Fallback for projects that have not applied migration 041 yet. This
    // only loads category ids, so it stays small even with a large catalog.
    const { data: products } = await supabase
      .from("products")
      .select("category_id");

    for (const product of products ?? []) {
      if (!product.category_id) {
        continue;
      }
      productCounts[product.category_id] =
        (productCounts[product.category_id] ?? 0) + 1;
    }
  }

  const categories = (categoriesResult.data ?? []) as CategoryRow[];
  const loadError = schemaProbe.error
    ? schemaProbe.error.message
    : categoriesResult.error?.message ?? null;

  return (
    <div>
      <PageHeader
        eyebrow="Catalog"
        title="Category management"
        description="Build unlimited nested aisles, add images and featured flags, and control the order customers see."
        action={
          <Link href="/admin/products" className={adminButtonSecondary}>
            <Package size={15} aria-hidden="true" />
            Product management
          </Link>
        }
      />

      <CategoryManager
        categories={categories}
        productCounts={productCounts}
        loadError={loadError}
      />
    </div>
  );
}

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  buildCatalogCleanupPlan,
  type CatalogCleanupPlan,
  type CleanupCategory,
  type CleanupProduct,
} from "@/lib/catalog/cleanup";
import { friendlyDbError } from "@/lib/supabase/errors";
import type { Database, ProductStatus } from "@/types/database";

const PAGE_SIZE = 1000;

type TypedSupabase = SupabaseClient<Database>;

type CleanupData = {
  plan: CatalogCleanupPlan | null;
  error: string | null;
};

async function loadCategories(
  supabase: TypedSupabase,
): Promise<{ categories: CleanupCategory[]; error: string | null }> {
  const categories: CleanupCategory[] = [];

  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("categories")
      .select(
        "id, name, slug, parent_id, is_active, is_featured, description, image_url, sort_order, taxonomy_key",
      )
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      return { categories: [], error: friendlyDbError(error) };
    }

    categories.push(...((data ?? []) as CleanupCategory[]));
    if (!data || data.length < PAGE_SIZE) {
      break;
    }
  }

  return { categories, error: null };
}

async function loadProducts(
  supabase: TypedSupabase,
): Promise<{ products: CleanupProduct[]; error: string | null }> {
  const products: CleanupProduct[] = [];

  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("products")
      .select(
        "id, name, category_id, status, selling_price, unit_label, brand, tags, source_key, image_url, created_at, merged_into_product_id",
      )
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      return { products: [], error: friendlyDbError(error) };
    }

    products.push(
      ...((data ?? []) as Array<
        Omit<CleanupProduct, "status" | "selling_price"> & {
          status: ProductStatus;
          selling_price: number;
        }
      >),
    );
    if (!data || data.length < PAGE_SIZE) {
      break;
    }
  }

  return { products, error: null };
}

async function loadAvailableStock(
  supabase: TypedSupabase,
): Promise<Record<string, number>> {
  const stock: Record<string, number> = {};

  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("inventory_sources")
      .select("product_id, stock_qty, reserved_qty")
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      // Stock only ranks duplicates and warns about archived stock. A failure
      // here must never block the cleanup preview or the cleanup itself.
      break;
    }

    for (const row of data ?? []) {
      stock[row.product_id] =
        (stock[row.product_id] ?? 0) +
        Math.max(0, Number(row.stock_qty) - Number(row.reserved_qty));
    }

    if (!data || data.length < PAGE_SIZE) {
      break;
    }
  }

  return stock;
}

/**
 * Load every category, product and stock level and turn it into the same
 * deterministic cleanup plan the admin page previews. The action calls this
 * again before applying, so a stale browser can never make the server touch a
 * row that no longer matches the current catalog.
 */
export async function loadCatalogCleanupData(
  supabase: TypedSupabase,
): Promise<CleanupData> {
  const [categoriesResult, productsResult] = await Promise.all([
    loadCategories(supabase),
    loadProducts(supabase),
  ]);

  if (categoriesResult.error || productsResult.error) {
    return {
      plan: null,
      error:
        categoriesResult.error ??
        productsResult.error ??
        "The catalog could not be loaded.",
    };
  }

  const availableStockByProduct = await loadAvailableStock(supabase);

  return {
    plan: buildCatalogCleanupPlan({
      categories: categoriesResult.categories,
      products: productsResult.products,
      availableStockByProduct,
    }),
    error: null,
  };
}

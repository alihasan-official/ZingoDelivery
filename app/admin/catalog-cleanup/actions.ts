"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/auth/require-admin";
import type {
  CatalogCleanupPlan,
} from "@/lib/catalog/cleanup";
import { loadCatalogCleanupData } from "@/lib/catalog/cleanupServer";
import type { MainCategoryKey } from "@/lib/catalog/taxonomy";
import { friendlyDbError } from "@/lib/supabase/errors";
import type { CatalogCleanupMode, Database, Json } from "@/types/database";

export type CatalogCleanupActionResult = {
  error: string | null;
  success: string | null;
};

const CLEANUP_PAGE = "/admin/catalog-cleanup";

type TypedSupabase = SupabaseClient<Database>;

type CleanupOutcome = {
  categoriesCreated: number;
  categoriesAdopted: number;
  categoriesMerged: number;
  productsMoved: number;
  duplicatesArchived: number;
};

function parseMode(value: FormDataEntryValue | null): CatalogCleanupMode {
  return value === "categories" || value === "products" ? value : "full";
}

function revalidateCatalogSurfaces(): void {
  revalidatePath(CLEANUP_PAGE);
  revalidatePath("/admin/categories");
  revalidatePath("/admin/products");
  revalidatePath("/admin");
  revalidatePath("/", "layout");
}

async function ensureMainCategories(
  supabase: TypedSupabase,
  plan: CatalogCleanupPlan,
  outcome: CleanupOutcome,
): Promise<Map<MainCategoryKey, string>> {
  const keeperIdByKey = new Map<MainCategoryKey, string>();
  const targetKeys = new Set(plan.productMoves.map((move) => move.targetKey));

  for (const main of plan.mainCategories) {
    const needed =
      main.categoryCount > 0 || main.productCount > 0 || targetKeys.has(main.key);
    if (!needed) {
      continue;
    }

    let keeperId = main.keeperId;

    if (!keeperId) {
      const { data, error } = await supabase.rpc("ensure_main_category", {
        p_key: main.key,
        p_name: main.name,
        p_description: main.description,
        p_sort_order: main.sortOrder,
      });

      if (error || !data) {
        throw new Error(
          error
            ? friendlyDbError(error)
            : `Could not create the ${main.name} main category.`,
        );
      }

      keeperId = data;
      outcome.categoriesCreated += 1;
    } else {
      const { data, error } = await supabase.rpc("adopt_main_category", {
        p_category_id: keeperId,
        p_key: main.key,
        p_name: main.name,
        p_description: main.description,
        p_sort_order: main.sortOrder,
      });

      if (error || !data) {
        throw new Error(
          error
            ? friendlyDbError(error)
            : `Could not prepare the ${main.name} main category.`,
        );
      }

      if (data !== keeperId) {
        // A previous partial run already owns this key. Fold the planned
        // keeper into that row along with the other duplicates.
        outcome.categoriesMerged += 1;
      } else {
        outcome.categoriesAdopted += 1;
      }
      keeperId = data;
    }

    keeperIdByKey.set(main.key, keeperId);

    const sourceIds = main.sourceCategoryIds.filter(
      (sourceId) => sourceId !== keeperId,
    );
    if (sourceIds.length === 0) {
      continue;
    }

    const { error: mergeError } = await supabase.rpc(
      "merge_catalog_categories",
      {
        p_source_ids: sourceIds,
        p_target_id: keeperId,
      },
    );

    if (mergeError) {
      throw new Error(friendlyDbError(mergeError));
    }

    outcome.categoriesMerged += sourceIds.length;
  }

  return keeperIdByKey;
}

async function moveProducts(
  supabase: TypedSupabase,
  plan: CatalogCleanupPlan,
  keeperIdByKey: ReadonlyMap<MainCategoryKey, string>,
  outcome: CleanupOutcome,
): Promise<void> {
  const idsByTarget = new Map<MainCategoryKey, string[]>();

  for (const move of plan.productMoves) {
    const keeperId = keeperIdByKey.get(move.targetKey);
    if (!keeperId) {
      continue;
    }
    const ids = idsByTarget.get(move.targetKey) ?? [];
    ids.push(move.productId);
    idsByTarget.set(move.targetKey, ids);
  }

  for (const [key, productIds] of idsByTarget) {
    const keeperId = keeperIdByKey.get(key);
    if (!keeperId || productIds.length === 0) {
      continue;
    }

    const { data, error } = await supabase
      .from("products")
      .update({ category_id: keeperId })
      .in("id", productIds)
      .select("id");

    if (error) {
      throw new Error(friendlyDbError(error));
    }

    outcome.productsMoved += data?.length ?? productIds.length;
  }
}

async function archiveDuplicates(
  supabase: TypedSupabase,
  plan: CatalogCleanupPlan,
  outcome: CleanupOutcome,
): Promise<void> {
  for (const group of plan.duplicateProducts) {
    if (group.drops.length === 0) {
      continue;
    }

    const { error } = await supabase.rpc("archive_duplicate_products", {
      p_keep_id: group.keep.id,
      p_drop_ids: group.drops.map((drop) => drop.id),
    });

    if (error) {
      throw new Error(friendlyDbError(error));
    }

    outcome.duplicatesArchived += group.drops.length;
  }
}

function describeOutcome(
  mode: CatalogCleanupMode,
  outcome: CleanupOutcome,
): string {
  const parts: string[] = [];

  if (outcome.categoriesCreated > 0) {
    parts.push(
      `${outcome.categoriesCreated} main ${
        outcome.categoriesCreated === 1 ? "category" : "categories"
      } created`,
    );
  }
  if (outcome.categoriesAdopted > 0) {
    parts.push(
      `${outcome.categoriesAdopted} existing ${
        outcome.categoriesAdopted === 1 ? "root" : "roots"
      } adopted`,
    );
  }
  if (outcome.categoriesMerged > 0) {
    parts.push(
      `${outcome.categoriesMerged} duplicate ${
        outcome.categoriesMerged === 1 ? "category" : "categories"
      } merged`,
    );
  }
  if (outcome.productsMoved > 0) {
    parts.push(
      `${outcome.productsMoved} ${
        outcome.productsMoved === 1 ? "product" : "products"
      } moved`,
    );
  }
  if (outcome.duplicatesArchived > 0) {
    parts.push(
      `${outcome.duplicatesArchived} duplicate ${
        outcome.duplicatesArchived === 1 ? "product" : "products"
      } archived`,
    );
  }

  if (parts.length === 0) {
    return mode === "categories"
      ? "Categories are already clean — every main aisle has a single root."
      : mode === "products"
        ? "Products are already clean — no duplicates or misfiled items found."
        : "Catalog is already clean — no duplicate categories or products found.";
  }

  return `Cleanup complete: ${parts.join(", ")}.`;
}

export async function runCatalogCleanup(
  _previous: CatalogCleanupActionResult,
  formData: FormData,
): Promise<CatalogCleanupActionResult> {
  const { supabase, user } = await requireAdmin();
  const mode = parseMode(formData.get("mode"));

  const { plan, error: loadError } = await loadCatalogCleanupData(supabase);

  if (!plan) {
    return {
      error: `Catalog cleanup needs migration 051_catalog_taxonomy_cleanup.sql. Apply it, then retry. (${
        loadError ?? "The catalog could not be loaded."
      })`,
      success: null,
    };
  }

  const outcome: CleanupOutcome = {
    categoriesCreated: 0,
    categoriesAdopted: 0,
    categoriesMerged: 0,
    productsMoved: 0,
    duplicatesArchived: 0,
  };

  try {
    let keeperIdByKey: Map<MainCategoryKey, string>;

    if (mode === "categories" || mode === "full") {
      keeperIdByKey = await ensureMainCategories(supabase, plan, outcome);
    } else {
      keeperIdByKey = new Map();
      for (const main of plan.mainCategories) {
        if (main.keeperId) {
          keeperIdByKey.set(main.key, main.keeperId);
        }
      }
    }

    if (mode === "products" || mode === "full") {
      await moveProducts(supabase, plan, keeperIdByKey, outcome);
      await archiveDuplicates(supabase, plan, outcome);
    }

    const summary: Json = {
      mode,
      categories_before: plan.stats.categoryCountBefore,
      categories_after: plan.stats.categoryCountAfter,
      main_categories: plan.stats.mainCategoryCount,
      categories_created: outcome.categoriesCreated,
      categories_adopted: outcome.categoriesAdopted,
      categories_merged: outcome.categoriesMerged,
      products_moved: outcome.productsMoved,
      duplicate_groups: plan.stats.duplicateGroups,
      duplicate_products_archived: outcome.duplicatesArchived,
    };

    const { error: logError } = await supabase
      .from("catalog_cleanup_runs")
      .insert({ created_by: user.id, mode, summary });

    if (logError) {
      throw new Error(friendlyDbError(logError));
    }
  } catch (error) {
    revalidateCatalogSurfaces();
    return {
      error:
        error instanceof Error
          ? error.message
          : "The catalog cleanup could not be completed.",
      success: null,
    };
  }

  revalidateCatalogSurfaces();
  return { error: null, success: describeOutcome(mode, outcome) };
}

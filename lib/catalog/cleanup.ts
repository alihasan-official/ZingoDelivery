import type { ProductStatus } from "@/types/database";

import {
  MAIN_CATEGORIES,
  type MainCategoryDefinition,
  type MainCategoryKey,
  matchMainCategoryPath,
  matchProductCategory,
  normalizeTaxonomyText,
} from "@/lib/catalog/taxonomy";

/**
 * Pure planning for the automatic catalog cleanup. The admin page renders the
 * plan, and the server action rebuilds the same plan from the database before
 * applying it, so a stale browser can never invent categories or products.
 */

export type CleanupCategory = {
  id: string;
  name: string;
  slug: string;
  parent_id: string | null;
  is_active: boolean;
  is_featured: boolean;
  description: string | null;
  image_url: string | null;
  sort_order: number;
  taxonomy_key: string | null;
};

export type CleanupProduct = {
  id: string;
  name: string;
  category_id: string | null;
  status: ProductStatus;
  selling_price: number;
  unit_label: string;
  brand: string | null;
  tags: string[];
  source_key: string | null;
  image_url: string | null;
  created_at: string;
  merged_into_product_id: string | null;
};

export type CleanupPlanInput = {
  categories: readonly CleanupCategory[];
  products: readonly CleanupProduct[];
  availableStockByProduct?: Readonly<Record<string, number>>;
};

export type MainCategoryPlan = {
  key: MainCategoryKey;
  name: string;
  description: string;
  sortOrder: number;
  keeperId: string | null;
  /** Slug stays unchanged when an existing root is adopted. */
  keeperSlug: string | null;
  existingCategoryIds: string[];
  sourceCategoryIds: string[];
  categoryCount: number;
  productCount: number;
  needsCreate: boolean;
};

export type CategoryMergePlan = {
  key: MainCategoryKey;
  keeperId: string | null;
  sourceIds: string[];
};

export type ProductMovePlan = {
  productId: string;
  name: string;
  fromCategoryId: string | null;
  fromCategoryName: string;
  targetKey: MainCategoryKey;
  targetName: string;
  kind: "uncategorized" | "unclassified" | "name-override";
  confidence: number;
};

export type DuplicateProductSummary = {
  id: string;
  name: string;
  status: ProductStatus;
  selling_price: number;
  unit_label: string;
  brand: string | null;
  image_url: string | null;
  categoryName: string;
  availableStock: number;
  tags: string[];
  attributes: Record<string, string>;
};

export type DuplicateProductGroup = {
  key: string;
  keep: DuplicateProductSummary;
  drops: DuplicateProductSummary[];
  confidence: number;
  priceMismatch: boolean;
  stockWarning: boolean;
  combinedStock: number;
  mergedAttributes: Record<string, string>;
  bestImageUrl: string | null;
};

export type CleanupStats = {
  categoryCountBefore: number;
  categoryCountAfter: number;
  mainCategoryCount: number;
  categoriesToMerge: number;
  productsToMove: number;
  duplicateGroups: number;
  duplicateProductsToArchive: number;
  unclassifiedProducts: number;
  adoptedRoots: number;
  newRoots: number;
};

export type CatalogCleanupPlan = {
  mainCategories: MainCategoryPlan[];
  categoryMerges: CategoryMergePlan[];
  productMoves: ProductMovePlan[];
  duplicateProducts: DuplicateProductGroup[];
  stats: CleanupStats;
};

type CategoryPath = {
  names: string[];
};

const BRANDLESS_GROUP = "::brandless::";

function buildCategoryPaths(
  categories: readonly CleanupCategory[],
): Map<string, CategoryPath> {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const paths = new Map<string, CategoryPath>();

  for (const category of categories) {
    const names: string[] = [];
    const seen = new Set<string>();
    let current: CleanupCategory | undefined = category;

    while (current && !seen.has(current.id) && names.length < 100) {
      seen.add(current.id);
      names.unshift(current.name);
      current = current.parent_id ? byId.get(current.parent_id) : undefined;
    }

    paths.set(category.id, { names });
  }

  return paths;
}

function targetKeyForCategory(
  category: CleanupCategory,
  path: CategoryPath,
): MainCategoryKey {
  const explicit = category.taxonomy_key;
  if (
    explicit &&
    MAIN_CATEGORIES.some((definition) => definition.key === explicit)
  ) {
    return explicit as MainCategoryKey;
  }

  const match = matchMainCategoryPath(path.names);
  return match?.key ?? "other";
}

function directProductCounts(
  products: readonly CleanupProduct[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const product of products) {
    if (!product.category_id || product.merged_into_product_id) {
      continue;
    }
    counts.set(product.category_id, (counts.get(product.category_id) ?? 0) + 1);
  }
  return counts;
}

function childCategoryIds(
  categories: readonly CleanupCategory[],
): Map<string, string[]> {
  const children = new Map<string, string[]>();
  for (const category of categories) {
    if (!category.parent_id) {
      continue;
    }
    const list = children.get(category.parent_id) ?? [];
    list.push(category.id);
    children.set(category.parent_id, list);
  }
  return children;
}

function buildSubtreeProductCounts(
  categories: readonly CleanupCategory[],
  products: readonly CleanupProduct[],
): Map<string, number> {
  const direct = directProductCounts(products);
  const children = childCategoryIds(categories);
  const totals = new Map<string, number>();
  const visiting = new Set<string>();

  const total = (categoryId: string): number => {
    const cached = totals.get(categoryId);
    if (cached !== undefined) {
      return cached;
    }
    if (visiting.has(categoryId)) {
      return 0;
    }
    visiting.add(categoryId);
    let sum = direct.get(categoryId) ?? 0;
    for (const childId of children.get(categoryId) ?? []) {
      sum += total(childId);
    }
    visiting.delete(categoryId);
    totals.set(categoryId, sum);
    return sum;
  };

  for (const category of categories) {
    total(category.id);
  }
  return totals;
}

function isTopLevel(
  category: CleanupCategory,
  byId: ReadonlyMap<string, CleanupCategory>,
): boolean {
  return !category.parent_id || !byId.has(category.parent_id);
}

function isCanonicalOrAdoptable(
  category: CleanupCategory,
  definition: MainCategoryDefinition,
): boolean {
  if (category.taxonomy_key === definition.key) {
    return true;
  }
  if (definition.key === "other") {
    return [
      "other",
      "misc",
      "miscellaneous",
      "uncategorized",
      "uncategorised",
    ].includes(normalizeTaxonomyText(category.name));
  }
  return (
    normalizeTaxonomyText(category.name) ===
    normalizeTaxonomyText(definition.name)
  );
}

function directNameScore(category: CleanupCategory): number {
  const match = matchMainCategoryPath([category.name]);
  return match?.score ?? 0;
}

function chooseKeeper(
  definition: MainCategoryDefinition,
  candidates: readonly CleanupCategory[],
  productTotals: ReadonlyMap<string, number>,
): CleanupCategory | null {
  if (candidates.length === 0) {
    return null;
  }

  const adoptable = candidates.filter((category) =>
    isCanonicalOrAdoptable(category, definition),
  );
  if (adoptable.length > 0) {
    return [...adoptable].sort((a, b) => {
      const aProducts = productTotals.get(a.id) ?? 0;
      const bProducts = productTotals.get(b.id) ?? 0;
      if (aProducts !== bProducts) {
        return bProducts - aProducts;
      }
      return a.name.localeCompare(b.name, "en", { sensitivity: "base" });
    })[0];
  }

  // "Other" is a real aisle only when the catalog already has one. Otherwise
  // a fresh, empty root is clearer than renaming a supplier collection such
  // as "New Arrival" or a shop-name root into "Other".
  if (definition.key === "other") {
    return null;
  }

  const ranked = [...candidates].sort((a, b) => {
    const aName = directNameScore(a);
    const bName = directNameScore(b);
    if (aName !== bName) {
      return bName - aName;
    }
    const aProducts = productTotals.get(a.id) ?? 0;
    const bProducts = productTotals.get(b.id) ?? 0;
    if (aProducts !== bProducts) {
      return bProducts - aProducts;
    }
    return a.name.localeCompare(b.name, "en", { sensitivity: "base" });
  });

  return ranked[0] ?? null;
}

const STATUS_RANK: Record<ProductStatus, number> = {
  published: 5,
  out_of_stock: 4,
  draft: 3,
  unavailable: 2,
  discontinued: 1,
};

function productRank(
  product: CleanupProduct,
  availableStockByProduct: Readonly<Record<string, number>>,
): number {
  let score = STATUS_RANK[product.status] * 100;
  if (product.image_url) {
    score += 20;
  }
  if (product.source_key) {
    score += 15;
  }
  if (product.selling_price > 0) {
    score += 10;
  }
  if ((availableStockByProduct[product.id] ?? 0) > 0) {
    score += 5;
  }
  return score;
}

function brandClusterKey(product: CleanupProduct): string {
  const brand = normalizeTaxonomyText(product.brand ?? "");
  return brand || BRANDLESS_GROUP;
}

function buildDuplicateGroups(
  products: readonly CleanupProduct[],
  categoryNameById: ReadonlyMap<string, string>,
  availableStockByProduct: Readonly<Record<string, number>>,
): DuplicateProductGroup[] {
  const byNameAndUnit = new Map<string, CleanupProduct[]>();

  for (const product of products) {
    if (product.status === "discontinued" || product.merged_into_product_id) {
      continue;
    }
    const name = normalizeTaxonomyText(product.name);
    const unit = normalizeTaxonomyText(product.unit_label);
    if (name.length < 4) {
      continue;
    }
    const key = `${name}|${unit}`;
    const list = byNameAndUnit.get(key) ?? [];
    list.push(product);
    byNameAndUnit.set(key, list);
  }

  const groups: DuplicateProductGroup[] = [];

  for (const [key, candidates] of byNameAndUnit) {
    if (candidates.length < 2) {
      continue;
    }

    const byBrand = new Map<string, CleanupProduct[]>();
    for (const product of candidates) {
      const brandKey = brandClusterKey(product);
      const list = byBrand.get(brandKey) ?? [];
      list.push(product);
      byBrand.set(brandKey, list);
    }

    // Website imports often have one row with a brand and one without. Treat
    // the brand-less row as part of the largest branded cluster instead of
    // losing the duplicate.
    const brandless = byBrand.get(BRANDLESS_GROUP) ?? [];
    byBrand.delete(BRANDLESS_GROUP);
    if (brandless.length > 0) {
      const largest = [...byBrand.entries()].sort(
        (a, b) => b[1].length - a[1].length,
      )[0];
      if (largest) {
        largest[1].push(...brandless);
      } else {
        groups.push(
          makeDuplicateGroup(key, brandless, categoryNameById, availableStockByProduct),
        );
        continue;
      }
    }

    for (const cluster of byBrand.values()) {
      if (cluster.length >= 2) {
        groups.push(
          makeDuplicateGroup(key, cluster, categoryNameById, availableStockByProduct),
        );
      }
    }
  }

  // Second pass: fuzzy token similarity for near-duplicate names with typos.
  const seenIds = new Set<string>();
  for (const group of groups) {
    seenIds.add(group.keep.id);
    for (const drop of group.drops) {
      seenIds.add(drop.id);
    }
  }

  const bucketsByUnit = new Map<string, CleanupProduct[]>();
  for (const product of products) {
    if (
      product.status === "discontinued" ||
      product.merged_into_product_id ||
      seenIds.has(product.id)
    ) {
      continue;
    }
    const name = normalizeTaxonomyText(product.name);
    if (name.length < 4) {
      continue;
    }
    const unit = normalizeTaxonomyText(product.unit_label);
    const list = bucketsByUnit.get(unit) ?? [];
    list.push(product);
    bucketsByUnit.set(unit, list);
  }

  for (const [unit, bucket] of [...bucketsByUnit.entries()].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const ordered = [...bucket].sort(
      (a, b) =>
        a.name.localeCompare(b.name, "en", { sensitivity: "base" }) ||
        a.id.localeCompare(b.id),
    );

    for (let index = 0; index < ordered.length; index += 1) {
      const seed = ordered[index];
      if (!seed || seenIds.has(seed.id)) {
        continue;
      }
      const seedName = normalizeTaxonomyText(seed.name);
      const seedBrand = brandClusterKey(seed);
      const cluster: CleanupProduct[] = [seed];

      for (let next = index + 1; next < ordered.length; next += 1) {
        const candidate = ordered[next];
        if (!candidate || seenIds.has(candidate.id)) {
          continue;
        }
        const candidateBrand = brandClusterKey(candidate);
        if (
          seedBrand !== BRANDLESS_GROUP &&
          candidateBrand !== BRANDLESS_GROUP &&
          seedBrand !== candidateBrand
        ) {
          continue;
        }
        const similarity = fuzzySimilarity(
          seedName,
          normalizeTaxonomyText(candidate.name),
        );
        if (similarity < 0.85) {
          continue;
        }
        cluster.push(candidate);
        seenIds.add(candidate.id);
      }

      if (cluster.length >= 2) {
        seenIds.add(seed.id);
        groups.push(
          makeDuplicateGroup(
            `${seedName}|${unit}`,
            cluster,
            categoryNameById,
            availableStockByProduct,
          ),
        );
      }
    }
  }

  return groups.sort((a, b) => {
    if (a.drops.length !== b.drops.length) {
      return b.drops.length - a.drops.length;
    }
    return a.keep.name.localeCompare(b.keep.name, "en", {
      sensitivity: "base",
    });
  });
}

function tokenSet(text: string): Set<string> {
  return new Set(text.toLowerCase().split(/\s+/).filter((t) => t.length >= 2));
}

function fuzzySimilarity(a: string, b: string): number {
  const sa = tokenSet(a);
  const sb = tokenSet(b);
  if (sa.size === 0 || sb.size === 0) return 0;
  const intersection = new Set([...sa].filter((x) => sb.has(x))).size;
  const union = new Set([...sa, ...sb]).size;
  return union > 0 ? intersection / union : 0;
}

function productConfidence(keeper: CleanupProduct, drops: CleanupProduct[], availableStockByProduct: Readonly<Record<string, number>>): number {
  const baseScore = productRank(keeper, availableStockByProduct);
  if (drops.length === 0) return Math.min(baseScore, 100);

  const dropAvg = drops.reduce((sum, p) => sum + productRank(p, availableStockByProduct), 0) / drops.length;
  const keeperGap = baseScore - dropAvg;
  // Larger gap → more confident this is the "best" row.
  const gapScore = Math.max(0, Math.min(100, baseScore / 2 + 30 - keeperGap));
  // Small similarity gap → less confident.
  const nameOverlap = drops.reduce((sum, p) => sum + fuzzySimilarity(keeper.name, p.name), 0) / drops.length;
  const similarityPenalty = Math.max(0, 30 * (1 - nameOverlap));
  return Math.max(0, Math.min(100, gapScore - similarityPenalty));
}

function mergeAttributes(keeper: CleanupProduct, drops: CleanupProduct[]): Record<string, string> {
  const merged: Record<string, string> = { brand: keeper.brand ?? "" };
  for (const drop of drops) {
    if (drop.brand && drop.brand !== merged.brand) {
      merged.brand = `${merged.brand} + ${drop.brand}`;
    }
    // If product has tags, carry them across (supplied via tags field).
  }
  return merged;
}

function combineStock(
  keeper: CleanupProduct,
  drops: CleanupProduct[],
  availableStockByProduct: Readonly<Record<string, number>>,
): number {
  const keeperStock = availableStockByProduct[keeper.id] ?? 0;
  const dropStock = drops.reduce((sum, p) => sum + (availableStockByProduct[p.id] ?? 0), 0);
  return Math.max(keeperStock, dropStock);
}

function pickBestImage(keeper: CleanupProduct, drops: CleanupProduct[]): string | null {
  const images = drops.map((p) => p.image_url).filter(Boolean) as string[];
  if (images.length === 0) return keeper.image_url ?? null;
  // Prefer image with longest URL path (often highest resolution); fall back to keeper.
  images.sort((a, b) => b.length - a.length);
  return images[0] ?? null;
}

function makeDuplicateGroup(
  key: string,
  cluster: CleanupProduct[],
  categoryNameById: ReadonlyMap<string, string>,
  availableStockByProduct: Readonly<Record<string, number>>,
): DuplicateProductGroup {
  const ranked = [...cluster].sort((a, b) => {
    const rank = productRank(b, availableStockByProduct) - productRank(a, availableStockByProduct);
    if (rank !== 0) {
      return rank;
    }
    return a.created_at.localeCompare(b.created_at);
  });

  const [keep, ...drops] = ranked;
  const confidence = productConfidence(keep, drops, availableStockByProduct);

  const toSummary = (product: CleanupProduct): DuplicateProductSummary => ({
    id: product.id,
    name: product.name,
    status: product.status,
    selling_price: product.selling_price,
    unit_label: product.unit_label,
    brand: product.brand,
    image_url: product.image_url,
    categoryName: product.category_id
      ? categoryNameById.get(product.category_id) ?? "Uncategorized"
      : "Uncategorized",
    availableStock: availableStockByProduct[product.id] ?? 0,
    tags: product.tags ?? [],
    attributes: { brand: product.brand ?? "" },
  });

  const mergedAttrs = mergeAttributes(keep, drops);
  const combinedStock = combineStock(keep, drops, availableStockByProduct);
  const bestImage = pickBestImage(keep, drops);
  const prices = new Set(cluster.map((product) => product.selling_price));

  return {
    key,
    keep: toSummary(keep),
    drops: drops.map(toSummary),
    confidence: Math.round(confidence * 100) / 100,
    priceMismatch: prices.size > 1,
    stockWarning: drops.some(
      (product) => (availableStockByProduct[product.id] ?? 0) > 0,
    ),
    combinedStock,
    mergedAttributes: mergedAttrs,
    bestImageUrl: bestImage,
  };
}

export function buildCatalogCleanupPlan(
  input: CleanupPlanInput,
): CatalogCleanupPlan {
  const { categories, products } = input;
  const availableStockByProduct = input.availableStockByProduct ?? {};
  const byId = new Map(categories.map((category) => [category.id, category]));
  const paths = buildCategoryPaths(categories);
  const productTotals = buildSubtreeProductCounts(categories, products);

  const targetKeyByCategoryId = new Map<string, MainCategoryKey>();
  for (const category of categories) {
    targetKeyByCategoryId.set(
      category.id,
      targetKeyForCategory(category, paths.get(category.id) ?? { names: [] }),
    );
  }

  const categoriesByKey = new Map<MainCategoryKey, CleanupCategory[]>();
  for (const category of categories) {
    const key = targetKeyByCategoryId.get(category.id) ?? "other";
    const list = categoriesByKey.get(key) ?? [];
    list.push(category);
    categoriesByKey.set(key, list);
  }

  const mainCategories: MainCategoryPlan[] = [];
  const categoryMerges: CategoryMergePlan[] = [];

  for (const definition of MAIN_CATEGORIES) {
    const all = categoriesByKey.get(definition.key) ?? [];
    const topLevel = all.filter((category) => isTopLevel(category, byId));
    const keeper = chooseKeeper(definition, topLevel, productTotals);
    const sourceCategoryIds = all
      .filter((category) => category.id !== keeper?.id)
      .map((category) => category.id);

    const assignedProducts = products.filter((product) => {
      if (!product.category_id || product.merged_into_product_id) {
        return false;
      }
      return (
        (targetKeyByCategoryId.get(product.category_id) ?? "other") ===
        definition.key
      );
    });

    const plan: MainCategoryPlan = {
      key: definition.key,
      name: definition.name,
      description: definition.description,
      sortOrder: definition.sortOrder,
      keeperId: keeper?.id ?? null,
      keeperSlug: keeper?.slug ?? null,
      existingCategoryIds: all.map((category) => category.id),
      sourceCategoryIds,
      categoryCount: all.length,
      productCount: assignedProducts.length,
      needsCreate: !keeper,
    };

    mainCategories.push(plan);
    categoryMerges.push({
      key: definition.key,
      keeperId: plan.keeperId,
      sourceIds: plan.sourceCategoryIds,
    });
  }

  const categoryNameById = new Map(
    categories.map((category) => [category.id, category.name]),
  );

  const productMoves: ProductMovePlan[] = [];
  for (const product of products) {
    if (product.status === "discontinued" || product.merged_into_product_id) {
      continue;
    }

    const currentKey = product.category_id
      ? targetKeyByCategoryId.get(product.category_id) ?? "other"
      : "other";
    const path = product.category_id
      ? paths.get(product.category_id)?.names ?? []
      : [];
    const match = matchProductCategory(product.name, {
      brand: product.brand,
      tags: product.tags,
      categoryPath: path,
    });
    const targetKey = match?.key ?? currentKey;
    if (targetKey === currentKey) {
      continue;
    }

    const definition = MAIN_CATEGORIES.find((item) => item.key === targetKey);
    if (!definition) {
      continue;
    }

    productMoves.push({
      productId: product.id,
      name: product.name,
      fromCategoryId: product.category_id,
      fromCategoryName: product.category_id
        ? categoryNameById.get(product.category_id) ?? "Uncategorized"
        : "Uncategorized",
      targetKey,
      targetName: definition.name,
      kind: !product.category_id
        ? "uncategorized"
        : currentKey === "other"
          ? "unclassified"
          : "name-override",
      confidence: match?.score ?? 0,
    });
  }

  const duplicateProducts = buildDuplicateGroups(
    products,
    categoryNameById,
    availableStockByProduct,
  );

  const mainCategoryCount = mainCategories.filter(
    (plan) => plan.productCount > 0 || plan.categoryCount > 0,
  ).length;
  const categoryCountAfter = mainCategories.filter(
    (plan) => plan.productCount > 0 || plan.categoryCount > 0,
  ).length;

  const stats: CleanupStats = {
    categoryCountBefore: categories.length,
    categoryCountAfter,
    mainCategoryCount,
    categoriesToMerge: categoryMerges.reduce(
      (sum, merge) => sum + merge.sourceIds.length,
      0,
    ),
    productsToMove: productMoves.length,
    duplicateGroups: duplicateProducts.length,
    duplicateProductsToArchive: duplicateProducts.reduce(
      (sum, group) => sum + group.drops.length,
      0,
    ),
    unclassifiedProducts: productMoves.filter(
      (move) => move.kind !== "name-override",
    ).length,
    adoptedRoots: mainCategories.filter(
      (plan) => plan.keeperId !== null,
    ).length,
    newRoots: mainCategories.filter((plan) => plan.needsCreate).length,
  };

  return {
    mainCategories,
    categoryMerges,
    productMoves,
    duplicateProducts,
    stats,
  };
}

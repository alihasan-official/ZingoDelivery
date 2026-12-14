import type { CategoryRow } from "@/types/database";

export type CategoryNode = CategoryRow & {
  children: CategoryNode[];
  depth: number;
  pathLabel: string;
  pathNames: string[];
};

export type FlatCategory = {
  category: CategoryRow;
  depth: number;
  pathLabel: string;
  pathNames: string[];
  pathSlugs: string[];
};

const MAX_HIERARCHY_DEPTH = 100;

export function normalizeCategoryToken(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function sortCategories(a: CategoryRow, b: CategoryRow): number {
  if (a.sort_order !== b.sort_order) {
    return a.sort_order - b.sort_order;
  }
  return a.name.localeCompare(b.name, "en", { sensitivity: "base" });
}

/**
 * Build a stable display tree from a flat category table. Orphaned rows
 * (parent not returned by the query, e.g. a hidden parent in the storefront)
 * are promoted to roots so no product becomes unreachable. Cycles, which the
 * database trigger prevents, are additionally guarded here.
 */
export function buildCategoryTree(categories: CategoryRow[]): CategoryNode[] {
  const byId = new Map<string, CategoryNode>();
  const roots: CategoryNode[] = [];

  for (const category of categories) {
    byId.set(category.id, {
      ...category,
      children: [],
      depth: 0,
      pathLabel: category.name,
      pathNames: [category.name],
    });
  }

  for (const category of categories) {
    const node = byId.get(category.id);
    if (!node) {
      continue;
    }
    const parent =
      category.parent_id && category.parent_id !== category.id
        ? byId.get(category.parent_id)
        : undefined;
    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const seen = new Set<string>();
  const decorate = (node: CategoryNode, depth: number, ancestors: string[]) => {
    if (seen.has(node.id)) {
      return;
    }
    seen.add(node.id);
    node.depth = depth;
    node.pathNames = [...ancestors, node.name];
    node.pathLabel = node.pathNames.join(" / ");
    node.children.sort(sortCategories);
    for (const child of node.children) {
      decorate(child, depth + 1, node.pathNames);
    }
  };

  roots.sort(sortCategories);
  for (const root of roots) {
    decorate(root, 0, []);
  }

  return roots;
}

export function flattenCategoryTree(tree: CategoryNode[]): FlatCategory[] {
  const flat: FlatCategory[] = [];
  const seen = new Set<string>();

  const walk = (nodes: CategoryNode[]) => {
    for (const node of nodes) {
      if (seen.has(node.id)) {
        continue;
      }
      seen.add(node.id);
      flat.push({
        category: node,
        depth: node.depth,
        pathLabel: node.pathLabel,
        pathNames: node.pathNames,
        pathSlugs: node.pathNames.map((name) => normalizeCategoryToken(name)),
      });
      walk(node.children);
    }
  };

  walk(tree);
  return flat;
}

export function flattenCategories(categories: CategoryRow[]): FlatCategory[] {
  return flattenCategoryTree(buildCategoryTree(categories));
}

/** Root → category path. Returns [] when the category is unknown. */
export function categoryPath(
  categories: CategoryRow[],
  categoryId: string,
): CategoryRow[] {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const path: CategoryRow[] = [];
  const seen = new Set<string>();
  let current = byId.get(categoryId);

  while (current && path.length < MAX_HIERARCHY_DEPTH) {
    if (seen.has(current.id)) {
      break;
    }
    seen.add(current.id);
    path.unshift(current);
    current = current.parent_id ? byId.get(current.parent_id) : undefined;
  }

  return path;
}

export function categoryPathNames(
  categories: CategoryRow[],
  categoryId: string,
): string[] {
  return categoryPath(categories, categoryId).map((category) => category.name);
}

/**
 * Roll direct product counts up every ancestor so a parent tile shows the
 * full size of its aisle. Cycle-safe and tolerant of missing parents.
 */
export function aggregateCategoryCounts(
  categories: CategoryRow[],
  directCounts: Record<string, number>,
): Record<string, number> {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const totals: Record<string, number> = {};

  for (const category of categories) {
    const direct = Math.max(0, directCounts[category.id] ?? 0);
    if (direct === 0) {
      continue;
    }
    let current: CategoryRow | undefined = category;
    const seen = new Set<string>();
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      totals[current.id] = (totals[current.id] ?? 0) + direct;
      current = current.parent_id ? byId.get(current.parent_id) : undefined;
    }
  }

  for (const category of categories) {
    totals[category.id] = totals[category.id] ?? 0;
  }

  return totals;
}

/** Category id plus every descendant id. Cycle-safe. */
export function categoryLineageIds(
  categories: CategoryRow[],
  categoryId: string,
): string[] {
  const childrenByParent = new Map<string, string[]>();
  for (const category of categories) {
    if (!category.parent_id) {
      continue;
    }
    const siblings = childrenByParent.get(category.parent_id) ?? [];
    siblings.push(category.id);
    childrenByParent.set(category.parent_id, siblings);
  }

  const ids: string[] = [];
  const queue = [categoryId];
  const seen = new Set<string>();

  while (queue.length > 0) {
    const id = queue.shift();
    if (!id || seen.has(id)) {
      continue;
    }
    seen.add(id);
    ids.push(id);
    queue.push(...(childrenByParent.get(id) ?? []));
  }

  return ids;
}

/**
 * Storefront categories whose full ancestor chain is active. Supabase RLS
 * already hides inactive rows from customers, so this additionally drops
 * active children of an inactive parent.
 */
export function visibleStorefrontCategories(
  categories: CategoryRow[],
): CategoryRow[] {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const visible = new Set<string>();
  const isVisible = (category: CategoryRow): boolean => {
    if (visible.has(category.id)) {
      return true;
    }
    if (!category.is_active) {
      return false;
    }
    if (!category.parent_id) {
      visible.add(category.id);
      return true;
    }
    const parent = byId.get(category.parent_id);
    if (!parent) {
      // Parent was filtered by RLS (inactive); the child must stay hidden.
      return false;
    }
    if (isVisible(parent)) {
      visible.add(category.id);
      return true;
    }
    return false;
  };

  return categories.filter((category) => isVisible(category));
}

export function topLevelCategories(categories: CategoryRow[]): CategoryRow[] {
  const ids = new Set(categories.map((category) => category.id));
  return categories
    .filter(
      (category) =>
        !category.parent_id ||
        category.parent_id === category.id ||
        !ids.has(category.parent_id),
    )
    .sort(sortCategories);
}

export function categoryChildren(
  categories: CategoryRow[],
  parentId: string,
): CategoryRow[] {
  return categories
    .filter((category) => category.parent_id === parentId)
    .sort(sortCategories);
}

export function findCategoryBySlug(
  categories: CategoryRow[],
  slug: string,
): CategoryRow | null {
  return categories.find((category) => category.slug === slug) ?? null;
}

export type CategoryPathResolution = {
  found: CategoryRow | null;
  matchedNames: string[];
  missingSegments: string[];
};

/**
 * Resolve a folder path (e.g. "Beverages / Cold Drinks") against the live
 * category table, matching names or slugs among siblings. Returns the deepest
 * existing node plus the segments still missing beneath it.
 */
export function resolveCategoryPath(
  categories: CategoryRow[],
  segments: string[],
): CategoryPathResolution {
  let parentId: string | null = null;
  let found: CategoryRow | null = null;
  const matchedNames: string[] = [];

  for (let index = 0; index < segments.length; index += 1) {
    const wanted = normalizeCategoryToken(segments[index]);
    if (!wanted) {
      return {
        found,
        matchedNames,
        missingSegments: segments.slice(index).filter(Boolean),
      };
    }

    const match = categories
      .filter((category) => (category.parent_id ?? null) === parentId)
      .sort(sortCategories)
      .find(
        (category) =>
          normalizeCategoryToken(category.name) === wanted ||
          normalizeCategoryToken(category.slug) === wanted,
      );

    if (!match) {
      return {
        found,
        matchedNames,
        missingSegments: segments.slice(index).filter(Boolean),
      };
    }

    found = match;
    parentId = match.id;
    matchedNames.push(match.name);
  }

  return { found, matchedNames, missingSegments: [] };
}

export function categoryDisplayPath(
  categories: CategoryRow[],
  categoryId: string | null,
): string {
  if (!categoryId) {
    return "Uncategorized";
  }
  return (
    categoryPathNames(categories, categoryId).join(" / ") || "Uncategorized"
  );
}

export function nextSiblingSortOrder(
  categories: CategoryRow[],
  parentId: string | null,
): number {
  const siblings = categories.filter(
    (category) => (category.parent_id ?? null) === parentId,
  );
  return siblings.reduce(
    (highest, category) => Math.max(highest, category.sort_order),
    0,
  ) + 10;
}

export function categorySkuPrefix(name: string): string {
  const compact = name.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  return compact.slice(0, 4) || "GEN";
}

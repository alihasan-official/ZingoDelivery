import type { SupabaseClient } from "@supabase/supabase-js";

import { normalizeCategoryToken } from "@/lib/catalog/categories";
import { canonicalMainCategoryName } from "@/lib/catalog/taxonomy";
import { friendlyDbError } from "@/lib/supabase/errors";
import { slugify } from "@/lib/text/slug";
import type { CategoryRow, Database } from "@/types/database";

const MAX_SEGMENTS = 12;

type WorkingCategory = {
  id: string;
  name: string;
  slug: string;
  parent_id: string | null;
  sort_order: number;
};

function siblingKey(parentId: string | null, name: string): string {
  return `${parentId ?? "root"}::${normalizeCategoryToken(name)}`;
}

function nextSortOrder(
  categories: WorkingCategory[],
  parentId: string | null,
): number {
  return (
    categories
      .filter((category) => category.parent_id === parentId)
      .reduce((highest, category) => Math.max(highest, category.sort_order), 0) +
    10
  );
}

function uniqueSlug(
  base: string,
  usedSlugs: Set<string>,
): string {
  const safe = slugify(base).slice(0, 72) || "category";
  let slug = safe;
  let attempt = 0;
  while (usedSlugs.has(slug)) {
    attempt += 1;
    slug = `${safe}-${Math.random().toString(36).slice(2, 6)}`;
    if (attempt > 30) {
      slug = `${safe}-${Date.now().toString(36)}`;
      break;
    }
  }
  usedSlugs.add(slug);
  return slug;
}

/**
 * Resolve every folder path in an upload to a live category, creating any
 * missing levels. Paths are processed shallow → deep so one query round can
 * cover hundreds of entries. Sibling name uniqueness is enforced by both this
 * lookup and the database index, which handles two uploads racing.
 */
export async function ensureImportCategoryPaths(
  supabase: SupabaseClient<Database>,
  segmentPaths: string[][],
): Promise<Map<string, string>> {
  const { data, error } = await supabase
    .from("categories")
    .select("id, name, slug, parent_id, sort_order");

  if (error) {
    throw new Error(friendlyDbError(error));
  }

  const categories: WorkingCategory[] = (data ?? []).map(
    (category: Pick<CategoryRow, "id" | "name" | "slug" | "parent_id" | "sort_order">) => ({
      id: category.id,
      name: category.name,
      slug: category.slug,
      parent_id: category.parent_id,
      sort_order: category.sort_order,
    }),
  );
  const usedSlugs = new Set(categories.map((category) => category.slug));
  const bySiblingName = new Map<string, WorkingCategory>();
  for (const category of categories) {
    bySiblingName.set(
      siblingKey(category.parent_id, category.name),
      category,
    );
  }

  const resolved = new Map<string, string>();
  const orderedPaths = [...segmentPaths]
    .map((segments) => segments.slice(0, MAX_SEGMENTS).filter(Boolean))
    .filter((segments) => segments.length > 0)
    .sort((a, b) => a.length - b.length);

  for (const segments of orderedPaths) {
    const pathKey = segments.join(" / ");
    // Canonicalise the root so two supplier folders such as "Drinks" and
    // "Beverages" resolve to the same main aisle instead of creating siblings.
    const resolvedSegments = segments.map((segment, index) =>
      index === 0 ? canonicalMainCategoryName(segment).trim() : segment,
    );
    let parentId: string | null = null;
    let missingIndex = -1;

    for (let index = 0; index < resolvedSegments.length; index += 1) {
      const existing = bySiblingName.get(
        siblingKey(parentId, resolvedSegments[index]),
      );
      if (!existing) {
        missingIndex = index;
        break;
      }
      parentId = existing.id;
    }

    if (missingIndex === -1) {
      if (parentId) {
        resolved.set(pathKey, parentId);
      }
      continue;
    }

    for (let index = missingIndex; index < resolvedSegments.length; index += 1) {
      const name = resolvedSegments[index].trim().slice(0, 60);
      const parentName =
        parentId === null
          ? ""
          : categories.find((category) => category.id === parentId)?.name ?? "";

      let inserted: WorkingCategory | null = null;
      let lastError: unknown = null;

      for (let attempt = 0; attempt < 3 && !inserted; attempt += 1) {
        const slug = uniqueSlug(
          [parentName, name].filter(Boolean).join("-"),
          usedSlugs,
        );
        const { data: created, error: insertError } = await supabase
          .from("categories")
          .insert({
            name,
            slug,
            parent_id: parentId,
            sort_order: nextSortOrder(categories, parentId),
            is_active: true,
            is_featured: false,
          })
          .select("id, name, slug, parent_id, sort_order")
          .single();

        if (!insertError && created) {
          inserted = created as WorkingCategory;
          break;
        }

        lastError = insertError;

        // Another upload may have created the same sibling concurrently.
        let raceQuery = supabase
          .from("categories")
          .select("id, name, slug, parent_id, sort_order")
          .ilike("name", name);
        raceQuery = parentId
          ? raceQuery.eq("parent_id", parentId)
          : raceQuery.is("parent_id", null);
        const { data: raced } = await raceQuery.limit(1).maybeSingle();

        if (raced) {
          inserted = raced as WorkingCategory;
          break;
        }
      }

      if (!inserted) {
        throw new Error(
          lastError instanceof Error
            ? lastError.message
            : `Could not create the category “${name}”.`,
        );
      }

      categories.push(inserted);
      bySiblingName.set(
        siblingKey(inserted.parent_id, inserted.name),
        inserted,
      );
      parentId = inserted.id;
    }

    if (parentId) {
      resolved.set(pathKey, parentId);
    }
  }

  return resolved;
}

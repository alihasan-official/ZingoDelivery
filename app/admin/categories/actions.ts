"use server";

import type {
  PostgrestSingleResponse,
  SupabaseClient,
} from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/auth/require-admin";
import { isUuid } from "@/lib/forms/parse";
import { friendlyDbError } from "@/lib/supabase/errors";
import { slugify } from "@/lib/text/slug";
import type { Database } from "@/types/database";

const MAX_NAME = 60;
const MAX_DESCRIPTION = 1000;
const MAX_IMAGE_URL = 2000;
const MAX_SORT_ORDER = 1_000_000;
const MAX_HIERARCHY_DEPTH = 100;

export type CategorySaveInput = {
  id?: string;
  name: string;
  parentId: string | null;
  description: string;
  imageUrl: string;
  isActive: boolean;
  isFeatured: boolean;
  sortOrder: number;
};

export type CategoryMutationResult = {
  error: string | null;
  id: string | null;
};

function cleanCategoryName(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function revalidateCategorySurfaces(): void {
  revalidatePath("/admin/categories");
  revalidatePath("/admin/products");
  revalidatePath("/", "layout");
}

async function fetchCategoryPathNames(
  supabase: SupabaseClient<Database>,
  parentId: string | null,
): Promise<string[]> {
  const names: string[] = [];
  let current = parentId;
  let depth = 0;

  while (current && depth < MAX_HIERARCHY_DEPTH) {
    const { data, error } = await supabase
      .from("categories")
      .select("id, name, parent_id")
      .eq("id", current)
      .maybeSingle();

    if (error || !data) {
      break;
    }

    names.unshift(data.name);
    current = data.parent_id;
    depth += 1;
  }

  return names;
}

async function buildUniqueSlug(
  supabase: SupabaseClient<Database>,
  name: string,
  parentId: string | null,
  ignoreId: string,
): Promise<string> {
  const parents = await fetchCategoryPathNames(supabase, parentId);
  const base =
    slugify([...parents, name].join("-")).slice(0, 72) || "category";

  let candidate = base;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const { data, error } = await supabase
      .from("categories")
      .select("id")
      .eq("slug", candidate)
      .neq("id", ignoreId)
      .limit(1);

    if (error) {
      throw new Error(friendlyDbError(error));
    }

    if (!data || data.length === 0) {
      return candidate;
    }

    candidate = `${base}-${Math.random().toString(36).slice(2, 6)}`;
  }

  return `${base}-${Date.now().toString(36)}`;
}

async function parentWouldCycle(
  supabase: SupabaseClient<Database>,
  categoryId: string,
  parentId: string | null,
): Promise<boolean> {
  if (!parentId) {
    return false;
  }

  let current: string | null = parentId;
  const seen = new Set<string>();
  let depth = 0;

  while (current && depth < MAX_HIERARCHY_DEPTH) {
    if (current === categoryId) {
      return true;
    }
    if (seen.has(current)) {
      return true;
    }
    seen.add(current);

    const result: PostgrestSingleResponse<{
      parent_id: string | null;
    } | null> = await supabase
        .from("categories")
        .select("parent_id")
        .eq("id", current)
        .maybeSingle();

    if (result.error) {
      throw new Error(friendlyDbError(result.error));
    }
    if (!result.data) {
      return false;
    }

    current = result.data.parent_id;
    depth += 1;
  }

  return depth >= MAX_HIERARCHY_DEPTH;
}

async function siblingNameTaken(
  supabase: SupabaseClient<Database>,
  name: string,
  parentId: string | null,
  ignoreId: string,
): Promise<boolean> {
  let query = supabase
    .from("categories")
    .select("id, name")
    .neq("id", ignoreId)
    .ilike("name", name);

  query = parentId
    ? query.eq("parent_id", parentId)
    : query.is("parent_id", null);

  const { data, error } = await query.limit(20);

  if (error) {
    throw new Error(friendlyDbError(error));
  }

  const normalized = name.toLowerCase();
  return (data ?? []).some(
    (category) => category.name.trim().toLowerCase() === normalized,
  );
}

export async function saveCategory(
  input: CategorySaveInput,
): Promise<CategoryMutationResult> {
  const { supabase } = await requireAdmin();

  const id = input.id?.trim() || null;
  if (id && !isUuid(id)) {
    return { error: "Invalid category identifier.", id: null };
  }

  const name = cleanCategoryName(input.name);
  if (name.length < 2 || name.length > MAX_NAME) {
    return {
      error: `Category name must be 2–${MAX_NAME} characters.`,
      id: null,
    };
  }

  const description = input.description.trim();
  if (description.length > MAX_DESCRIPTION) {
    return { error: "Category description is too long.", id: null };
  }

  const imageUrl = input.imageUrl.trim();
  if (imageUrl && !/^https?:\/\//i.test(imageUrl)) {
    return {
      error: "Category image must be a valid http(s) URL.",
      id: null,
    };
  }
  if (imageUrl.length > MAX_IMAGE_URL) {
    return { error: "Category image URL is too long.", id: null };
  }

  const parentId = input.parentId?.trim() || null;
  if (parentId) {
    if (!isUuid(parentId)) {
      return { error: "Choose a valid parent category.", id: null };
    }
    if (parentId === id) {
      return { error: "A category cannot be its own parent.", id: null };
    }

    const { data: parent, error: parentError } = await supabase
      .from("categories")
      .select("id")
      .eq("id", parentId)
      .maybeSingle();

    if (parentError) {
      return { error: friendlyDbError(parentError), id: null };
    }
    if (!parent) {
      return {
        error: "That parent category no longer exists. Refresh and retry.",
        id: null,
      };
    }

    if (id) {
      try {
        if (await parentWouldCycle(supabase, id, parentId)) {
          return {
            error:
              "That move would create a circular category hierarchy. Choose a different parent.",
            id: null,
          };
        }
      } catch (error) {
        return {
          error:
            error instanceof Error
              ? error.message
              : "Could not validate the category hierarchy.",
          id: null,
        };
      }
    }
  }

  const sortOrder = Number.isFinite(input.sortOrder)
    ? Math.min(Math.max(Math.round(input.sortOrder), 0), MAX_SORT_ORDER)
    : 0;

  try {
    if (await siblingNameTaken(supabase, name, parentId, id ?? "")) {
      return {
        error: "Another category with this name already exists in that parent.",
        id: null,
      };
    }
  } catch (error) {
    return {
      error:
        error instanceof Error
          ? error.message
          : "Could not check for duplicate category names.",
      id: null,
    };
  }

  const values = {
    name,
    parent_id: parentId,
    description: description || null,
    image_url: imageUrl || null,
    is_active: Boolean(input.isActive),
    is_featured: Boolean(input.isFeatured),
    sort_order: sortOrder,
  };

  if (id) {
    const { data, error } = await supabase
      .from("categories")
      .update(values)
      .eq("id", id)
      .select("id")
      .maybeSingle();

    if (error) {
      return { error: friendlyDbError(error), id: null };
    }
    if (!data) {
      return {
        error: "This category no longer exists. Refresh the page.",
        id: null,
      };
    }

    revalidateCategorySurfaces();
    return { error: null, id: data.id };
  }

  let slug: string;
  try {
    slug = await buildUniqueSlug(supabase, name, parentId, "");
  } catch (error) {
    return {
      error:
        error instanceof Error
          ? error.message
          : "Could not prepare a category URL.",
      id: null,
    };
  }

  const { data, error } = await supabase
    .from("categories")
    .insert({ ...values, slug })
    .select("id")
    .single();

  if (error) {
    return { error: friendlyDbError(error), id: null };
  }

  revalidateCategorySurfaces();
  return { error: null, id: data.id };
}

export async function deleteCategory(
  categoryId: string,
): Promise<CategoryMutationResult> {
  const { supabase } = await requireAdmin();

  if (!isUuid(categoryId)) {
    return { error: "Invalid category identifier.", id: null };
  }

  const [childrenResult, productsResult] = await Promise.all([
    supabase
      .from("categories")
      .select("id", { count: "exact", head: true })
      .eq("parent_id", categoryId),
    supabase
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("category_id", categoryId),
  ]);

  if (childrenResult.error || productsResult.error) {
    const error = childrenResult.error ?? productsResult.error;
    return {
      error: error
        ? friendlyDbError(error)
        : "Could not check this category before deleting it.",
      id: null,
    };
  }

  if ((childrenResult.count ?? 0) > 0) {
    return {
      error:
        "This category still has subcategories. Move or delete them first.",
      id: null,
    };
  }

  if ((productsResult.count ?? 0) > 0) {
    return {
      error:
        "This category still has products. Move them to another category first.",
      id: null,
    };
  }

  const { error } = await supabase
    .from("categories")
    .delete()
    .eq("id", categoryId);

  if (error) {
    return { error: friendlyDbError(error), id: null };
  }

  revalidateCategorySurfaces();
  return { error: null, id: categoryId };
}

export async function reorderCategory(
  categoryId: string,
  direction: "up" | "down",
): Promise<CategoryMutationResult> {
  const { supabase } = await requireAdmin();

  if (!isUuid(categoryId)) {
    return { error: "Invalid category identifier.", id: null };
  }

  const { data: category, error: categoryError } = await supabase
    .from("categories")
    .select("id, parent_id")
    .eq("id", categoryId)
    .maybeSingle();

  if (categoryError) {
    return { error: friendlyDbError(categoryError), id: null };
  }
  if (!category) {
    return { error: "This category no longer exists.", id: null };
  }

  let siblingsQuery = supabase
    .from("categories")
    .select("id, sort_order, name")
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  siblingsQuery = category.parent_id
    ? siblingsQuery.eq("parent_id", category.parent_id)
    : siblingsQuery.is("parent_id", null);

  const { data: siblings, error: siblingsError } = await siblingsQuery;

  if (siblingsError) {
    return { error: friendlyDbError(siblingsError), id: null };
  }

  const ordered = siblings ?? [];
  const index = ordered.findIndex((sibling) => sibling.id === categoryId);
  const targetIndex = direction === "up" ? index - 1 : index + 1;

  if (index === -1 || targetIndex < 0 || targetIndex >= ordered.length) {
    return { error: null, id: categoryId };
  }

  const reordered = [...ordered];
  const [moved] = reordered.splice(index, 1);
  reordered.splice(targetIndex, 0, moved);

  // Rewrite the whole sibling block with clean 10-step spacing. This also
  // repairs rows that share a sort_order, so moves always have an effect.
  const updates = reordered.map((sibling, position) =>
    supabase
      .from("categories")
      .update({ sort_order: (position + 1) * 10 })
      .eq("id", sibling.id),
  );
  const results = await Promise.all(updates);
  const failure = results.find((result) => result.error);

  if (failure?.error) {
    return { error: friendlyDbError(failure.error), id: null };
  }

  revalidateCategorySurfaces();
  return { error: null, id: categoryId };
}

"use server";

import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/auth/require-admin";
import { isUuid } from "@/lib/forms/parse";
import { friendlyDbError } from "@/lib/supabase/errors";
import { slugify } from "@/lib/text/slug";
import type { StorefrontSectionType } from "@/types/database";

const MAX_TITLE = 120;
const MAX_SUBTITLE = 240;
const MAX_CTA = 40;
const MAX_LINK = 500;
const MAX_IMAGE = 2000;
const MAX_SORT = 1_000_000;
const SECTION_TYPES: readonly StorefrontSectionType[] = [
  "banner_carousel",
  "featured_categories",
  "category_grid",
  "product_rail",
];

export type StorefrontActionResult = {
  error: string | null;
  success: string | null;
  id: string | null;
};

export type BannerInput = {
  id?: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  imageUrl: string;
  linkUrl: string;
  sortOrder: number;
  isActive: boolean;
  startsAt: string;
  endsAt: string;
};

export type SectionInput = {
  id?: string;
  sectionKey: string;
  title: string;
  subtitle: string;
  sectionType: StorefrontSectionType;
  sortOrder: number;
  isActive: boolean;
};

function revalidateStorefront(): void {
  revalidatePath("/admin/storefront");
  revalidatePath("/", "layout");
}

function parseOptionalIso(value: string): string | null | "invalid" {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const timestamp = Date.parse(trimmed);
  if (!Number.isFinite(timestamp)) {
    return "invalid";
  }
  return new Date(timestamp).toISOString();
}

function isSafeLink(value: string): boolean {
  return (
    value.startsWith("/") ||
    /^https?:\/\//i.test(value)
  );
}

export async function saveStorefrontBanner(
  input: BannerInput,
): Promise<StorefrontActionResult> {
  const { supabase } = await requireAdmin();

  const id = input.id?.trim() || null;
  if (id && !isUuid(id)) {
    return { error: "Invalid banner id.", success: null, id: null };
  }

  const title = input.title.trim();
  if (title.length < 2 || title.length > MAX_TITLE) {
    return {
      error: `Banner title must be 2–${MAX_TITLE} characters.`,
      success: null,
      id: null,
    };
  }

  const subtitle = input.subtitle.trim();
  if (subtitle.length > MAX_SUBTITLE) {
    return { error: "Banner subtitle is too long.", success: null, id: null };
  }

  const ctaLabel = input.ctaLabel.trim();
  if (ctaLabel.length > MAX_CTA) {
    return { error: "CTA label is too long.", success: null, id: null };
  }

  const imageUrl = input.imageUrl.trim();
  if (!/^https?:\/\//i.test(imageUrl) || imageUrl.length > MAX_IMAGE) {
    return {
      error: "Upload a banner image or enter a valid http(s) image URL.",
      success: null,
      id: null,
    };
  }

  const linkUrl = input.linkUrl.trim();
  if (linkUrl && (!isSafeLink(linkUrl) || linkUrl.length > MAX_LINK)) {
    return {
      error:
        "Banner link must be a site path starting with / or an http(s) URL.",
      success: null,
      id: null,
    };
  }

  const startsAt = parseOptionalIso(input.startsAt);
  const endsAt = parseOptionalIso(input.endsAt);
  if (startsAt === "invalid" || endsAt === "invalid") {
    return { error: "Enter valid banner start and end dates.", success: null, id: null };
  }
  if (startsAt && endsAt && new Date(endsAt) <= new Date(startsAt)) {
    return {
      error: "Banner end date must be after its start date.",
      success: null,
      id: null,
    };
  }

  const values = {
    title,
    subtitle: subtitle || null,
    cta_label: ctaLabel || null,
    image_url: imageUrl,
    link_url: linkUrl || null,
    sort_order: Math.min(
      Math.max(Math.round(input.sortOrder) || 0, 0),
      MAX_SORT,
    ),
    is_active: Boolean(input.isActive),
    starts_at: startsAt,
    ends_at: endsAt,
  };

  if (id) {
    const { data, error } = await supabase
      .from("storefront_banners")
      .update(values)
      .eq("id", id)
      .select("id")
      .maybeSingle();

    if (error) {
      return { error: friendlyDbError(error), success: null, id: null };
    }
    if (!data) {
      return {
        error: "This banner no longer exists.",
        success: null,
        id: null,
      };
    }
    revalidateStorefront();
    return { error: null, success: "Banner updated.", id: data.id };
  }

  const { data, error } = await supabase
    .from("storefront_banners")
    .insert(values)
    .select("id")
    .single();

  if (error) {
    return { error: friendlyDbError(error), success: null, id: null };
  }

  revalidateStorefront();
  return { error: null, success: "Banner created.", id: data.id };
}

export async function deleteStorefrontBanner(
  bannerId: string,
): Promise<StorefrontActionResult> {
  const { supabase } = await requireAdmin();
  if (!isUuid(bannerId)) {
    return { error: "Invalid banner id.", success: null, id: null };
  }

  const { error } = await supabase
    .from("storefront_banners")
    .delete()
    .eq("id", bannerId);

  if (error) {
    return { error: friendlyDbError(error), success: null, id: null };
  }

  revalidateStorefront();
  return { error: null, success: "Banner deleted.", id: bannerId };
}

export async function reorderStorefrontBanner(
  bannerId: string,
  direction: "up" | "down",
): Promise<StorefrontActionResult> {
  const { supabase } = await requireAdmin();
  if (!isUuid(bannerId)) {
    return { error: "Invalid banner id.", success: null, id: null };
  }

  const { data, error } = await supabase
    .from("storefront_banners")
    .select("id, sort_order, created_at")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    return { error: friendlyDbError(error), success: null, id: null };
  }

  const ordered = data ?? [];
  const index = ordered.findIndex((banner) => banner.id === bannerId);
  const target = direction === "up" ? index - 1 : index + 1;
  if (index === -1 || target < 0 || target >= ordered.length) {
    return { error: null, success: null, id: bannerId };
  }

  const next = [...ordered];
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved);

  const results = await Promise.all(
    next.map((banner, position) =>
      supabase
        .from("storefront_banners")
        .update({ sort_order: (position + 1) * 10 })
        .eq("id", banner.id),
    ),
  );
  const failure = results.find((result) => result.error);
  if (failure?.error) {
    return { error: friendlyDbError(failure.error), success: null, id: null };
  }

  revalidateStorefront();
  return { error: null, success: "Banner order updated.", id: bannerId };
}

export async function saveStorefrontSection(
  input: SectionInput,
): Promise<StorefrontActionResult> {
  const { supabase } = await requireAdmin();

  const id = input.id?.trim() || null;
  if (id && !isUuid(id)) {
    return { error: "Invalid section id.", success: null, id: null };
  }

  if (!SECTION_TYPES.includes(input.sectionType)) {
    return { error: "Choose a valid section type.", success: null, id: null };
  }

  const title = input.title.trim();
  if (title.length < 2 || title.length > MAX_TITLE) {
    return {
      error: `Section title must be 2–${MAX_TITLE} characters.`,
      success: null,
      id: null,
    };
  }

  const subtitle = input.subtitle.trim();
  if (subtitle.length > MAX_SUBTITLE) {
    return { error: "Section subtitle is too long.", success: null, id: null };
  }

  const values = {
    title,
    subtitle: subtitle || null,
    section_type: input.sectionType,
    sort_order: Math.min(
      Math.max(Math.round(input.sortOrder) || 0, 0),
      MAX_SORT,
    ),
    is_active: Boolean(input.isActive),
  };

  if (id) {
    const { data, error } = await supabase
      .from("storefront_sections")
      .update(values)
      .eq("id", id)
      .select("id")
      .maybeSingle();

    if (error) {
      return { error: friendlyDbError(error), success: null, id: null };
    }
    if (!data) {
      return { error: "This section no longer exists.", success: null, id: null };
    }
    revalidateStorefront();
    return { error: null, success: "Homepage section updated.", id: data.id };
  }

  const baseKey =
    slugify(input.sectionKey || title) ||
    slugify(title) ||
    "homepage-section";
  let sectionKey = baseKey;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const { data: existing } = await supabase
      .from("storefront_sections")
      .select("id")
      .eq("section_key", sectionKey)
      .maybeSingle();
    if (!existing) {
      break;
    }
    sectionKey = `${baseKey}-${Math.random().toString(36).slice(2, 6)}`;
  }

  const { data, error } = await supabase
    .from("storefront_sections")
    .insert({ ...values, section_key: sectionKey, config: {} })
    .select("id")
    .single();

  if (error) {
    return { error: friendlyDbError(error), success: null, id: null };
  }

  revalidateStorefront();
  return { error: null, success: "Homepage section created.", id: data.id };
}

export async function deleteStorefrontSection(
  sectionId: string,
): Promise<StorefrontActionResult> {
  const { supabase } = await requireAdmin();
  if (!isUuid(sectionId)) {
    return { error: "Invalid section id.", success: null, id: null };
  }

  const { error } = await supabase
    .from("storefront_sections")
    .delete()
    .eq("id", sectionId);

  if (error) {
    return { error: friendlyDbError(error), success: null, id: null };
  }

  revalidateStorefront();
  return { error: null, success: "Homepage section deleted.", id: sectionId };
}

export async function reorderStorefrontSection(
  sectionId: string,
  direction: "up" | "down",
): Promise<StorefrontActionResult> {
  const { supabase } = await requireAdmin();
  if (!isUuid(sectionId)) {
    return { error: "Invalid section id.", success: null, id: null };
  }

  const { data, error } = await supabase
    .from("storefront_sections")
    .select("id, sort_order, created_at")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    return { error: friendlyDbError(error), success: null, id: null };
  }

  const ordered = data ?? [];
  const index = ordered.findIndex((section) => section.id === sectionId);
  const target = direction === "up" ? index - 1 : index + 1;
  if (index === -1 || target < 0 || target >= ordered.length) {
    return { error: null, success: null, id: sectionId };
  }

  const next = [...ordered];
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved);

  const results = await Promise.all(
    next.map((section, position) =>
      supabase
        .from("storefront_sections")
        .update({ sort_order: (position + 1) * 10 })
        .eq("id", section.id),
    ),
  );
  const failure = results.find((result) => result.error);
  if (failure?.error) {
    return { error: friendlyDbError(failure.error), success: null, id: null };
  }

  revalidateStorefront();
  return { error: null, success: "Section order updated.", id: sectionId };
}

export async function setCategoryFeatured(
  categoryId: string,
  isFeatured: boolean,
): Promise<StorefrontActionResult> {
  const { supabase } = await requireAdmin();
  if (!isUuid(categoryId)) {
    return { error: "Invalid category id.", success: null, id: null };
  }

  const { data, error } = await supabase
    .from("categories")
    .update({ is_featured: Boolean(isFeatured) })
    .eq("id", categoryId)
    .select("id")
    .maybeSingle();

  if (error) {
    return { error: friendlyDbError(error), success: null, id: null };
  }
  if (!data) {
    return { error: "This category no longer exists.", success: null, id: null };
  }

  revalidateStorefront();
  revalidatePath("/admin/categories");
  revalidatePath("/admin/products");
  return {
    error: null,
    success: isFeatured
      ? "Category added to featured aisles."
      : "Category removed from featured aisles.",
    id: categoryId,
  };
}

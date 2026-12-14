"use server";

import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/auth/require-admin";
import { isUuid } from "@/lib/forms/parse";
import { friendlyDbError } from "@/lib/supabase/errors";
import {
  createDeliveryHobeCategoryScanJob,
  createImportJob,
  createScanJob,
  createSyncJob,
  nextSyncFromNow,
} from "@/lib/website-import/jobs";
import {
  DELIVERYHOBE_ORIGIN,
  MAX_DELIVERYHOBE_CATEGORY_LINKS,
  isDeliveryHobeUrl,
  parseDeliveryHobeCategoryLinks,
  resolveDeliveryHobeCategorySlug,
  type DeliveryHobeCategoryRef,
} from "@/lib/website-import/deliveryhobe";
import {
  encryptWebsiteSecret,
  isCredentialEncryptionConfigured,
} from "@/lib/website-import/secrets";
import {
  assertPublicHostname,
  normaliseSourceUrl,
  UnsafeUrlError,
} from "@/lib/website-import/urlSafety";
import type {
  WebsiteImportDiscoveryMode,
  WebsiteImportAuthType,
  WebsiteImportSourceRow,
} from "@/types/database";

export type WebsiteActionFeedback = {
  error: string | null;
  success: string | null;
};

export type WebsiteJobStartResult = {
  error: string | null;
  jobId: string | null;
};

export type WebsiteSourceSaveResult = {
  error: string | null;
  sourceId: string | null;
};

export type WebsiteSourceInput = {
  id?: string;
  label: string;
  sourceUrl: string;
  discoveryMode: WebsiteImportDiscoveryMode;
  authType: WebsiteImportAuthType;
  authUsername: string;
  authHeaderName: string;
  authSecret: string;
  clearSecret: boolean;
  userAgent: string;
  authorizationConfirmed: boolean;
  respectRobots: boolean;
  includeOutOfStock: boolean;
  downloadImages: boolean;
  maxImagesPerProduct: number;
  maxCategories: number;
  maxProducts: number;
  maxPages: number;
  requestDelayMs: number;
  defaultProductStatus: "draft" | "published";
  currency: string;
  currencyRate: number;
  priceMarkupPercent: number;
  defaultCategoryId: string | null;
  autoSyncEnabled: boolean;
  syncIntervalHours: number;
  syncCreateNew: boolean;
  syncUpdatePrice: boolean;
  syncUpdateDetails: boolean;
  syncUpdateImages: boolean;
};

export type WebsiteSelectionInput = {
  jobId: string;
  scope: "all" | "category" | "product";
  selected: boolean;
  categoryId?: string | null;
  productId?: string | null;
};

const DISCOVERY_MODES = new Set<WebsiteImportDiscoveryMode>([
  "auto",
  "shopify",
  "woocommerce",
  "generic",
]);

const AUTH_TYPES = new Set<WebsiteImportAuthType>([
  "none",
  "basic",
  "bearer",
  "header",
]);

const ACTIVE_STATUSES = [
  "queued",
  "discovering",
  "extracting",
  "importing",
] as const;

const CURRENCY_PATTERN = /^[A-Z]{3,8}$/;
const HEADER_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

function importerPath(): string {
  return "/admin/catalogue/website-importer";
}

function revalidateImporter(jobId?: string | null): void {
  revalidatePath(importerPath());
  if (jobId) {
    revalidatePath(`${importerPath()}/${jobId}`);
  }
}

function boundedInteger(
  value: number,
  minimum: number,
  maximum: number,
  label: string,
): number | string {
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    return `${label} must be a whole number.`;
  }
  if (value < minimum || value > maximum) {
    return `${label} must be between ${minimum} and ${maximum}.`;
  }
  return value;
}

function isActiveStatus(status: string): boolean {
  return (ACTIVE_STATUSES as readonly string[]).includes(status);
}

export async function saveWebsiteSource(
  input: WebsiteSourceInput,
): Promise<WebsiteSourceSaveResult> {
  const { supabase, user } = await requireAdmin();

  let existing: WebsiteImportSourceRow | null = null;
  if (input.id) {
    if (!isUuid(input.id)) {
      return { error: "Invalid source website.", sourceId: null };
    }
    const { data, error } = await supabase
      .from("website_import_sources")
      .select("*")
      .eq("id", input.id)
      .maybeSingle();
    if (error) {
      return { error: friendlyDbError(error), sourceId: null };
    }
    if (!data) {
      return { error: "This source website no longer exists.", sourceId: null };
    }
    existing = data;
  }

  let sourceUrl: URL;
  try {
    sourceUrl = normaliseSourceUrl(existing?.source_url ?? input.sourceUrl);
    await assertPublicHostname(sourceUrl.hostname);
  } catch (error) {
    return {
      error:
        error instanceof UnsafeUrlError || error instanceof Error
          ? error.message
          : "The source website URL is not valid.",
      sourceId: null,
    };
  }

  if (!DISCOVERY_MODES.has(input.discoveryMode)) {
    return { error: "Choose a valid discovery mode.", sourceId: null };
  }
  if (!AUTH_TYPES.has(input.authType)) {
    return { error: "Choose a valid authorized-access method.", sourceId: null };
  }

  const maxImages = boundedInteger(
    input.maxImagesPerProduct,
    1,
    20,
    "Maximum images per product",
  );
  if (typeof maxImages === "string") {
    return { error: maxImages, sourceId: null };
  }
  const maxCategories = boundedInteger(
    input.maxCategories,
    1,
    500,
    "Maximum categories",
  );
  if (typeof maxCategories === "string") {
    return { error: maxCategories, sourceId: null };
  }
  const maxProducts = boundedInteger(
    input.maxProducts,
    1,
    5000,
    "Maximum products",
  );
  if (typeof maxProducts === "string") {
    return { error: maxProducts, sourceId: null };
  }
  const maxPages = boundedInteger(input.maxPages, 10, 10_000, "Maximum pages");
  if (typeof maxPages === "string") {
    return { error: maxPages, sourceId: null };
  }
  const requestDelay = boundedInteger(
    input.requestDelayMs,
    0,
    5000,
    "Request delay",
  );
  if (typeof requestDelay === "string") {
    return { error: requestDelay, sourceId: null };
  }
  const syncInterval = boundedInteger(
    input.syncIntervalHours,
    1,
    720,
    "Sync interval",
  );
  if (typeof syncInterval === "string") {
    return { error: syncInterval, sourceId: null };
  }

  if (
    input.defaultProductStatus !== "draft" &&
    input.defaultProductStatus !== "published"
  ) {
    return { error: "Choose a valid default product status.", sourceId: null };
  }

  const currency = input.currency.trim().toUpperCase();
  if (!CURRENCY_PATTERN.test(currency)) {
    return {
      error: "Currency must be a 3–8 letter code, for example BDT.",
      sourceId: null,
    };
  }
  if (
    !Number.isFinite(input.currencyRate) ||
    input.currencyRate <= 0 ||
    input.currencyRate > 100_000
  ) {
    return { error: "Currency conversion rate is out of range.", sourceId: null };
  }
  if (
    !Number.isFinite(input.priceMarkupPercent) ||
    input.priceMarkupPercent <= -100 ||
    input.priceMarkupPercent > 1000
  ) {
    return { error: "Price markup must be between -99% and 1000%.", sourceId: null };
  }

  let defaultCategoryId: string | null = input.defaultCategoryId?.trim() || null;
  if (defaultCategoryId) {
    if (!isUuid(defaultCategoryId)) {
      return { error: "Choose a valid default category.", sourceId: null };
    }
    const { data: category, error: categoryError } = await supabase
      .from("categories")
      .select("id")
      .eq("id", defaultCategoryId)
      .maybeSingle();
    if (categoryError) {
      return { error: friendlyDbError(categoryError), sourceId: null };
    }
    if (!category) {
      defaultCategoryId = null;
    }
  }

  const authorizationAlreadyConfirmed = Boolean(
    existing?.authorization_confirmed_at,
  );
  if (!input.authorizationConfirmed && !authorizationAlreadyConfirmed) {
    return {
      error:
        "Confirm that you are authorized to import this website's catalogue before saving.",
      sourceId: null,
    };
  }

  let authUsername: string | null = null;
  let authHeaderName: string | null = null;
  let authSecretEncrypted: string | null = existing?.auth_secret_encrypted ?? null;
  const trimmedSecret = input.authSecret.trim();

  if (input.authType === "none") {
    authUsername = null;
    authHeaderName = null;
    authSecretEncrypted = null;
  } else {
    if (input.authType === "basic") {
      authUsername = input.authUsername.trim().slice(0, 200);
      if (!authUsername) {
        return {
          error: "Enter the username for basic authorized access.",
          sourceId: null,
        };
      }
    }
    if (input.authType === "header") {
      authHeaderName = input.authHeaderName.trim();
      if (!HEADER_PATTERN.test(authHeaderName)) {
        return {
          error:
            "Enter a valid header name (letters, numbers and dashes only).",
          sourceId: null,
        };
      }
    }

    if (input.clearSecret || trimmedSecret) {
      authSecretEncrypted = null;
    }
    if (input.clearSecret && !trimmedSecret) {
      return {
        error:
          "Enter a replacement access credential or switch authorized access off.",
        sourceId: null,
      };
    }

    if (trimmedSecret) {
      if (!isCredentialEncryptionConfigured()) {
        return {
          error:
            "WEBSITE_IMPORT_SECRET_KEY is not configured on the server. Add a key with at least 32 characters before storing authorized access credentials.",
          sourceId: null,
        };
      }
      try {
        authSecretEncrypted = encryptWebsiteSecret(trimmedSecret);
      } catch (error) {
        return {
          error:
            error instanceof Error
              ? error.message
              : "The access credential could not be encrypted.",
          sourceId: null,
        };
      }
    } else if (!authSecretEncrypted) {
      return {
        error:
          "Enter the access credential required by this source website.",
        sourceId: null,
      };
    } else if (
      existing &&
      existing.auth_type !== input.authType &&
      !trimmedSecret
    ) {
      return {
        error:
          "Enter a new access credential when changing the authorized-access method.",
        sourceId: null,
      };
    }
  }

  const autoSyncEnabled = Boolean(input.autoSyncEnabled);
  let nextSyncAt: string | null = null;
  if (autoSyncEnabled) {
    const existingNext = existing?.next_sync_at
      ? new Date(existing.next_sync_at).getTime()
      : 0;
    nextSyncAt =
      existing?.auto_sync_enabled && existingNext > Date.now()
        ? existing.next_sync_at
        : nextSyncFromNow(syncInterval);
  }

  const basePayload = {
    label: input.label.trim().slice(0, 120) || null,
    source_url: sourceUrl.toString(),
    source_host: sourceUrl.hostname.toLowerCase(),
    discovery_mode: input.discoveryMode,
    auth_type: input.authType,
    auth_username: authUsername,
    auth_header_name: authHeaderName,
    auth_secret_encrypted: authSecretEncrypted,
    user_agent: input.userAgent.trim().slice(0, 240) || null,
    authorization_confirmed_at:
      existing?.authorization_confirmed_at ??
      (input.authorizationConfirmed
        ? new Date().toISOString()
        : null),
    authorization_confirmed_by:
      existing?.authorization_confirmed_by ??
      (input.authorizationConfirmed ? user.id : null),
    respect_robots: Boolean(input.respectRobots),
    include_out_of_stock: Boolean(input.includeOutOfStock),
    download_images: Boolean(input.downloadImages),
    max_images_per_product: maxImages,
    max_categories: maxCategories,
    max_products: maxProducts,
    max_pages: maxPages,
    request_delay_ms: requestDelay,
    default_product_status: input.defaultProductStatus,
    currency,
    currency_rate: Math.round(input.currencyRate * 1_000_000) / 1_000_000,
    price_markup_percent:
      Math.round(input.priceMarkupPercent * 100) / 100,
    default_category_id: defaultCategoryId,
    auto_sync_enabled: autoSyncEnabled,
    sync_interval_hours: syncInterval,
    sync_create_new: Boolean(input.syncCreateNew),
    sync_update_price: Boolean(input.syncUpdatePrice),
    sync_update_details: Boolean(input.syncUpdateDetails),
    sync_update_images: Boolean(input.syncUpdateImages),
    next_sync_at: nextSyncAt,
  };

  if (existing) {
    const { error } = await supabase
      .from("website_import_sources")
      .update(basePayload)
      .eq("id", existing.id);
    if (error) {
      const message =
        error.code === "23505"
          ? "This website has already been added as a source."
          : friendlyDbError(error);
      return { error: message, sourceId: null };
    }
    revalidateImporter();
    return { error: null, sourceId: existing.id };
  }

  const { data, error } = await supabase
    .from("website_import_sources")
    .insert({
      ...basePayload,
      created_by: user.id,
    })
    .select("id")
    .maybeSingle();

  if (error || !data) {
    const message =
      error?.code === "23505"
        ? "This website has already been added as a source."
        : error
          ? friendlyDbError(error)
          : "The source website could not be saved.";
    return { error: message, sourceId: null };
  }

  revalidateImporter();
  return { error: null, sourceId: data.id };
}

export async function deleteWebsiteSource(
  sourceId: string,
): Promise<WebsiteActionFeedback> {
  const { supabase } = await requireAdmin();
  if (!isUuid(sourceId)) {
    return { error: "Invalid source website.", success: null };
  }

  const { count, error: activeError } = await supabase
    .from("website_import_jobs")
    .select("id", { count: "exact", head: true })
    .eq("source_id", sourceId)
    .in("status", [...ACTIVE_STATUSES]);

  if (activeError) {
    return { error: friendlyDbError(activeError), success: null };
  }
  if ((count ?? 0) > 0) {
    return {
      error:
        "Stop the running scan or sync before deleting this source website.",
      success: null,
    };
  }

  const { error } = await supabase
    .from("website_import_sources")
    .delete()
    .eq("id", sourceId);
  if (error) {
    return { error: friendlyDbError(error), success: null };
  }

  revalidateImporter();
  return { error: null, success: "Source website and its history deleted." };
}

export async function startWebsiteScan(
  sourceId: string,
): Promise<WebsiteJobStartResult> {
  const { supabase, user } = await requireAdmin();
  if (!isUuid(sourceId)) {
    return { error: "Invalid source website.", jobId: null };
  }

  const { data: source, error } = await supabase
    .from("website_import_sources")
    .select("*")
    .eq("id", sourceId)
    .maybeSingle();
  if (error) {
    return { error: friendlyDbError(error), jobId: null };
  }
  if (!source) {
    return { error: "This source website no longer exists.", jobId: null };
  }

  const result = await createScanJob(supabase, source, user.id);
  if (result.jobId) {
    revalidateImporter(result.jobId);
  }
  return result;
}

export type DeliveryHobeCategoryScanResult = {
  error: string | null;
  jobId: string | null;
  unresolvedSlugs: string[];
  categoryNames: string[];
};

/**
 * DeliveryHobe-only flow: the admin pastes category links (one per line),
 * each slug is resolved against DeliveryHobe's API, and a scan job reads
 * every product in those categories. Products from DeliveryHobe are
 * published publicly with stock shown (handled in the job runner).
 */
export async function startDeliveryHobeCategoryScan(
  linksText: string,
): Promise<DeliveryHobeCategoryScanResult> {
  const fail = (
    error: string,
    unresolvedSlugs: string[] = [],
  ): DeliveryHobeCategoryScanResult => ({
    error,
    jobId: null,
    unresolvedSlugs,
    categoryNames: [],
  });

  const { supabase, user } = await requireAdmin();

  const { slugs, invalid } = parseDeliveryHobeCategoryLinks(linksText);
  if (slugs.length === 0) {
    return fail(
      "Paste at least one DeliveryHobe category link, for example https://www.deliveryhobe.com/category/Lighters_O5MAZ — that is the only website this importer supports.",
    );
  }
  if (slugs.length > MAX_DELIVERYHOBE_CATEGORY_LINKS) {
    return fail(
      `Please submit at most ${MAX_DELIVERYHOBE_CATEGORY_LINKS} category links at a time.`,
    );
  }

  const resolved: DeliveryHobeCategoryRef[] = [];
  // Links that are not DeliveryHobe category links at all can never
  // resolve; report them alongside unknown slugs.
  const unresolvedSlugs: string[] = [...invalid];
  for (const slug of slugs) {
    const category = await resolveDeliveryHobeCategorySlug(slug);
    if (category) {
      resolved.push(category);
    } else {
      unresolvedSlugs.push(slug);
    }
  }

  if (resolved.length === 0) {
    return fail(
      `None of those category links could be found on DeliveryHobe: ${unresolvedSlugs.join(", ")}. Copy the links from deliveryhobe.com category pages and try again.`,
      unresolvedSlugs,
    );
  }

  // Find (or create) the single DeliveryHobe source.
  const { data: sources, error: sourcesError } = await supabase
    .from("website_import_sources")
    .select("*")
    .limit(100);
  if (sourcesError) {
    return fail(friendlyDbError(sourcesError), unresolvedSlugs);
  }

  let source =
    (sources ?? []).find((row) => isDeliveryHobeUrl(row.source_url)) ?? null;

  if (!source) {
    const { data: created, error: createError } = await supabase
      .from("website_import_sources")
      .insert({
        created_by: user.id,
        label: "DeliveryHobe",
        source_url: `${DELIVERYHOBE_ORIGIN}/`,
        source_host: "www.deliveryhobe.com",
        discovery_mode: "auto",
        default_product_status: "published",
        include_out_of_stock: true,
        max_products: 5000,
        currency: "BDT",
        authorization_confirmed_at: new Date().toISOString(),
        authorization_confirmed_by: user.id,
      })
      .select("*")
      .single();
    if (createError || !created) {
      return fail(
        createError?.code === "23505"
          ? "The DeliveryHobe source already exists. Reload the page and try again."
          : (createError?.message ?? "The DeliveryHobe source could not be created."),
        unresolvedSlugs,
      );
    }
    source = created;
  } else if (source.max_products < 5000) {
    // Category scans must be able to read whole categories, not stop at a
    // small generic cap.
    await supabase
      .from("website_import_sources")
      .update({ max_products: 5000 })
      .eq("id", source.id);
    source = { ...source, max_products: 5000 };
  }

  const result = await createDeliveryHobeCategoryScanJob(
    supabase,
    source,
    user.id,
    resolved,
  );
  if (!result.jobId) {
    return fail(result.error ?? "The category scan could not start.", unresolvedSlugs);
  }

  revalidateImporter(result.jobId);
  return {
    error: null,
    jobId: result.jobId,
    unresolvedSlugs,
    categoryNames: resolved.map((category) => category.name),
  };
}

export async function startWebsiteSync(
  sourceId: string,
): Promise<WebsiteJobStartResult> {
  const { supabase, user } = await requireAdmin();
  if (!isUuid(sourceId)) {
    return { error: "Invalid source website.", jobId: null };
  }

  const { data: source, error } = await supabase
    .from("website_import_sources")
    .select("*")
    .eq("id", sourceId)
    .maybeSingle();
  if (error) {
    return { error: friendlyDbError(error), jobId: null };
  }
  if (!source) {
    return { error: "This source website no longer exists.", jobId: null };
  }

  const result = await createSyncJob(supabase, source, user.id);
  if (result.jobId) {
    revalidateImporter(result.jobId);
  }
  return result;
}

export async function startWebsiteImport(
  scanJobId: string,
): Promise<WebsiteJobStartResult> {
  const { supabase, user } = await requireAdmin();
  if (!isUuid(scanJobId)) {
    return { error: "Invalid scan job.", jobId: null };
  }

  const { data: scanJob, error } = await supabase
    .from("website_import_jobs")
    .select("*")
    .eq("id", scanJobId)
    .maybeSingle();
  if (error) {
    return { error: friendlyDbError(error), jobId: null };
  }
  if (!scanJob) {
    return { error: "This scan job no longer exists.", jobId: null };
  }

  const { data: source, error: sourceError } = await supabase
    .from("website_import_sources")
    .select("*")
    .eq("id", scanJob.source_id)
    .maybeSingle();
  if (sourceError) {
    return { error: friendlyDbError(sourceError), jobId: null };
  }
  if (!source) {
    return { error: "The source website was deleted.", jobId: null };
  }

  const result = await createImportJob(supabase, scanJob, source, user.id);
  if (result.jobId) {
    revalidateImporter(scanJobId);
    revalidateImporter(result.jobId);
  }
  return result;
}

export async function setWebsiteProductSelection(
  input: WebsiteSelectionInput,
): Promise<WebsiteActionFeedback> {
  const { supabase } = await requireAdmin();
  if (!isUuid(input.jobId)) {
    return { error: "Invalid scan job.", success: null };
  }

  const { data: job, error: jobError } = await supabase
    .from("website_import_jobs")
    .select("id, job_type")
    .eq("id", input.jobId)
    .maybeSingle();
  if (jobError) {
    return { error: friendlyDbError(jobError), success: null };
  }
  if (!job || job.job_type !== "scan") {
    return { error: "Products can only be selected on a scan job.", success: null };
  }

  if (input.scope === "all") {
    const [products, categories] = await Promise.all([
      supabase
        .from("website_import_products")
        .update({ selected: input.selected })
        .eq("job_id", input.jobId),
      supabase
        .from("website_import_categories")
        .update({ selected: input.selected })
        .eq("job_id", input.jobId),
    ]);
    if (products.error || categories.error) {
      const selectionError = products.error ?? categories.error;
      return {
        error: selectionError
          ? friendlyDbError(selectionError)
          : "The selection could not be updated.",
        success: null,
      };
    }
  } else if (input.scope === "product") {
    if (!input.productId || !isUuid(input.productId)) {
      return { error: "Invalid product selection.", success: null };
    }
    const { error } = await supabase
      .from("website_import_products")
      .update({ selected: input.selected })
      .eq("id", input.productId)
      .eq("job_id", input.jobId);
    if (error) {
      return { error: friendlyDbError(error), success: null };
    }
  } else {
    if (!input.categoryId || !isUuid(input.categoryId)) {
      return { error: "Invalid category selection.", success: null };
    }
    const { data: categories, error: categoryError } = await supabase
      .from("website_import_categories")
      .select("id, parent_id")
      .eq("job_id", input.jobId);
    if (categoryError) {
      return { error: friendlyDbError(categoryError), success: null };
    }
    const children = new Map<string, string[]>();
    for (const category of categories ?? []) {
      if (!category.parent_id) {
        continue;
      }
      const list = children.get(category.parent_id) ?? [];
      list.push(category.id);
      children.set(category.parent_id, list);
    }
    const ids: string[] = [];
    const stack = [input.categoryId];
    const seen = new Set<string>();
    while (stack.length > 0) {
      const id = stack.pop();
      if (!id || seen.has(id)) {
        continue;
      }
      seen.add(id);
      ids.push(id);
      stack.push(...(children.get(id) ?? []));
    }

    const { error: categoryUpdateError } = await supabase
      .from("website_import_categories")
      .update({ selected: input.selected })
      .in("id", ids);

    if (categoryUpdateError) {
      return { error: friendlyDbError(categoryUpdateError), success: null };
    }

    const { error } = await supabase
      .from("website_import_products")
      .update({ selected: input.selected })
      .eq("job_id", input.jobId)
      .in("category_id", ids);
    if (error) {
      return { error: friendlyDbError(error), success: null };
    }
  }

  revalidateImporter(input.jobId);
  return {
    error: null,
    success: input.selected ? "Selection updated." : "Selection cleared.",
  };
}

export async function mapWebsiteCategory(
  categoryId: string,
  zingoCategoryId: string | null,
): Promise<WebsiteActionFeedback> {
  const { supabase } = await requireAdmin();
  if (!isUuid(categoryId)) {
    return { error: "Invalid source category.", success: null };
  }

  const { data: category, error } = await supabase
    .from("website_import_categories")
    .select("id, job_id, source_path")
    .eq("id", categoryId)
    .maybeSingle();
  if (error) {
    return { error: friendlyDbError(error), success: null };
  }
  if (!category) {
    return { error: "This source category no longer exists.", success: null };
  }

  if (zingoCategoryId) {
    if (!isUuid(zingoCategoryId)) {
      return { error: "Choose a valid destination category.", success: null };
    }
    const { data: zingo, error: zingoError } = await supabase
      .from("categories")
      .select("id")
      .eq("id", zingoCategoryId)
      .maybeSingle();
    if (zingoError) {
      return { error: friendlyDbError(zingoError), success: null };
    }
    if (!zingo) {
      return {
        error: "The destination category no longer exists.",
        success: null,
      };
    }
  }

  const { error: updateError } = await supabase
    .from("website_import_categories")
    .update({ zingo_category_id: zingoCategoryId })
    .eq("id", categoryId);
  if (updateError) {
    return { error: friendlyDbError(updateError), success: null };
  }

  await supabase.from("website_import_events").insert({
    job_id: category.job_id,
    level: "info",
    message: zingoCategoryId
      ? `Category mapped: ${category.source_path.slice(0, 200)} → Zingo category.`
      : `Category mapping cleared: ${category.source_path.slice(0, 200)}.`,
  });

  revalidateImporter(category.job_id);
  return {
    error: null,
    success: zingoCategoryId
      ? "Category mapping saved."
      : "Category mapping cleared; products will use the default category tree.",
  };
}

export async function retryFailedWebsiteProducts(
  scanJobId: string,
): Promise<WebsiteActionFeedback> {
  const { supabase } = await requireAdmin();
  if (!isUuid(scanJobId)) {
    return { error: "Invalid scan job.", success: null };
  }

  const { data, error } = await supabase
    .from("website_import_products")
    .update({
      status: "ready",
      error: null,
      importing_job_id: null,
      attempts: 0,
      next_retry_at: null,
    })
    .eq("job_id", scanJobId)
    .eq("status", "failed")
    .select("id");

  if (error) {
    return { error: friendlyDbError(error), success: null };
  }

  revalidateImporter(scanJobId);
  return {
    error: null,
    success: `${data?.length ?? 0} failed product${(data?.length ?? 0) === 1 ? "" : "s"} returned to review.`,
  };
}

export async function cancelWebsiteJob(
  jobId: string,
): Promise<WebsiteActionFeedback> {
  const { supabase } = await requireAdmin();
  if (!isUuid(jobId)) {
    return { error: "Invalid job.", success: null };
  }

  const { data: job, error } = await supabase
    .from("website_import_jobs")
    .select("*")
    .eq("id", jobId)
    .maybeSingle();
  if (error) {
    return { error: friendlyDbError(error), success: null };
  }
  if (!job) {
    return { error: "This job no longer exists.", success: null };
  }
  if (!isActiveStatus(job.status)) {
    return { error: "Only a running job can be cancelled.", success: null };
  }

  const completedAt = new Date().toISOString();
  const { error: cancelError } = await supabase
    .from("website_import_jobs")
    .update({
      status: "cancelled",
      stage: "Cancelled by admin",
      completed_at: completedAt,
      lease_token: null,
      lease_expires_at: null,
    })
    .eq("id", jobId);
  if (cancelError) {
    return { error: friendlyDbError(cancelError), success: null };
  }

  if (job.job_type === "import") {
    await supabase
      .from("website_import_products")
      .update({ status: "ready", importing_job_id: null, error: null })
      .eq("importing_job_id", jobId)
      .eq("status", "importing");
  } else {
    await supabase
      .from("website_import_pages")
      .update({ status: "skipped", error: "Job cancelled by admin." })
      .eq("job_id", jobId)
      .in("status", ["pending", "processing"]);
    await supabase
      .from("website_import_products")
      .update({ status: "ready", importing_job_id: null, error: null })
      .eq("job_id", jobId)
      .eq("status", "importing");
  }

  await supabase.from("website_import_events").insert({
    job_id: jobId,
    level: "warn",
    message: "Job cancelled by an administrator.",
  });

  revalidateImporter(jobId);
  return { error: null, success: "Job cancelled. Progress already saved is kept." };
}

export async function deleteWebsiteJob(
  jobId: string,
): Promise<WebsiteActionFeedback> {
  const { supabase } = await requireAdmin();
  if (!isUuid(jobId)) {
    return { error: "Invalid job.", success: null };
  }

  const { data: job, error } = await supabase
    .from("website_import_jobs")
    .select("id, status, job_type, parent_job_id")
    .eq("id", jobId)
    .maybeSingle();
  if (error) {
    return { error: friendlyDbError(error), success: null };
  }
  if (!job) {
    return { error: "This job no longer exists.", success: null };
  }
  if (isActiveStatus(job.status)) {
    return { error: "Cancel the running job before deleting it.", success: null };
  }

  if (job.job_type === "scan") {
    const { count, error: childError } = await supabase
      .from("website_import_jobs")
      .select("id", { count: "exact", head: true })
      .eq("parent_job_id", jobId);
    if (childError) {
      return { error: friendlyDbError(childError), success: null };
    }
    if ((count ?? 0) > 0) {
      return {
        error:
          "This scan has import history. Delete those import jobs first, or keep the scan for reference.",
        success: null,
      };
    }
  }

  const { error: deleteError } = await supabase
    .from("website_import_jobs")
    .delete()
    .eq("id", jobId);
  if (deleteError) {
    return { error: friendlyDbError(deleteError), success: null };
  }

  revalidateImporter();
  return { error: null, success: "Job deleted." };
}

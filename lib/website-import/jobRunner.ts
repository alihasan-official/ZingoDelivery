import { createHash } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  detectImageType,
  imageDimensions,
  MAX_IMAGE_PIXELS,
} from "@/lib/catalog/imageType";
import { canonicalMainCategoryName } from "@/lib/catalog/taxonomy";
import { slugify } from "@/lib/text/slug";
import type {
  Database,
  Json,
  ProductStatus,
  WebsiteImportCategoryRow,
  WebsiteImportJobRow,
  WebsiteImportJobUpdate,
  WebsiteImportPageRow,
  WebsiteImportProductRow,
  WebsiteImportProductStatus,
  WebsiteImportSourceRow,
} from "@/types/database";

import { extractProduct, parseCataloguePage, parseSitemapXml } from "./extract";
import { WebsiteFetcher, WebsiteFetchError } from "./fetch";
import { createImportJob } from "./jobs";
import {
  DELIVERYHOBE_DEFAULT_STOCK,
  deliveryHobeCategoryFeedUrl,
  deliveryHobeSourceKey,
  isDeliveryHobeUrl,
  type DeliveryHobeCategoryRef,
} from "./deliveryhobe";
import { hashSource, isJsonObject } from "./html";
import {
  detectPlatform,
  findApiBaseCandidates,
  genericApiRawProductCount,
  genericApiTotalCount,
  parseGenericApiProducts,
  parseShopifyCollections,
  parseShopifyProducts,
  parseWooCategories,
  parseWooProducts,
  parseWpRestProducts,
} from "./platform";
import { decryptWebsiteSecret } from "./secrets";
import {
  categoryPathFromUrl,
  cleanCrawlUrl,
  humanizeSegment,
  isLikelyCategoryUrl,
  isLikelyProductUrl,
  isSameRegistrableDomain,
  isUtilityPath,
  normaliseTags,
} from "./urlSafety";
import type {
  CataloguePageParse,
  ExtractedProduct,
  ImportedAttribute,
  ImportedImage,
  ImportedVariation,
  PlatformCategoryCandidate,
} from "./types";

type TypedSupabase = SupabaseClient<Database>;

const ACTIVE_STATUSES = new Set<string>([
  "queued",
  "discovering",
  "extracting",
  "importing",
]);
const PRODUCT_IMAGE_BUCKET = "product-images";
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const DEFAULT_BUDGET_MS = 25_000;
const STALE_PAGE_MS = 120_000;
const MAX_EVENTS_PER_JOB = 500;
const MAX_IMAGES_PER_PRODUCT = 30;
const API_PAGE_LIMIT = 50;
const API_PROBES: Array<{ path: string; style: "v2" | "generic" }> = [
  { path: `/v2/web/products?limit=${API_PAGE_LIMIT}&page=1`, style: "v2" },
  { path: `/api/products?limit=${API_PAGE_LIMIT}&page=1`, style: "generic" },
  { path: `/api/v1/products?limit=${API_PAGE_LIMIT}&page=1`, style: "generic" },
  { path: `/api/store/products?limit=${API_PAGE_LIMIT}&page=1`, style: "generic" },
  { path: `/api/v2/web/products?limit=${API_PAGE_LIMIT}&page=1`, style: "v2" },
];
const MAX_PRODUCT_ATTEMPTS = 3;
const PRODUCT_RETRY_BASE_MS = 30_000;
const PRODUCT_RETRY_MAX_MS = 5 * 60_000;

/** Exponential backoff before a failed product import is attempted again. */
function productRetryDelayMs(attempts: number): number {
  const exponent = Math.max(0, attempts - 1);
  return Math.min(
    PRODUCT_RETRY_MAX_MS,
    PRODUCT_RETRY_BASE_MS * 2 ** exponent,
  );
}

type RunTrigger = "admin" | "cron";

export type WebsiteJobRunResult = {
  claimed: boolean;
  job: WebsiteImportJobRow | null;
  error: string | null;
};

type PreparedImage = {
  url: string;
  sourceUrl: string;
  alt: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function numberValue(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function stringValue(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function parseImages(value: Json): ImportedImage[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const images: ImportedImage[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) {
      continue;
    }
    const url = stringValue(entry.url);
    if (!url) {
      continue;
    }
    images.push({
      url,
      alt: typeof entry.alt === "string" ? entry.alt : null,
    });
    if (images.length >= MAX_IMAGES_PER_PRODUCT) {
      break;
    }
  }
  return images;
}

function parseAttributes(value: Json): ImportedAttribute[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const attributes: ImportedAttribute[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) {
      continue;
    }
    const name = stringValue(entry.name);
    const values = Array.isArray(entry.values)
      ? entry.values.filter(
          (item): item is string => typeof item === "string" && item.length > 0,
        )
      : [];
    if (name && values.length > 0) {
      attributes.push({ name: name.slice(0, 80), values: values.slice(0, 20) });
    }
    if (attributes.length >= 24) {
      break;
    }
  }
  return attributes;
}

function parseVariations(value: Json): ImportedVariation[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const variations: ImportedVariation[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) {
      continue;
    }
    const name = stringValue(entry.name);
    if (!name) {
      continue;
    }
    const attributes: Record<string, string> = {};
    if (isRecord(entry.attributes)) {
      for (const [key, raw] of Object.entries(entry.attributes)) {
        if (typeof raw === "string" && key.trim()) {
          attributes[key.slice(0, 80)] = raw.slice(0, 200);
        }
      }
    }
    variations.push({
      id: typeof entry.id === "string" ? entry.id : null,
      name: name.slice(0, 160),
      sku: typeof entry.sku === "string" ? entry.sku.slice(0, 160) : null,
      price:
        typeof entry.price === "number" && Number.isFinite(entry.price)
          ? entry.price
          : null,
      compare_at_price:
        typeof entry.compare_at_price === "number" &&
        Number.isFinite(entry.compare_at_price)
          ? entry.compare_at_price
          : null,
      availability:
        typeof entry.availability === "string" ? entry.availability : null,
      attributes,
      image_url:
        typeof entry.image_url === "string" ? entry.image_url : null,
    });
    if (variations.length >= 100) {
      break;
    }
  }
  return variations;
}

function canonicalUrl(raw: string): string {
  try {
    const url = new URL(raw);
    url.hash = "";
    if (url.pathname.length > 1) {
      url.pathname = url.pathname.replace(/\/+$/, "");
    }
    url.hostname = url.hostname.toLowerCase();
    return url.toString();
  } catch {
    return raw.trim();
  }
}

function clampProgress(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function sourcePrice(
  rawPrice: number,
  source: Pick<WebsiteImportSourceRow, "currency_rate" | "price_markup_percent">,
): number {
  const rate =
    Number.isFinite(source.currency_rate) && source.currency_rate > 0
      ? source.currency_rate
      : 1;
  const markup =
    Number.isFinite(source.price_markup_percent)
      ? source.price_markup_percent
      : 0;
  const value = rawPrice * rate * (1 + markup / 100);
  return Math.max(0, Math.round(value * 100) / 100);
}

function externalKeyForProduct(
  externalId: string | null,
  sourceUrl: string,
): string {
  return (externalId?.trim() || canonicalUrl(sourceUrl)).slice(0, 1000);
}

function productStatusForImport(
  source: WebsiteImportSourceRow,
  price: number,
): ProductStatus {
  // DeliveryHobe is the one supported catalogue: its products go public
  // immediately (with stock shown), never parked as drafts.
  if (isDeliveryHobeUrl(source.source_url)) {
    return "published";
  }
  if (source.default_product_status === "published" && price > 0) {
    return "published";
  }
  return "draft";
}

/** Validated DeliveryHobe category refs from a category-mode scan job. */
function deliveryHobeCategoriesFromSettings(
  settings: Json,
): DeliveryHobeCategoryRef[] | null {
  if (!isJsonObject(settings) || settings["deliveryhobe_category_mode"] !== true) {
    return null;
  }
  const raw = settings["deliveryhobe_categories"];
  if (!Array.isArray(raw)) {
    return [];
  }
  const categories: DeliveryHobeCategoryRef[] = [];
  for (const entry of raw) {
    if (!isJsonObject(entry)) {
      continue;
    }
    const id = entry["id"];
    const slug = entry["slug"];
    if (
      typeof id !== "number" ||
      !Number.isInteger(id) ||
      id <= 0 ||
      typeof slug !== "string" ||
      !slug
    ) {
      continue;
    }
    const name = entry["name"];
    categories.push({
      id,
      slug,
      name: typeof name === "string" && name.trim() ? name.trim() : slug,
    });
  }
  return categories.slice(0, 100);
}

function progressForJob(
  job: WebsiteImportJobRow,
  source: WebsiteImportSourceRow,
): number {
  if (job.job_type === "import") {
    if (job.total_products <= 0) {
      return job.status === "completed" ? 100 : 0;
    }
    return clampProgress(
      (job.processed_products / job.total_products) * 100,
    );
  }

  if (job.status === "review" || job.status === "completed") {
    return 100;
  }

  if (job.status === "importing") {
    const total = Math.max(job.total_products, job.products_found, 1);
    return clampProgress(50 + (job.processed_products / total) * 50);
  }

  const pagesTarget = Math.max(
    25,
    Math.min(source.max_pages, Math.max(80, source.max_products / 2)),
  );
  return clampProgress(
    Math.min(50, 5 + (job.pages_fetched / pagesTarget) * 45),
  );
}

async function insertEvent(
  supabase: TypedSupabase,
  jobId: string,
  level: "info" | "success" | "warn" | "error",
  message: string,
): Promise<void> {
  await supabase.from("website_import_events").insert({
    job_id: jobId,
    level,
    message: message.slice(0, 1000),
  });
}

async function trimEvents(
  supabase: TypedSupabase,
  jobId: string,
): Promise<void> {
  const { count } = await supabase
    .from("website_import_events")
    .select("id", { count: "exact", head: true })
    .eq("job_id", jobId);

  if ((count ?? 0) <= MAX_EVENTS_PER_JOB) {
    return;
  }

  const { data: oldest } = await supabase
    .from("website_import_events")
    .select("id")
    .eq("job_id", jobId)
    .order("id", { ascending: true })
    .limit((count ?? 0) - MAX_EVENTS_PER_JOB);

  if (oldest && oldest.length > 0) {
    await supabase
      .from("website_import_events")
      .delete()
      .in(
        "id",
        oldest.map((row) => row.id),
      );
  }
}

class WebsiteJobRunner {
  private readonly supabase: TypedSupabase;
  private job: WebsiteImportJobRow;
  private source: WebsiteImportSourceRow;
  private readonly leaseToken: string;
  private readonly deadline: number;
  private readonly trigger: RunTrigger;
  private fetcher: WebsiteFetcher | null = null;
  private readonly pagesSeen = new Set<string>();
  private readonly categoriesByPath = new Map<string, WebsiteImportCategoryRow>();
  private readonly categoriesByExternal = new Map<string, WebsiteImportCategoryRow>();
  private readonly zingoCategoryByParentName = new Map<string, string>();
  private readonly sourceCategoriesByJob = new Map<
    string,
    Map<string, WebsiteImportCategoryRow>
  >();
  private readonly resolvedSourceCategory = new Map<string, string | null>();
  private readonly imageUrlCache = new Map<string, string>();
  private productPageCount = 0;
  private categoryPageCount = 0;
  private sitemapPageCount = 0;

  constructor(input: {
    supabase: TypedSupabase;
    job: WebsiteImportJobRow;
    source: WebsiteImportSourceRow;
    leaseToken: string;
    deadline: number;
    trigger: RunTrigger;
  }) {
    this.supabase = input.supabase;
    this.job = input.job;
    this.source = input.source;
    this.leaseToken = input.leaseToken;
    this.deadline = input.deadline;
    this.trigger = input.trigger;
  }

  private async log(
    level: "info" | "success" | "warn" | "error",
    message: string,
  ): Promise<void> {
    await insertEvent(this.supabase, this.job.id, level, message);
  }

  private async patchJob(patch: WebsiteImportJobUpdate): Promise<void> {
    const { error } = await this.supabase
      .from("website_import_jobs")
      .update(patch)
      .eq("id", this.job.id);

    if (error) {
      throw new Error(error.message);
    }

    this.job = { ...this.job, ...patch };
  }

  private async reloadJob(): Promise<void> {
    const { data, error } = await this.supabase
      .from("website_import_jobs")
      .select("*")
      .eq("id", this.job.id)
      .maybeSingle();
    if (error) {
      throw new Error(error.message);
    }
    if (data) {
      this.job = data;
    }
  }

  private async syncProgress(stage: string): Promise<void> {
    const progress = Math.max(
      this.job.progress,
      progressForJob(this.job, this.source),
    );
    // Persist products_found too: it is only tracked in memory while a
    // page batch runs, and a lost lease would otherwise rebase the cap
    // checks (max_products) and the admin progress from a stale zero.
    await this.patchJob({
      stage,
      progress,
      products_found: this.job.products_found,
    });
  }

  private async loadPages(): Promise<void> {
    this.pagesSeen.clear();
    this.productPageCount = 0;
    this.categoryPageCount = 0;
    this.sitemapPageCount = 0;

    const { data, error } = await this.supabase
      .from("website_import_pages")
      .select("url, kind")
      .eq("job_id", this.job.id)
      .limit(20_000);
    if (error) {
      throw new Error(error.message);
    }

    for (const page of data ?? []) {
      this.pagesSeen.add(page.url);
      if (page.kind === "product") {
        this.productPageCount += 1;
      } else if (page.kind === "category") {
        this.categoryPageCount += 1;
      } else if (page.kind === "sitemap") {
        this.sitemapPageCount += 1;
      }
    }
  }

  private async loadCategories(): Promise<void> {
    this.categoriesByPath.clear();
    this.categoriesByExternal.clear();

    const { data, error } = await this.supabase
      .from("website_import_categories")
      .select("*")
      .eq("job_id", this.job.id)
      .limit(2000);
    if (error) {
      throw new Error(error.message);
    }

    for (const category of data ?? []) {
      this.categoriesByPath.set(category.source_path.toLowerCase(), category);
      if (category.external_id) {
        this.categoriesByExternal.set(category.external_id, category);
      }
    }
  }

  private async resetStalePages(): Promise<void> {
    const cutoff = new Date(Date.now() - STALE_PAGE_MS).toISOString();
    const { data: stale, error } = await this.supabase
      .from("website_import_pages")
      .select("id, attempts")
      .eq("job_id", this.job.id)
      .eq("status", "processing")
      .lt("updated_at", cutoff)
      .limit(100);

    if (error) {
      throw new Error(error.message);
    }

    for (const page of stale ?? []) {
      const failed = page.attempts >= 3;
      await this.supabase
        .from("website_import_pages")
        .update({
          status: failed ? "failed" : "pending",
          error: failed
            ? "The page could not be processed after three attempts."
            : null,
        })
        .eq("id", page.id);
      if (failed) {
        this.job = {
          ...this.job,
          pages_failed: this.job.pages_failed + 1,
        };
      }
    }
  }

  /**
   * A previous pass may have claimed a product and died before recording
   * the outcome. Return those rows to the ready queue for another attempt,
   * unless their attempt budget is already spent — those become terminal
   * failures so completion reconciliation can account for them.
   */
  private async resetStaleImportingProducts(): Promise<void> {
    if (this.job.job_type !== "import" && this.job.job_type !== "sync") {
      return;
    }

    const { data: stale, error } = await this.supabase
      .from("website_import_products")
      .select("id, attempts, name")
      .eq("importing_job_id", this.job.id)
      .eq("status", "importing")
      .limit(500);

    if (error) {
      throw new Error(error.message);
    }
    if (!stale || stale.length === 0) {
      return;
    }

    let terminalFailures = 0;
    for (const row of stale) {
      const exhausted = (row.attempts ?? 0) >= MAX_PRODUCT_ATTEMPTS;
      const { error: updateError } = await this.supabase
        .from("website_import_products")
        .update({
          status: exhausted ? "failed" : "ready",
          importing_job_id: null,
          error: exhausted
            ? "Import did not finish after three attempts."
            : null,
          next_retry_at: null,
        })
        .eq("id", row.id)
        .eq("status", "importing");
      if (updateError) {
        throw new Error(updateError.message);
      }
      if (exhausted) {
        terminalFailures += 1;
      }
    }

    if (terminalFailures > 0) {
      await this.patchJob({
        processed_products: this.job.processed_products + terminalFailures,
        failed_products: this.job.failed_products + terminalFailures,
      });
      await this.log(
        "error",
        `${terminalFailures} product${terminalFailures === 1 ? "" : "s"} failed after three attempts in an interrupted pass.`,
      );
    }
  }

  private async buildFetcher(): Promise<WebsiteFetcher> {
    let secret: string | null = null;

    if (this.source.auth_type !== "none") {
      if (!this.source.auth_secret_encrypted) {
        throw new Error(
          "This source requires authorized access, but no credential is stored. Edit the source and add it.",
        );
      }
      try {
        secret = decryptWebsiteSecret(this.source.auth_secret_encrypted);
      } catch (error) {
        throw new Error(
          error instanceof Error
            ? error.message
            : "Authorized access could not be decrypted.",
        );
      }
    }

    return new WebsiteFetcher({
      sourceUrl: this.source.source_url,
      userAgent: this.source.user_agent,
      auth: {
        type: this.source.auth_type,
        username: this.source.auth_username,
        headerName: this.source.auth_header_name,
        secret,
      },
      respectRobots: this.source.respect_robots,
      delayMs: this.source.request_delay_ms,
    });
  }

  async execute(): Promise<void> {
    await this.loadPages();
    await this.loadCategories();
    await this.resetStalePages();
    await this.resetStaleImportingProducts();

    // Rebase in-memory scan counters from the database: a previous pass
    // may have stored products past the last persisted products_found.
    if (this.job.job_type !== "import") {
      await this.refreshCounts();
    }

    this.fetcher = await this.buildFetcher();

    while (Date.now() < this.deadline) {
      await this.reloadJob();

      if (!ACTIVE_STATUSES.has(this.job.status)) {
        return;
      }

      if (this.job.job_type === "import") {
        const processed = await this.processImportProduct();
        if (!processed) {
          await this.finishImport();
          return;
        }
        continue;
      }

      if (this.job.job_type === "sync" && this.job.status === "importing") {
        const processed = await this.processSyncProduct();
        if (!processed) {
          await this.finishSync();
          return;
        }
        continue;
      }

      if (this.job.status === "review") {
        return;
      }

      const page = await this.claimNextPage();
      if (!page) {
        if (this.job.job_type === "sync") {
          await this.beginSyncApply();
          continue;
        }
        await this.finishScan();
        return;
      }

      await this.processPage(page);
      await this.syncProgress(
        page.kind === "product"
          ? `Extracting product details — ${this.job.products_found} found`
          : `Discovering catalogue structure — ${this.job.categories_found} categories, ${this.job.products_found} products`,
      );
    }

    await this.syncProgress(
      `Background pass complete — ${this.job.pages_fetched} pages checked; continue to resume`,
    );
  }

  private async claimNextPage(): Promise<WebsiteImportPageRow | null> {
    const { data: page, error } = await this.supabase
      .from("website_import_pages")
      .select("*")
      .eq("job_id", this.job.id)
      .eq("status", "pending")
      .order("id", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (error) {
      throw new Error(error.message);
    }
    if (!page) {
      return null;
    }

    const { data: claimed, error: claimError } = await this.supabase
      .from("website_import_pages")
      .update({
        status: "processing",
        attempts: page.attempts + 1,
        error: null,
      })
      .eq("id", page.id)
      .eq("status", "pending")
      .select("*")
      .maybeSingle();

    if (claimError) {
      throw new Error(claimError.message);
    }
    if (!claimed) {
      return null;
    }

    if (claimed.kind === "product") {
      this.productPageCount += 1;
    }
    return claimed;
  }

  private async enqueuePages(
    entries: Array<{
      url: string;
      kind: WebsiteImportPageRow["kind"];
      categoryId?: string | null;
      depth?: number;
    }>,
  ): Promise<void> {
    if (entries.length === 0) {
      return;
    }

    const unique = new Map<string, (typeof entries)[number]>();
    for (const entry of entries) {
      if (!entry.url || this.pagesSeen.has(entry.url)) {
        continue;
      }
      if (this.pagesSeen.size >= this.source.max_pages) {
        break;
      }
      if (entry.kind === "product") {
        if (this.productPageCount >= this.source.max_products) {
          continue;
        }
        this.productPageCount += 1;
      } else if (entry.kind === "category") {
        if (this.categoryPageCount >= this.source.max_categories * 6 + 20) {
          continue;
        }
        this.categoryPageCount += 1;
      } else if (entry.kind === "sitemap") {
        if (this.sitemapPageCount >= 40) {
          continue;
        }
        this.sitemapPageCount += 1;
      }
      unique.set(entry.url, entry);
    }

    if (unique.size === 0) {
      return;
    }

    const rows = [...unique.values()].map((entry) => ({
      job_id: this.job.id,
      url: entry.url,
      kind: entry.kind,
      category_id: entry.categoryId ?? null,
      depth: entry.depth ?? 0,
    }));

    const { error } = await this.supabase
      .from("website_import_pages")
      .upsert(rows, {
        onConflict: "job_id,url",
        ignoreDuplicates: true,
      });

    if (error) {
      throw new Error(error.message);
    }

    for (const entry of unique.values()) {
      this.pagesSeen.add(entry.url);
    }
  }

  private async ensureCategoryPath(
    path: string[],
    options: {
      url?: string | null;
      imageUrl?: string | null;
      description?: string | null;
      externalId?: string | null;
    } = {},
  ): Promise<WebsiteImportCategoryRow | null> {
    const names: string[] = [];
    for (const raw of path) {
      const name = raw
        .replace(/\s+/g, " ")
        .replace(/[>/|]+/g, " ")
        .trim()
        .slice(0, 80);
      if (name.length < 2) {
        continue;
      }
      if (names[names.length - 1]?.toLowerCase() === name.toLowerCase()) {
        continue;
      }
      names.push(name);
      if (names.length >= 5) {
        break;
      }
    }

    if (names.length === 0) {
      return null;
    }

    const sourcePath = names.join(" / ");
    const cacheKey = sourcePath.toLowerCase();
    const cached = this.categoriesByPath.get(cacheKey);
    if (cached) {
      if (options.externalId && !cached.external_id) {
        await this.supabase
          .from("website_import_categories")
          .update({
            external_id: options.externalId,
            source_url: options.url ?? cached.source_url,
            image_url: cached.image_url ?? options.imageUrl ?? null,
            description: cached.description ?? options.description ?? null,
          })
          .eq("id", cached.id);
        cached.external_id = options.externalId;
        if (!cached.image_url && options.imageUrl) {
          cached.image_url = options.imageUrl;
        }
        this.categoriesByExternal.set(options.externalId, cached);
      } else if (!cached.image_url && options.imageUrl) {
        await this.supabase
          .from("website_import_categories")
          .update({ image_url: options.imageUrl.slice(0, 2000) })
          .eq("id", cached.id);
        cached.image_url = options.imageUrl;
      }
      return cached;
    }

    if (this.categoriesByPath.size >= this.source.max_categories) {
      return null;
    }

    const parent =
      names.length > 1
        ? await this.ensureCategoryPath(names.slice(0, -1), options)
        : null;

    const { data: inserted, error } = await this.supabase
      .from("website_import_categories")
      .insert({
        job_id: this.job.id,
        parent_id: parent?.id ?? null,
        external_id: options.externalId ?? null,
        source_path: sourcePath,
        name: names[names.length - 1],
        source_url: options.url?.slice(0, 2000) ?? null,
        image_url: options.imageUrl?.slice(0, 2000) ?? null,
        description: options.description?.slice(0, 1000) ?? null,
        depth: names.length - 1,
        selected: true,
      })
      .select("*")
      .maybeSingle();

    if (error) {
      if (error.code === "23505") {
        const { data: existing } = await this.supabase
          .from("website_import_categories")
          .select("*")
          .eq("job_id", this.job.id)
          .eq("source_path", sourcePath)
          .maybeSingle();
        if (existing) {
          this.categoriesByPath.set(cacheKey, existing);
          if (existing.external_id) {
            this.categoriesByExternal.set(existing.external_id, existing);
          }
          return existing;
        }
      }
      throw new Error(error.message);
    }

    if (!inserted) {
      return null;
    }

    this.categoriesByPath.set(cacheKey, inserted);
    if (inserted.external_id) {
      this.categoriesByExternal.set(inserted.external_id, inserted);
    }

    // Keep parent counters/labels fresh; this is cheap because it happens
    // only when a new path appears.
    if (parent) {
      await this.supabase
        .from("website_import_categories")
        .update({ product_count: parent.product_count })
        .eq("id", parent.id);
    }

    if (this.categoriesByPath.size <= 25) {
      await this.log(
        "info",
        `Category discovered: ${sourcePath.slice(0, 300)}`,
      );
    }

    return inserted;
  }

  private async ensureExternalCategory(
    candidate: PlatformCategoryCandidate,
    path: string[],
  ): Promise<WebsiteImportCategoryRow | null> {
    if (candidate.externalId) {
      const known = this.categoriesByExternal.get(candidate.externalId);
      if (known) {
        return known;
      }
    }

    const category = await this.ensureCategoryPath(path, {
      url: candidate.sourceUrl,
      imageUrl: candidate.imageUrl,
      description: candidate.description,
      externalId: candidate.externalId,
    });

    if (category && candidate.productCount > 0) {
      const { error } = await this.supabase
        .from("website_import_categories")
        .update({ product_count: candidate.productCount })
        .eq("id", category.id);
      if (!error) {
        category.product_count = candidate.productCount;
      }
    }

    return category;
  }

  private async storeExtractedProduct(
    extracted: ExtractedProduct,
    fallbackCategoryId: string | null,
  ): Promise<void> {
    const sourceUrl = canonicalUrl(extracted.sourceUrl);
    let category: WebsiteImportCategoryRow | null = null;

    if (extracted.primaryCategoryExternalId) {
      category =
        this.categoriesByExternal.get(extracted.primaryCategoryExternalId) ??
        null;
    }

    if (!category && extracted.categoryPath.length > 0) {
      category = await this.ensureCategoryPath(extracted.categoryPath, {
        url: sourceUrl,
        imageUrl: extracted.images[0]?.url ?? null,
      });
    }

    const categoryId = category?.id ?? fallbackCategoryId;
    // DeliveryHobe category scans import everything found (the admin can
    // still deselect individual products in review).
    const selected =
      isDeliveryHobeUrl(this.source.source_url) ||
      this.source.include_out_of_stock ||
      extracted.availability !== "out_of_stock";
    const row = {
      job_id: this.job.id,
      category_id: categoryId,
      source_url: sourceUrl,
      external_id: extracted.externalId?.slice(0, 500) ?? null,
      name: extracted.name.slice(0, 240),
      description: extracted.description,
      brand: extracted.brand,
      sku: extracted.sku,
      price: extracted.price,
      compare_at_price: extracted.compareAtPrice,
      currency: extracted.currency.slice(0, 8),
      availability: extracted.availability,
      tags: normaliseTags(extracted.tags),
      source_collections: normaliseTags(extracted.collections),
      images: extracted.images as unknown as Json,
      attributes: extracted.attributes as unknown as Json,
      variations: extracted.variations as unknown as Json,
      selected,
      source_hash: extracted.sourceHash,
    };

    const { data: existing, error: existingError } = await this.supabase
      .from("website_import_products")
      .select("id, status")
      .eq("job_id", this.job.id)
      .eq("source_url", sourceUrl)
      .maybeSingle();

    if (existingError) {
      throw new Error(existingError.message);
    }

    if (existing) {
      const { error } = await this.supabase
        .from("website_import_products")
        .update(row)
        .eq("id", existing.id)
        .in("status", ["ready", "failed"]);
      if (error) {
        throw new Error(error.message);
      }
      return;
    }

    const { error } = await this.supabase
      .from("website_import_products")
      .insert(row);

    if (error) {
      if (error.code === "23505") {
        return;
      }
      throw new Error(error.message);
    }

    this.job = {
      ...this.job,
      products_found: this.job.products_found + 1,
    };

    if (this.job.products_found % 25 === 0) {
      // Persist periodically so a resumed pass rebases from the database
      // instead of recounting from a stale in-memory value.
      try {
        await this.patchJob({
          products_found: this.job.products_found,
        });
      } catch {
        // The next milestone (or finishScan's refreshCounts) persists it.
      }
      await this.log(
        "info",
        `${this.job.products_found} products discovered so far.`,
      );
    }
  }

  private homepageSitemapCandidates(): string[] {
    const origin = new URL(this.source.source_url).origin;
    return [
      `${origin}/sitemap.xml`,
      `${origin}/sitemap_index.xml`,
      `${origin}/product-sitemap.xml`,
    ].filter((url, index, list) => list.indexOf(url) === index);
  }

  private async discoverSitemaps(page: WebsiteImportPageRow): Promise<boolean> {
    if (page.kind !== "home" || !this.fetcher) {
      return false;
    }

    const candidates: string[] = [];
    try {
      const sitemaps = await this.fetcher.getSitemapUrls();
      for (const sitemap of sitemaps) {
        const cleaned = cleanCrawlUrl(sitemap, this.source.source_url);
        if (cleaned) {
          candidates.push(cleaned);
        }
      }
    } catch {
      // robots.txt is optional; default sitemap probes below still help.
    }

    if (candidates.length === 0) {
      candidates.push(...this.homepageSitemapCandidates());
    }

    await this.enqueuePages(
      candidates.slice(0, 10).map((url) => ({
        url,
        kind: "sitemap" as const,
        depth: 1,
      })),
    );
    return true;
  }

  private async processHomePage(page: WebsiteImportPageRow): Promise<void> {
    // DeliveryHobe category mode: the admin supplied category links, the
    // action resolved them to numeric ids, and now each category's product
    // feed pages are queued directly — no homepage crawl needed.
    const deliveryHobeCategories = deliveryHobeCategoriesFromSettings(
      this.job.settings,
    );
    if (deliveryHobeCategories) {
      if (deliveryHobeCategories.length === 0) {
        throw new Error(
          "This DeliveryHobe category scan has no valid categories. Start a new category scan from the Website importer page.",
        );
      }
      await this.enqueuePages(
        deliveryHobeCategories.map((category) => ({
          url: deliveryHobeCategoryFeedUrl(category.id, 1),
          kind: "api_products" as const,
          depth: 1,
        })),
      );
      const names = deliveryHobeCategories.map((category) => category.name);
      await this.patchJob({
        platform: "api",
        stage: `Reading DeliveryHobe categories: ${names.join(", ").slice(0, 160)}`,
      });
      await this.log(
        "success",
        `DeliveryHobe category scan: reading every product in ${names.join(", ")} from the products API.`,
      );
      return;
    }

    if (!this.fetcher) {
      throw new Error("The website fetcher is unavailable.");
    }

    const fetched = await this.fetcher.fetchPage(page.url);
    const html = fetched.text;
    const marker = detectPlatform(html);

    if (this.source.discovery_mode !== "generic") {
      const tryShopifyFirst =
        this.source.discovery_mode === "shopify" || marker === "shopify";
      const tryWooFirst =
        this.source.discovery_mode === "woocommerce" || marker === "woocommerce";

      const order =
        tryShopifyFirst && !tryWooFirst
          ? (["shopify", "woocommerce"] as const)
          : tryWooFirst && !tryShopifyFirst
            ? (["woocommerce", "shopify"] as const)
            : (["shopify", "woocommerce"] as const);

      for (const platform of order) {
        const found =
          platform === "shopify"
            ? await this.tryShopify(fetched.finalUrl)
            : await this.tryWooCommerce(fetched.finalUrl);
        if (found) {
          await this.patchJob({
            platform,
            stage:
              platform === "shopify"
                ? "Reading the Shopify catalogue feed"
                : "Reading the WooCommerce catalogue feed",
          });
          await this.log(
            "success",
            platform === "shopify"
              ? "Shopify catalogue API detected. Reading products, variants and collections directly."
              : "WooCommerce catalogue API detected. Reading products, attributes and categories directly.",
          );
          return;
        }
      }

      await this.log(
        "warn",
        "No public Shopify/WooCommerce catalogue feed was found. Checking for a store JSON API and falling back to page discovery.",
      );
    }

    // JS storefronts with no server-rendered catalogue: discover the
    // site's own JSON API (embedded in its JS bundles) and read it.
    if (await this.tryApiDiscovery(html, fetched.finalUrl)) {
      await this.patchJob({
        platform: "api",
        stage: "Reading the store catalogue API feed",
      });
      await this.log(
        "success",
        "Store JSON API detected in the site's JavaScript. Reading products directly from the API feed.",
      );
      return;
    }

    const parsed = parseCataloguePage(html, fetched.finalUrl, this.source.source_url);
    await this.handleGenericCataloguePage(parsed, page, fetched.finalUrl);
    await this.discoverSitemaps(page);

    if (parsed.productLinks.length === 0 && parsed.categoryLinks.length === 0) {
      await this.log(
        "warn",
        "The homepage did not expose crawlable links. Sitemaps and product structured data will still be checked.",
      );
    } else {
      await this.log(
        "info",
        `Homepage scanned: ${parsed.categoryLinks.length} category links and ${parsed.productLinks.length} product links found.`,
      );
    }
  }

  private async tryShopify(baseUrl: string): Promise<boolean> {
    if (!this.fetcher) {
      return false;
    }
    const origin = new URL(baseUrl).origin;
    const productsUrl = `${origin}/products.json?limit=250&page=1`;

    try {
      const data = await this.fetcher.fetchJson(productsUrl);
      if (
        !isJsonObject(data) ||
        !Array.isArray(data["products"]) ||
        data["products"].length === 0
      ) {
        return false;
      }
      await this.processShopifyProducts(data, productsUrl);

      const collectionsUrl = `${origin}/collections.json?limit=250&page=1`;
      await this.enqueuePages([
        {
          url: collectionsUrl,
          kind: "shopify_collections",
          depth: 1,
        },
      ]);
      return true;
    } catch {
      return false;
    }
  }

  private async tryWooCommerce(baseUrl: string): Promise<boolean> {
    if (!this.fetcher) {
      return false;
    }
    const origin = new URL(baseUrl).origin;

    // Preferred: WooCommerce Store API.
    const storeUrl = `${origin}/wp-json/wc/store/v1/products?per_page=100&page=1`;
    try {
      const data = await this.fetcher.fetchJson(storeUrl);
      if (Array.isArray(data) && data.length > 0) {
        await this.processWooProducts(data, storeUrl);

        const categoriesUrl = `${origin}/wp-json/wc/store/v1/products/categories?per_page=100&page=1`;
        await this.enqueuePages([
          {
            url: categoriesUrl,
            kind: "woo_categories",
            depth: 1,
          },
        ]);
        return true;
      }
    } catch {
      // Fall through to the classic WP REST API below.
    }

    // Fallback: classic WP REST products (Store API disabled/blocked).
    const wpUrl = `${origin}/wp-json/wp/v2/product?per_page=100&page=1&_embed=1`;
    try {
      const data = await this.fetcher.fetchJson(wpUrl);
      if (!Array.isArray(data) || data.length === 0) {
        return false;
      }
      const products = await this.processWooWpProducts(data, wpUrl);
      return products > 0;
    } catch {
      return false;
    }
  }

  private async processWooWpProducts(
    data: unknown,
    pageUrl: string,
  ): Promise<number> {
    const products = parseWpRestProducts(
      data,
      pageUrl,
      this.source.currency,
    );
    for (const product of products) {
      if (this.job.products_found >= this.source.max_products) {
        break;
      }
      await this.storeExtractedProduct(product, null);
    }

    if (Array.isArray(data) && data.length >= 100) {
      const next = new URL(pageUrl);
      const page = Number.parseInt(next.searchParams.get("page") ?? "1", 10);
      next.searchParams.set("page", String(page + 1));
      await this.enqueuePages([
        { url: next.toString(), kind: "woo_products", depth: 1 },
      ]);
    }
    return products.length;
  }

  private async processApiProductsPage(
    data: unknown,
    pageUrl: string,
  ): Promise<number> {
    if (!isSameRegistrableDomain(pageUrl, this.source.source_url)) {
      return 0;
    }
    const style = pageUrl.includes("/v2/web/products") ? "v2" : "generic";
    const products = parseGenericApiProducts(data, {
      apiBaseUrl: new URL(pageUrl).origin,
      sourceOrigin: new URL(this.source.source_url).origin,
      style,
      defaultCurrency: this.source.currency,
    });

    for (const product of products) {
      if (this.job.products_found >= this.source.max_products) {
        break;
      }
      await this.storeExtractedProduct(product, null);
    }

    // Decide pagination from the RAW upstream page, not the parsed count:
    // a full page of 50 rows where a few fail validation still means the
    // next page exists. APIs reporting a total (meta.count) are honoured
    // the same way.
    const rawCount = genericApiRawProductCount(data);
    const pageUrlObject = new URL(pageUrl);
    const currentPage =
      Number.parseInt(pageUrlObject.searchParams.get("page") ?? "1", 10) || 1;
    const requestedLimit =
      Number.parseInt(
        pageUrlObject.searchParams.get("limit") ?? String(API_PAGE_LIMIT),
        10,
      ) || API_PAGE_LIMIT;
    const totalCount = genericApiTotalCount(data);
    const hasNextPage =
      rawCount >= requestedLimit ||
      (totalCount !== null && currentPage * requestedLimit < totalCount);
    if (
      (rawCount > 0 || hasNextPage) &&
      hasNextPage &&
      this.job.products_found < this.source.max_products
    ) {
      const next = new URL(pageUrl);
      next.searchParams.set("page", String(currentPage + 1));
      await this.enqueuePages([
        { url: next.toString(), kind: "api_products", depth: 1 },
      ]);
    }
    return products.length;
  }

  /**
   * JS storefronts (Next.js SPAs) often render nothing server-side and
   * load the catalogue from a JSON API on an api.* subdomain whose base
   * URL is embedded in the JS bundles. Discover that base from the page
   * and its script chunks, probe the known product-list endpoints, and
   * read the first feed that returns product-shaped records.
   */
  private async tryApiDiscovery(
    html: string,
    finalUrl: string,
  ): Promise<boolean> {
    if (!this.fetcher) {
      return false;
    }

    const probed = new Set<string>();
    const attemptCandidate = async (origin: string): Promise<boolean> => {
      if (probed.has(origin)) {
        return false;
      }
      probed.add(origin);
      if (!this.fetcher) {
        return false;
      }
      for (const probe of API_PROBES) {
        const url = `${origin}${probe.path}`;
        try {
          const data = await this.fetcher.fetchJsonExternal(url);
          const count = await this.processApiProductsPage(data, url);
          if (count > 0) {
            return true;
          }
        } catch {
          // Not the right endpoint/host combination; try the next probe.
        }
      }
      return false;
    };

    // 1) API base embedded directly in the page HTML.
    for (const candidate of findApiBaseCandidates(html, this.source.source_url)) {
      if (await attemptCandidate(candidate)) {
        return true;
      }
    }

    // 2) API base embedded in the JS bundles the page loads. App/layout
    // chunks configure the API client, so check those first.
    const scriptUrls: string[] = [];
    for (
      const match of html.matchAll(
        /<script[^>]+src=["']([^"']+\.js[^"']*)["']/gi,
      )
    ) {
      try {
        const resolved = new URL(match[1] ?? "", finalUrl).toString();
        if (!scriptUrls.includes(resolved)) {
          scriptUrls.push(resolved);
        }
      } catch {
        continue;
      }
    }
    scriptUrls.sort((a, b) => {
      const aApp = a.includes("/app/") ? 0 : 1;
      const bApp = b.includes("/app/") ? 0 : 1;
      return aApp - bApp;
    });

    for (const scriptUrl of scriptUrls.slice(0, 30)) {
      if (Date.now() > this.deadline - 8_000) {
        break;
      }
      let chunkText: string;
      try {
        chunkText = await this.fetcher.fetchScriptText(scriptUrl);
      } catch {
        continue;
      }
      for (const candidate of findApiBaseCandidates(
        chunkText,
        this.source.source_url,
      )) {
        if (await attemptCandidate(candidate)) {
          return true;
        }
      }
    }

    return false;
  }

  private async processShopifyProducts(
    data: unknown,
    pageUrl: string,
  ): Promise<void> {
    const products = parseShopifyProducts(
      data,
      pageUrl,
      this.source.currency,
    );

    for (const product of products) {
      if (this.job.products_found >= this.source.max_products) {
        break;
      }
      await this.storeExtractedProduct(product, null);
    }

    const rawCount = isJsonObject(data) && Array.isArray(data["products"])
      ? data["products"].length
      : 0;
    if (rawCount >= 250) {
      const next = new URL(pageUrl);
      const page = Number.parseInt(next.searchParams.get("page") ?? "1", 10);
      next.searchParams.set("page", String(page + 1));
      await this.enqueuePages([
        { url: next.toString(), kind: "shopify_products", depth: 1 },
      ]);
    }
  }

  private async processShopifyCollections(
    data: unknown,
    pageUrl: string,
  ): Promise<void> {
    const collections = parseShopifyCollections(data, pageUrl);
    for (const collection of collections) {
      await this.ensureExternalCategory(collection, [collection.name]);
    }

    const rawCount = isJsonObject(data) && Array.isArray(data["collections"])
      ? data["collections"].length
      : 0;
    if (rawCount >= 250) {
      const next = new URL(pageUrl);
      const page = Number.parseInt(next.searchParams.get("page") ?? "1", 10);
      next.searchParams.set("page", String(page + 1));
      await this.enqueuePages([
        { url: next.toString(), kind: "shopify_collections", depth: 1 },
      ]);
    }
  }

  private async processWooProducts(
    data: unknown,
    pageUrl: string,
  ): Promise<void> {
    const products = parseWooProducts(data, pageUrl, this.source.currency);
    for (const product of products) {
      if (this.job.products_found >= this.source.max_products) {
        break;
      }
      await this.storeExtractedProduct(product, null);
    }

    if (Array.isArray(data) && data.length >= 100) {
      const next = new URL(pageUrl);
      const page = Number.parseInt(next.searchParams.get("page") ?? "1", 10);
      next.searchParams.set("page", String(page + 1));
      await this.enqueuePages([
        { url: next.toString(), kind: "woo_products", depth: 1 },
      ]);
    }
  }

  private async processWooCategories(
    data: unknown,
    pageUrl: string,
  ): Promise<void> {
    const categories = parseWooCategories(data);
    const byExternal = new Map(
      categories
        .filter((category) => category.externalId)
        .map((category) => [category.externalId, category]),
    );

    const pathFor = (category: PlatformCategoryCandidate): string[] => {
      const chain: string[] = [];
      const seen = new Set<string>();
      let current: PlatformCategoryCandidate | undefined = category;
      while (current && !seen.has(current.externalId)) {
        seen.add(current.externalId);
        chain.unshift(current.name);
        current = current.parentExternalId
          ? byExternal.get(current.parentExternalId)
          : undefined;
      }
      return chain;
    };

    for (const category of categories) {
      await this.ensureExternalCategory(category, pathFor(category));
    }

    if (Array.isArray(data) && data.length >= 100) {
      const next = new URL(pageUrl);
      const page = Number.parseInt(next.searchParams.get("page") ?? "1", 10);
      next.searchParams.set("page", String(page + 1));
      await this.enqueuePages([
        { url: next.toString(), kind: "woo_categories", depth: 1 },
      ]);
    }
  }

  private async handleGenericCataloguePage(
    parsed: CataloguePageParse,
    page: WebsiteImportPageRow,
    finalUrl: string,
  ): Promise<void> {
    let category = page.category_id
      ? [...this.categoriesByPath.values()].find(
          (entry) => entry.id === page.category_id,
        ) ?? null
      : null;

    if (!category && page.kind === "category") {
      const name = humanizeSegment(
        new URL(finalUrl).pathname.split("/").filter(Boolean).pop() ?? "",
      );
      const path =
        parsed.breadcrumbNames.length > 0
          ? parsed.breadcrumbNames.slice(-3)
          : categoryPathFromUrl(finalUrl, name);
      category = await this.ensureCategoryPath(path, {
        url: finalUrl,
        imageUrl: parsed.imageUrl,
        description: parsed.description,
      });
    } else if (category && parsed.imageUrl && !category.image_url) {
      const { error } = await this.supabase
        .from("website_import_categories")
        .update({ image_url: parsed.imageUrl.slice(0, 2000) })
        .eq("id", category.id);
      if (!error) {
        category.image_url = parsed.imageUrl;
      }
    }

    const categoryDepth = category?.depth ?? 0;

    // Listing cards are stored immediately: on JS-shell sites the detail
    // page may never parse, and the card (name + image + price) is still a
    // usable product. Full extraction later updates the same row by URL.
    for (const card of parsed.productCards ?? []) {
      if (this.job.products_found >= this.source.max_products) {
        break;
      }
      if (!card.name || card.name.length < 2) {
        continue;
      }
      await this.storeExtractedProduct(
        {
          sourceUrl: card.url,
          externalId: null,
          primaryCategoryExternalId: null,
          name: card.name,
          description: null,
          brand: null,
          sku: null,
          price: card.price ?? 0,
          compareAtPrice: null,
          currency: (card.currency ?? this.source.currency ?? "BDT").toUpperCase(),
          availability: null,
          tags: [],
          collections: category ? [category.name] : [],
          categoryPath: category
            ? category.source_path.split(" / ").filter(Boolean)
            : [],
          images: card.imageUrl
            ? [{ url: card.imageUrl, alt: card.name }]
            : [],
          attributes: [],
          variations: [],
          sourceHash: hashSource([card.url, card.name, card.price]),
        },
        category?.id ?? null,
      );
    }

    await this.enqueuePages(
      parsed.categoryLinks.map((link) => ({
        url: link.url,
        kind: "category" as const,
        depth: categoryDepth + 1,
        categoryId: null,
        // The category path is derived from the page breadcrumb or URL when
        // the queued page is opened.
      })),
    );

    await this.enqueuePages(
      parsed.productLinks.map((link) => ({
        url: link.url,
        kind: "product" as const,
        categoryId: category?.id ?? null,
        depth: categoryDepth + 1,
      })),
    );

    await this.enqueuePages(
      parsed.nextPageUrls.map((url) => ({
        url,
        kind: page.kind === "product" ? ("category" as const) : page.kind,
        categoryId: category?.id ?? null,
        depth: page.depth + 1,
      })),
    );
  }

  private async processCategoryPage(page: WebsiteImportPageRow): Promise<void> {
    if (!this.fetcher) {
      throw new Error("The website fetcher is unavailable.");
    }
    const fetched = await this.fetcher.fetchPage(page.url);
    const parsed = parseCataloguePage(
      fetched.text,
      fetched.finalUrl,
      this.source.source_url,
    );
    await this.handleGenericCataloguePage(parsed, page, fetched.finalUrl);
  }

  private async processProductPage(page: WebsiteImportPageRow): Promise<void> {
    if (!this.fetcher) {
      throw new Error("The website fetcher is unavailable.");
    }
    const fetched = await this.fetcher.fetchPage(page.url);
    const product = extractProduct(fetched.text, fetched.finalUrl, {
      defaultCurrency: this.source.currency,
    });

    if (product) {
      await this.storeExtractedProduct(product, page.category_id);
      return;
    }

    // A product-looking URL sometimes points to a collection page. Recover
    // those by using the page's catalogue links instead of failing the scan.
    const parsed = parseCataloguePage(
      fetched.text,
      fetched.finalUrl,
      this.source.source_url,
    );
    if (parsed.productLinks.length > 0) {
      await this.handleGenericCataloguePage(parsed, page, fetched.finalUrl);
      return;
    }

    throw new Error("No product details could be extracted from this page.");
  }

  private async processSitemapPage(page: WebsiteImportPageRow): Promise<void> {
    if (!this.fetcher) {
      throw new Error("The website fetcher is unavailable.");
    }
    const fetched = await this.fetcher.fetchXml(page.url);
    const content = parseSitemapXml(fetched.text, fetched.finalUrl);

    await this.enqueuePages(
      content.sitemapUrls.slice(0, 40).map((url) => ({
        url,
        kind: "sitemap" as const,
        depth: page.depth + 1,
      })),
    );

    const sitemapHint = /product|item|goods|shop/i.test(page.url);
    const productEntries: Array<{
      url: string;
      kind: "product";
      depth: number;
    }> = [];
    const categoryEntries: Array<{
      url: string;
      kind: "category";
      depth: number;
    }> = [];

    for (const url of content.pageUrls) {
      const cleaned = cleanCrawlUrl(url, this.source.source_url);
      if (!cleaned) {
        continue;
      }
      const parsed = new URL(cleaned);
      if (isUtilityPath(parsed.pathname)) {
        continue;
      }

      if (isLikelyProductUrl(cleaned)) {
        productEntries.push({ url: cleaned, kind: "product", depth: page.depth + 1 });
      } else if (
        sitemapHint &&
        !isLikelyCategoryUrl(cleaned) &&
        /[a-z0-9-]{2,}/i.test(parsed.pathname)
      ) {
        productEntries.push({ url: cleaned, kind: "product", depth: page.depth + 1 });
      } else if (isLikelyCategoryUrl(cleaned)) {
        categoryEntries.push({
          url: cleaned,
          kind: "category",
          depth: page.depth + 1,
        });
      }
    }

    // Slug-only shops list products in sitemaps with no keyword segment
    // (e.g. /red-runner). If nothing classified at all, treat the listed
    // non-utility URLs as product candidates rather than finding zero.
    if (
      productEntries.length === 0 &&
      categoryEntries.length === 0 &&
      content.pageUrls.length > 3
    ) {
      for (const url of content.pageUrls) {
        const cleaned = cleanCrawlUrl(url, this.source.source_url);
        if (!cleaned) {
          continue;
        }
        const parsed = new URL(cleaned);
        if (isUtilityPath(parsed.pathname)) {
          continue;
        }
        productEntries.push({
          url: cleaned,
          kind: "product",
          depth: page.depth + 1,
        });
        if (productEntries.length >= 500) {
          break;
        }
      }
    }

    await this.enqueuePages([...productEntries, ...categoryEntries]);
  }

  private async processPlatformPage(page: WebsiteImportPageRow): Promise<void> {
    if (!this.fetcher) {
      throw new Error("The website fetcher is unavailable.");
    }

    // Store API feeds live on an api.* subdomain, which the same-site
    // fetcher refuses — use the validated external JSON fetch instead.
    if (page.kind === "api_products") {
      const data = await this.fetcher.fetchJsonExternal(page.url);
      await this.processApiProductsPage(data, page.url);
      return;
    }

    const data = await this.fetcher.fetchJson(page.url);

    switch (page.kind) {
      case "shopify_products":
        await this.processShopifyProducts(data, page.url);
        return;
      case "shopify_collections":
        await this.processShopifyCollections(data, page.url);
        return;
      case "woo_products":
        if (page.url.includes("/wp/v2/product")) {
          await this.processWooWpProducts(data, page.url);
        } else {
          await this.processWooProducts(data, page.url);
        }
        return;
      case "woo_categories":
        await this.processWooCategories(data, page.url);
        return;
      default:
        throw new Error("Unsupported platform page type.");
    }
  }

  private async markPageDone(
    page: WebsiteImportPageRow,
    httpStatus = 200,
  ): Promise<void> {
    const { error } = await this.supabase
      .from("website_import_pages")
      .update({
        status: "done",
        http_status: httpStatus,
        error: null,
        fetched_at: new Date().toISOString(),
      })
      .eq("id", page.id);
    if (error) {
      throw new Error(error.message);
    }

    this.job = {
      ...this.job,
      pages_fetched: this.job.pages_fetched + 1,
    };
    await this.patchJob({
      pages_fetched: this.job.pages_fetched,
      progress: Math.max(
        this.job.progress,
        progressForJob(this.job, this.source),
      ),
    });
  }

  private async markPageFailed(
    page: WebsiteImportPageRow,
    error: Error,
  ): Promise<void> {
    const message = (error.message || "The page could not be processed.").slice(
      0,
      1000,
    );
    const httpStatus =
      error instanceof WebsiteFetchError ? error.status : null;
    const isRobots =
      /robots\.txt disallows/i.test(message);
    const isMissingSitemap =
      page.kind === "sitemap" &&
      (httpStatus === 404 || httpStatus === 410 || /HTTP 404|HTTP 410/i.test(message));

    const finalFailure =
      isRobots ||
      isMissingSitemap ||
      page.attempts >= 3;

    if (finalFailure) {
      const { error: updateError } = await this.supabase
        .from("website_import_pages")
        .update({
          status: isRobots || isMissingSitemap ? "skipped" : "failed",
          http_status: httpStatus,
          error: message,
          fetched_at: new Date().toISOString(),
        })
        .eq("id", page.id);
      if (updateError) {
        throw new Error(updateError.message);
      }
      this.job = {
        ...this.job,
        pages_failed: this.job.pages_failed + 1,
      };
      await this.patchJob({ pages_failed: this.job.pages_failed });
      if (!isMissingSitemap) {
        await this.log(
          "warn",
          `${page.kind} page skipped: ${message}`,
        );
      }
      return;
    }

    const { error: resetError } = await this.supabase
      .from("website_import_pages")
      .update({
        status: "pending",
        error: message,
      })
      .eq("id", page.id);
    if (resetError) {
      throw new Error(resetError.message);
    }
  }

  private async processPage(page: WebsiteImportPageRow): Promise<void> {
    try {
      switch (page.kind) {
        case "home":
          await this.processHomePage(page);
          break;
        case "category":
          await this.processCategoryPage(page);
          break;
        case "product":
          await this.processProductPage(page);
          break;
        case "sitemap":
          await this.processSitemapPage(page);
          break;
        case "shopify_products":
        case "shopify_collections":
        case "woo_products":
        case "woo_categories":
        case "api_products":
          await this.processPlatformPage(page);
          break;
      }
      await this.markPageDone(page);
    } catch (error) {
      await this.markPageFailed(
        page,
        error instanceof Error ? error : new Error("Unknown page error."),
      );
    }
  }

  private async refreshCounts(): Promise<void> {
    const { data, error } = await this.supabase.rpc(
      "refresh_website_import_job_counts",
      { p_job_id: this.job.id },
    );
    if (error || !isJsonObject(data)) {
      return;
    }
    this.job = {
      ...this.job,
      categories_found: numberValue(data["categories_found"], this.job.categories_found),
      products_found: numberValue(data["products_found"], this.job.products_found),
      images_found: numberValue(data["images_found"], this.job.images_found),
    };
  }

  private async finishScan(): Promise<void> {
    await this.refreshCounts();

    if (this.job.products_found === 0) {
      await this.failJob(
        "The scan finished without discovering any products. The site may render products only after JavaScript, require login access, or use a discovery mode that does not match (try Auto, Shopify, or WooCommerce).",
      );
      return;
    }

    await this.patchJob({
      status: "review",
      stage: "Review discovered catalogue",
      progress: 100,
      summary: `${this.job.products_found} products across ${this.job.categories_found} categories, with ${this.job.images_found} images discovered.`,
      error: null,
    });

    await this.supabase
      .from("website_import_sources")
      .update({ last_scan_at: new Date().toISOString(), last_error: null })
      .eq("id", this.source.id);

    await this.log(
      "success",
      `Scan complete: ${this.job.products_found} products, ${this.job.categories_found} categories and ${this.job.images_found} images discovered.`,
    );

    // DeliveryHobe category imports are hands-off: the scan queues its own
    // import job, which the background worker (cron) then publishes with
    // stock. Nothing to click, nothing to keep open. Generic website scans
    // still stop here for review.
    if (
      isDeliveryHobeUrl(this.source.source_url) &&
      deliveryHobeCategoriesFromSettings(this.job.settings) !== null
    ) {
      try {
        const created = await createImportJob(
          this.supabase,
          this.job,
          this.source,
          this.job.created_by,
        );
        if (created.jobId) {
          await this.patchJob({
            status: "completed",
            progress: 100,
            stage: "Importing products automatically",
            summary: `Scan complete: ${this.job.products_found} products. Their import is queued and publishes with stock in the background.`,
            completed_at: new Date().toISOString(),
          });
          await this.log(
            "info",
            "Auto-import queued — products publish with stock as the background worker imports them. You can close this tab.",
          );
        } else {
          await this.log(
            "warn",
            `Auto-import could not start: ${created.error} Review the products below and import manually.`,
          );
        }
      } catch (caught) {
        await this.log(
          "warn",
          `Auto-import could not start: ${
            caught instanceof Error ? caught.message : "unknown error"
          }. Review the products below and import manually.`,
        );
      }
    }

    await trimEvents(this.supabase, this.job.id);
  }

  private async beginSyncApply(): Promise<void> {
    await this.refreshCounts();

    if (this.job.products_found === 0) {
      await this.failJob(
        "The synchronization scan found no products. Nothing was changed in the catalogue.",
      );
      return;
    }

    const total = this.job.products_found;
    await this.patchJob({
      status: "importing",
      stage: "Applying catalogue changes to ZingoDelivery",
      progress: 55,
      total_products: total,
      error: null,
    });
    await this.log(
      "info",
      `Sync is applying changes for ${total} product${total === 1 ? "" : "s"}.`,
    );
  }

  private async finishSync(): Promise<void> {
    const sinceIso = new Date(
      new Date(this.job.created_at).getTime() - 60_000,
    ).toISOString();
    const counts = await this.countProductRowsByStatus(this.job.id, {
      sinceIso,
    });
    const pending = counts.ready + counts.importing;
    const processed = counts.imported + counts.failed + counts.skipped;

    if (pending > 0) {
      // Products are waiting out their retry backoff; do not mark links
      // missing or complete the sync until their outcome is known.
      await this.patchJob({
        status: "importing",
        imported_products: counts.imported,
        failed_products: counts.failed,
        processed_products: processed,
        progress: progressForJob(
          {
            ...this.job,
            status: "importing",
            processed_products: processed,
          },
          this.source,
        ),
        stage: `${pending} product${pending === 1 ? "" : "s"} waiting to retry after a transient failure`,
      });
      return;
    }

    const newLinks = Math.min(
      counts.imported,
      await this.countNewLinksSince(sinceIso),
    );
    const updated = Math.max(0, counts.imported - newLinks);
    await this.patchJob({
      imported_products: newLinks,
      updated_products: updated,
      failed_products: counts.failed,
      processed_products: processed,
    });

    const startedAt = this.job.started_at ?? this.job.created_at;
    const { data: missingRows } = await this.supabase
      .from("website_import_product_links")
      .select("id")
      .eq("source_id", this.source.id)
      .eq("sync_status", "active")
      .lt("last_seen_at", startedAt);
    const missing = missingRows?.length ?? 0;

    if (missing > 0) {
      await this.supabase
        .from("website_import_product_links")
        .update({
          sync_status: "missing",
          error: "Not found in the latest source scan.",
        })
        .eq("source_id", this.source.id)
        .eq("sync_status", "active")
        .lt("last_seen_at", startedAt);
    }

    const summary = `${updated} updated · ${newLinks} new · ${counts.failed} failed · ${missing} no longer listed`;
    await this.patchJob({
      status: "completed",
      stage: "Synchronization complete",
      progress: 100,
      completed_at: new Date().toISOString(),
      summary,
      error: null,
    });

    const nextSync = this.source.auto_sync_enabled
      ? new Date(
          Date.now() + this.source.sync_interval_hours * 60 * 60_000,
        ).toISOString()
      : this.source.next_sync_at;

    await this.supabase
      .from("website_import_sources")
      .update({
        last_sync_at: new Date().toISOString(),
        next_sync_at: nextSync,
        last_error: null,
      })
      .eq("id", this.source.id);

    await this.log("success", `Synchronization complete: ${summary}.`);
    await trimEvents(this.supabase, this.job.id);
  }

  /**
   * Reconcile product outcomes from the database rows themselves instead
   * of trusting in-memory counters, which drift when passes are
   * interrupted or a product is retried. `sinceIso` scopes imported/failed
   * counts to work performed by this job (a scan can be imported by
   * several jobs over its lifetime).
   */
  private async countProductRowsByStatus(
    jobId: string,
    options: { selectedOnly?: boolean; sinceIso?: string | null } = {},
  ): Promise<{
    imported: number;
    failed: number;
    skipped: number;
    ready: number;
    importing: number;
  }> {
    const base = () => {
      let query = this.supabase
        .from("website_import_products")
        .select("id", { count: "exact", head: true })
        .eq("job_id", jobId);
      if (options.selectedOnly) {
        query = query.eq("selected", true);
      }
      return query;
    };

    const countStatus = async (
      status: WebsiteImportProductStatus,
      sinceColumn: "imported_at" | "updated_at" | null,
    ): Promise<number> => {
      let query = base().eq("status", status);
      if (sinceColumn && options.sinceIso) {
        query = query.gte(sinceColumn, options.sinceIso);
      }
      const { count, error } = await query;
      if (error) {
        throw new Error(error.message);
      }
      return count ?? 0;
    };

    const [imported, failed, skipped, ready, importing] = await Promise.all([
      countStatus("imported", "imported_at"),
      countStatus("failed", "updated_at"),
      countStatus("skipped", "updated_at"),
      countStatus("ready", null),
      countStatus("importing", null),
    ]);
    return { imported, failed, skipped, ready, importing };
  }

  /** Links first created by this job — the "new product" outcome count. */
  private async countNewLinksSince(sinceIso: string): Promise<number> {
    const { count, error } = await this.supabase
      .from("website_import_product_links")
      .select("id", { count: "exact", head: true })
      .eq("source_id", this.source.id)
      .gte("created_at", sinceIso);
    if (error) {
      throw new Error(error.message);
    }
    return count ?? 0;
  }

  private async finishImport(): Promise<void> {
    if (!this.job.parent_job_id) {
      await this.failJob("This import job is not linked to a scan.");
      return;
    }

    const sinceIso = new Date(
      new Date(this.job.created_at).getTime() - 60_000,
    ).toISOString();
    const counts = await this.countProductRowsByStatus(
      this.job.parent_job_id,
      { selectedOnly: true, sinceIso },
    );
    const pending = counts.ready + counts.importing;
    const processed =
      counts.imported + counts.failed + counts.skipped;

    if (pending > 0) {
      // Retryable failures are waiting out their backoff. Stay in the
      // active "importing" state so the next cron/admin pass resumes
      // them instead of declaring the job complete with products undone.
      await this.patchJob({
        status: "importing",
        imported_products: counts.imported,
        failed_products: counts.failed,
        processed_products: processed,
        progress: progressForJob(
          {
            ...this.job,
            status: "importing",
            processed_products: processed,
          },
          this.source,
        ),
        stage: `${pending} product${pending === 1 ? "" : "s"} waiting to retry after a transient failure`,
      });
      return;
    }

    const newLinks = Math.min(
      counts.imported,
      await this.countNewLinksSince(sinceIso),
    );
    const updated = Math.max(0, counts.imported - newLinks);
    const failed = counts.failed;

    await this.patchJob({
      imported_products: newLinks,
      updated_products: updated,
      failed_products: failed,
      processed_products: processed,
    });

    if (counts.imported === 0) {
      await this.failJob(
        failed > 0
          ? "No products could be imported. Open the failed products below and review the errors."
          : "There were no approved products left to import.",
      );
      return;
    }

    await this.patchJob({
      status: "completed",
      stage: "Import complete",
      progress: 100,
      completed_at: new Date().toISOString(),
      summary: `${newLinks} new product${newLinks === 1 ? "" : "s"} imported, ${updated} existing product${updated === 1 ? "" : "s"} updated${failed > 0 ? `, ${failed} failed` : ""}.`,
      error: null,
    });

    await this.supabase
      .from("website_import_sources")
      .update({ last_error: null })
      .eq("id", this.source.id);

    await this.log(
      failed > 0 ? "warn" : "success",
      `Import finished: ${newLinks} new, ${updated} updated, ${failed} failed.`,
    );
    await trimEvents(this.supabase, this.job.id);
  }

  private async failJob(message: string): Promise<void> {
    await this.patchJob({
      status: "failed",
      error: message.slice(0, 2000),
      stage: "Stopped",
      completed_at: new Date().toISOString(),
    });

    await this.supabase
      .from("website_import_sources")
      .update({ last_error: message.slice(0, 1000) })
      .eq("id", this.source.id);

    await this.log("error", message);

    if (this.job.job_type === "sync" && this.source.auto_sync_enabled) {
      await this.supabase
        .from("website_import_sources")
        .update({
          next_sync_at: new Date(
            Date.now() + this.source.sync_interval_hours * 60 * 60_000,
          ).toISOString(),
        })
        .eq("id", this.source.id);
    }
  }

  private async loadSourceCategories(
    scanJobId: string,
  ): Promise<Map<string, WebsiteImportCategoryRow>> {
    const cached = this.sourceCategoriesByJob.get(scanJobId);
    if (cached) {
      return cached;
    }

    const { data, error } = await this.supabase
      .from("website_import_categories")
      .select("*")
      .eq("job_id", scanJobId)
      .limit(2000);
    if (error) {
      throw new Error(error.message);
    }

    const map = new Map((data ?? []).map((category) => [category.id, category]));
    this.sourceCategoriesByJob.set(scanJobId, map);
    return map;
  }

  private async ensureZingoCategory(
    name: string,
    parentId: string | null,
    imageUrl: string | null,
    description: string | null,
  ): Promise<string> {
    const raw = name.replace(/\s+/g, " ").trim();
    // A supplier root called "Drinks & Beverages" or "Groceries" must join the
    // canonical aisle instead of creating another look-alike root.
    const canonical =
      parentId === null ? canonicalMainCategoryName(raw) : raw;
    const clean = canonical.slice(0, 80);
    const cacheKey = `${parentId ?? "root"}|${clean.toLowerCase()}`;
    const cached = this.zingoCategoryByParentName.get(cacheKey);
    if (cached) {
      return cached;
    }

    let query = this.supabase
      .from("categories")
      .select("id, image_url, description")
      .ilike("name", clean)
      .limit(1);
    query = parentId ? query.eq("parent_id", parentId) : query.is("parent_id", null);
    const { data: existing, error: existingError } = await query.maybeSingle();

    if (existingError) {
      throw new Error(existingError.message);
    }

    if (existing) {
      this.zingoCategoryByParentName.set(cacheKey, existing.id);
      const patch: { image_url?: string; description?: string } = {};
      if (!existing.image_url && imageUrl) {
        patch.image_url = imageUrl.slice(0, 2000);
      }
      if (!existing.description && description) {
        patch.description = description.slice(0, 1000);
      }
      if (Object.keys(patch).length > 0) {
        await this.supabase
          .from("categories")
          .update(patch)
          .eq("id", existing.id);
      }
      return existing.id;
    }

    const base = slugify(clean) || "category";
    let slug = base;
    for (let attempt = 0; attempt < 25; attempt += 1) {
      const { data: slugRow, error: slugError } = await this.supabase
        .from("categories")
        .select("id")
        .eq("slug", slug)
        .limit(1)
        .maybeSingle();
      if (slugError) {
        throw new Error(slugError.message);
      }
      if (!slugRow) {
        break;
      }
      slug = `${base}-${Math.random().toString(36).slice(2, 6)}`;
    }

    const { data: inserted, error } = await this.supabase
      .from("categories")
      .insert({
        name: clean,
        slug,
        parent_id: parentId,
        image_url: imageUrl?.slice(0, 2000) ?? null,
        description: description?.slice(0, 1000) ?? null,
        is_active: true,
        sort_order: 0,
      })
      .select("id")
      .maybeSingle();

    if (error) {
      if (error.code === "23505") {
        const { data: retried } = await this.supabase
          .from("categories")
          .select("id")
          .ilike("name", clean)
          .limit(1)
          .maybeSingle();
        if (retried) {
          this.zingoCategoryByParentName.set(cacheKey, retried.id);
          return retried.id;
        }
      }
      throw new Error(error.message);
    }

    if (!inserted) {
      throw new Error("The destination category could not be created.");
    }

    this.zingoCategoryByParentName.set(cacheKey, inserted.id);
    return inserted.id;
  }

  private async categoryForSourceProduct(
    productRow: WebsiteImportProductRow,
  ): Promise<string | null> {
    const cacheKey = productRow.category_id ?? "none";
    if (this.resolvedSourceCategory.has(cacheKey)) {
      return this.resolvedSourceCategory.get(cacheKey) ?? null;
    }

    if (!productRow.category_id) {
      this.resolvedSourceCategory.set(cacheKey, this.source.default_category_id);
      return this.source.default_category_id;
    }

    const sourceCategories = await this.loadSourceCategories(productRow.job_id);
    const leaf = sourceCategories.get(productRow.category_id);
    if (!leaf) {
      this.resolvedSourceCategory.set(cacheKey, this.source.default_category_id);
      return this.source.default_category_id;
    }

    const chain: WebsiteImportCategoryRow[] = [];
    const seen = new Set<string>();
    let current: WebsiteImportCategoryRow | undefined = leaf;
    while (current && !seen.has(current.id) && chain.length < 20) {
      seen.add(current.id);
      chain.unshift(current);
      current = current.parent_id
        ? sourceCategories.get(current.parent_id)
        : undefined;
    }

    if (chain.length === 0) {
      this.resolvedSourceCategory.set(cacheKey, this.source.default_category_id);
      return this.source.default_category_id;
    }

    let mappedIndex = -1;
    for (let index = chain.length - 1; index >= 0; index -= 1) {
      if (chain[index].zingo_category_id) {
        mappedIndex = index;
        break;
      }
    }

    let parentId: string | null;
    let startIndex: number;

    if (mappedIndex >= 0) {
      parentId = chain[mappedIndex].zingo_category_id;
      startIndex = mappedIndex + 1;
    } else {
      parentId = this.source.default_category_id;
      startIndex = 0;
    }

    for (let index = startIndex; index < chain.length; index += 1) {
      const category = chain[index];
      parentId = await this.ensureZingoCategory(
        category.name,
        parentId,
        category.image_url,
        category.description,
      );
    }

    this.resolvedSourceCategory.set(cacheKey, parentId);
    return parentId;
  }

  private async rehostImage(imageUrl: string): Promise<string | null> {
    const cached = this.imageUrlCache.get(imageUrl);
    if (cached) {
      return cached;
    }
    if (!this.fetcher) {
      return null;
    }

    try {
      const fetched = await this.fetcher.fetchImage(imageUrl, MAX_IMAGE_BYTES);
      const type = detectImageType(fetched.bytes);
      if (!type) {
        return null;
      }
      const dimensions = imageDimensions(fetched.bytes, type);
      if (
        dimensions &&
        (dimensions.width * dimensions.height > MAX_IMAGE_PIXELS ||
          dimensions.width > 12_000 ||
          dimensions.height > 12_000)
      ) {
        return null;
      }

      const sha256 = createHash("sha256")
        .update(fetched.bytes)
        .digest("hex");
      const objectPath = `website-imports/${this.source.id}/${sha256}.${type.extension}`;

      const { error: uploadError } = await this.supabase.storage
        .from(PRODUCT_IMAGE_BUCKET)
        .upload(objectPath, Buffer.from(fetched.bytes), {
          contentType: type.mime,
          cacheControl: "31536000",
          upsert: false,
        });

      if (
        uploadError &&
        !/already exists|duplicate/i.test(uploadError.message)
      ) {
        return null;
      }

      const { data: publicUrlData } = this.supabase.storage
        .from(PRODUCT_IMAGE_BUCKET)
        .getPublicUrl(objectPath);

      const url = publicUrlData.publicUrl;
      this.imageUrlCache.set(imageUrl, url);
      return url;
    } catch {
      return null;
    }
  }

  private async prepareImages(
    productRow: WebsiteImportProductRow,
  ): Promise<PreparedImage[]> {
    const images = parseImages(productRow.images).slice(0, MAX_IMAGES_PER_PRODUCT);
    if (images.length === 0) {
      return [];
    }

    const uploadLimit = this.source.download_images
      ? this.source.max_images_per_product
      : 0;
    const prepared: PreparedImage[] = [];
    const seen = new Set<string>();

    for (let index = 0; index < images.length; index += 1) {
      const image = images[index];
      let url = image.url;

      if (index < uploadLimit && Date.now() < this.deadline - 2_000) {
        const hosted = await this.rehostImage(image.url);
        if (hosted) {
          url = hosted;
        }
      }

      if (seen.has(url)) {
        continue;
      }
      seen.add(url);

      prepared.push({
        url: url.slice(0, 2000),
        sourceUrl: image.url.slice(0, 2000),
        alt: image.alt?.slice(0, 300) ?? null,
      });
    }

    return prepared;
  }

  private async uniqueSku(desired: string | null): Promise<string> {
    const base = (desired ?? "")
      .replace(/[^A-Za-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 50);
    let candidate =
      base ||
      `WEB-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

    for (let attempt = 0; attempt < 25; attempt += 1) {
      const { data, error } = await this.supabase
        .from("products")
        .select("id")
        .eq("sku", candidate)
        .limit(1)
        .maybeSingle();
      if (error) {
        throw new Error(error.message);
      }
      if (!data) {
        return candidate;
      }
      candidate = `${base || "WEB"}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`.slice(0, 60);
    }

    return `WEB-${Date.now().toString(36).toUpperCase()}`.slice(0, 60);
  }

  private async uniqueSlug(name: string): Promise<string> {
    const base = (slugify(name) || "product").slice(0, 72);
    let candidate = base;

    for (let attempt = 0; attempt < 25; attempt += 1) {
      const { data, error } = await this.supabase
        .from("products")
        .select("id")
        .eq("slug", candidate)
        .limit(1)
        .maybeSingle();
      if (error) {
        throw new Error(error.message);
      }
      if (!data) {
        return candidate;
      }
      candidate = `${base}-${Math.random().toString(36).slice(2, 6)}`;
    }

    return `${base}-${Date.now().toString(36)}`.slice(0, 80);
  }

  private async replaceProductGraph(
    productId: string,
    productRow: WebsiteImportProductRow,
    images: PreparedImage[],
    includeVariants: boolean,
    includeAttributes: boolean,
  ): Promise<void> {
    if (images.length > 0) {
      await this.supabase
        .from("product_gallery_images")
        .delete()
        .eq("product_id", productId);
      const rows = images.slice(0, MAX_IMAGES_PER_PRODUCT).map((image, index) => ({
        product_id: productId,
        image_url: image.url,
        source_url: image.sourceUrl,
        alt: image.alt,
        sort_order: index,
        is_primary: index === 0,
      }));
      const { error } = await this.supabase
        .from("product_gallery_images")
        .insert(rows);
      if (error && error.code !== "23505") {
        throw new Error(error.message);
      }
    }

    if (includeAttributes) {
      const attributes = parseAttributes(productRow.attributes);
      await this.supabase
        .from("product_attributes")
        .delete()
        .eq("product_id", productId);
      if (attributes.length > 0) {
        const rows = attributes.flatMap((attribute, attributeIndex) =>
          attribute.values.slice(0, 20).map((value, valueIndex) => ({
            product_id: productId,
            name: attribute.name.slice(0, 80),
            value: value.slice(0, 500),
            sort_order: attributeIndex * 100 + valueIndex,
          })),
        );
        const { error } = await this.supabase
          .from("product_attributes")
          .insert(rows);
        if (error && error.code !== "23505") {
          throw new Error(error.message);
        }
      }
    }

    if (includeVariants) {
      const variations = parseVariations(productRow.variations);
      await this.supabase
        .from("product_variants")
        .delete()
        .eq("product_id", productId);
      if (variations.length > 0) {
        const rows = variations.slice(0, 100).map((variation, index) => ({
          product_id: productId,
          source_variant_id: variation.id,
          name: variation.name.slice(0, 160),
          sku: variation.sku?.slice(0, 160) ?? null,
          price:
            variation.price !== null
              ? sourcePrice(variation.price, this.source)
              : null,
          compare_at_price:
            variation.compare_at_price !== null
              ? sourcePrice(variation.compare_at_price, this.source)
              : null,
          attributes: variation.attributes as unknown as Json,
          image_url: variation.image_url?.slice(0, 2000) ?? null,
          is_active: variation.availability !== "out_of_stock",
          sort_order: index,
        }));
        const { error } = await this.supabase
          .from("product_variants")
          .insert(rows);
        if (error && error.code !== "23505") {
          throw new Error(error.message);
        }
      }
    }
  }

  private async linkProduct(
    productRow: WebsiteImportProductRow,
    productId: string,
    price: number,
  ): Promise<void> {
    const externalKey = externalKeyForProduct(
      productRow.external_id,
      productRow.source_url,
    );
    const { error } = await this.supabase
      .from("website_import_product_links")
      .upsert(
        {
          source_id: this.source.id,
          external_key: externalKey,
          source_url: canonicalUrl(productRow.source_url),
          product_id: productId,
          last_seen_at: new Date().toISOString(),
          last_synced_at: new Date().toISOString(),
          last_hash: productRow.source_hash,
          last_price: price,
          sync_status: "active",
          error: null,
        },
        { onConflict: "source_id,external_key" },
      );
    if (error) {
      throw new Error(error.message);
    }
  }

  private async markImportedProduct(
    productRow: WebsiteImportProductRow,
    productId: string,
  ): Promise<void> {
    const { error } = await this.supabase
      .from("website_import_products")
      .update({
        status: "imported",
        imported_product_id: productId,
        importing_job_id: null,
        imported_at: new Date().toISOString(),
        error: null,
        next_retry_at: null,
      })
      .eq("id", productRow.id);
    if (error) {
      throw new Error(error.message);
    }
  }

  /**
   * Record a failed attempt. While the attempt budget remains, the row
   * returns to the ready queue with a backoff timestamp instead of being
   * lost permanently on the first transient error. Returns true when the
   * failure is terminal (budget exhausted).
   */
  private async markProductFailure(
    productRow: WebsiteImportProductRow,
    message: string,
  ): Promise<boolean> {
    const attempts = productRow.attempts ?? 1;
    const retryable = attempts < MAX_PRODUCT_ATTEMPTS;
    const { error } = await this.supabase
      .from("website_import_products")
      .update({
        status: retryable ? "ready" : "failed",
        importing_job_id: null,
        error: message.slice(0, 1000),
        next_retry_at: retryable
          ? new Date(Date.now() + productRetryDelayMs(attempts)).toISOString()
          : null,
      })
      .eq("id", productRow.id);
    if (error) {
      throw new Error(error.message);
    }
    return !retryable;
  }

  /**
   * DeliveryHobe products are sold from shown stock: available products
   * carry a real sellable quantity, unavailable ones sit at zero. A real
   * counted quantity (e.g. after orders) is never overwritten by the
   * default — only empty stock is topped up, and unavailable zeroes it.
   */
  private async ensureImportStock(
    productId: string,
    available: boolean,
  ): Promise<void> {
    const desired = available ? DELIVERYHOBE_DEFAULT_STOCK : 0;
    const { data: stock, error: stockReadError } = await this.supabase
      .from("inventory_sources")
      .select("id, stock_qty")
      .eq("product_id", productId)
      .eq("source_type", "own")
      .limit(1)
      .maybeSingle();
    if (stockReadError) {
      throw new Error(stockReadError.message);
    }

    if (!stock) {
      const { error: stockError } = await this.supabase
        .from("inventory_sources")
        .insert({
          product_id: productId,
          source_type: "own",
          purchase_cost: 0,
          stock_qty: desired,
          reserved_qty: 0,
        });
      if (stockError) {
        throw new Error(stockError.message);
      }
      return;
    }

    if (stock.stock_qty === desired) {
      return;
    }
    if (desired > 0 && stock.stock_qty > 0) {
      return;
    }
    const { error: updateError } = await this.supabase
      .from("inventory_sources")
      .update({ stock_qty: desired })
      .eq("id", stock.id);
    if (updateError) {
      throw new Error(updateError.message);
    }
  }

  private async createLinkedProduct(
    productRow: WebsiteImportProductRow,
    forceStatus: ProductStatus | null = null,
  ): Promise<string> {
    const categoryId = await this.categoryForSourceProduct(productRow);
    const images = await this.prepareImages(productRow);
    const price = sourcePrice(productRow.price, this.source);
    const status = forceStatus ?? productStatusForImport(this.source, price);
    const primaryImage = images[0]?.url ?? null;
    const sku = await this.uniqueSku(productRow.sku);
    const slug = await this.uniqueSlug(productRow.name);
    const sourceKey = isDeliveryHobeUrl(this.source.source_url)
      ? deliveryHobeSourceKey(productRow.external_id)
      : null;

    // One catalogue row per supplier product: if this DeliveryHobe product
    // already exists (an earlier scan, a second source, or the Import
    // Studio), refresh that product instead of creating a twin.
    if (sourceKey) {
      const { data: existing } = await this.supabase
        .from("products")
        .select("id")
        .eq("source_key", sourceKey)
        .maybeSingle();
      if (existing?.id) {
        await this.updateLinkedProduct(productRow, existing.id, "import");
        return existing.id;
      }
    }

    const { data: product, error } = await this.supabase
      .from("products")
      .insert({
        sku,
        name: productRow.name.slice(0, 160),
        slug,
        description: productRow.description?.slice(0, 4000) ?? null,
        category_id: categoryId,
        image_url: primaryImage,
        unit_label: "1 pc",
        selling_price: price,
        status,
        low_stock_threshold: 5,
        brand: productRow.brand?.slice(0, 120) ?? null,
        tags: normaliseTags(productRow.tags),
        source_key: sourceKey,
      })
      .select("id")
      .single();

    if (error || !product) {
      // A concurrent pass may have inserted the same supplier product
      // between our lookup and this insert; adopt it instead of failing.
      if (sourceKey && error?.code === "23505") {
        const { data: existing } = await this.supabase
          .from("products")
          .select("id")
          .eq("source_key", sourceKey)
          .maybeSingle();
        if (existing?.id) {
          await this.updateLinkedProduct(productRow, existing.id, "import");
          return existing.id;
        }
      }
      throw new Error(error?.message ?? "The product could not be created.");
    }

    // Link FIRST, before building the image/variant graph: if anything
    // below fails and the attempt is retried, the retry finds this link
    // and repairs the existing product instead of creating a duplicate
    // orphan next to it.
    await this.linkProduct(productRow, product.id, price);

    await this.replaceProductGraph(product.id, productRow, images, true, true);

    if (isDeliveryHobeUrl(this.source.source_url)) {
      await this.ensureImportStock(
        product.id,
        productRow.availability !== "out_of_stock",
      );
    } else {
      const { data: stock } = await this.supabase
        .from("inventory_sources")
        .select("id")
        .eq("product_id", product.id)
        .limit(1)
        .maybeSingle();

      if (!stock) {
        const { error: stockError } = await this.supabase
          .from("inventory_sources")
          .insert({
            product_id: product.id,
            source_type: "own",
            purchase_cost: 0,
            stock_qty: 0,
            reserved_qty: 0,
          });
        if (stockError) {
          throw new Error(stockError.message);
        }
      }
    }

    return product.id;
  }

  private async updateLinkedProduct(
    productRow: WebsiteImportProductRow,
    productId: string,
    mode: "import" | "sync",
  ): Promise<void> {
    const updatePrice =
      mode === "import" || this.source.sync_update_price;
    const updateDetails =
      mode === "import" || this.source.sync_update_details;
    const updateImages =
      mode === "import" || this.source.sync_update_images;
    const price = sourcePrice(productRow.price, this.source);

    const patch: {
      selling_price?: number;
      name?: string;
      description?: string | null;
      brand?: string | null;
      tags?: string[];
      image_url?: string | null;
      status?: ProductStatus;
    } = {};

    if (updatePrice && price > 0) {
      patch.selling_price = price;
    }
    if (isDeliveryHobeUrl(this.source.source_url)) {
      // DeliveryHobe products are public immediately, including ones an
      // earlier draft-era import left unpublished.
      patch.status = "published";
    }
    if (updateDetails) {
      patch.name = productRow.name.slice(0, 160);
      patch.description = productRow.description?.slice(0, 4000) ?? null;
      patch.brand = productRow.brand?.slice(0, 120) ?? null;
      patch.tags = normaliseTags(productRow.tags);
    }

    let images: PreparedImage[] = [];
    if (updateImages) {
      images = await this.prepareImages(productRow);
      patch.image_url = images[0]?.url ?? null;
    }

    if (Object.keys(patch).length > 0) {
      const { error } = await this.supabase
        .from("products")
        .update(patch)
        .eq("id", productId);
      if (error) {
        throw new Error(error.message);
      }
    }

    await this.replaceProductGraph(
      productId,
      productRow,
      images,
      updateDetails,
      updateDetails,
    );
    await this.linkProduct(productRow, productId, price);
    if (isDeliveryHobeUrl(this.source.source_url)) {
      await this.ensureImportStock(
        productId,
        productRow.availability !== "out_of_stock",
      );
    }
  }

  private async processImportProduct(): Promise<boolean> {
    if (!this.job.parent_job_id) {
      await this.failJob("This import job is not linked to a scan.");
      return false;
    }

    const nowIso = new Date().toISOString();
    const { data: next, error } = await this.supabase
      .from("website_import_products")
      .select("*")
      .eq("job_id", this.job.parent_job_id)
      .eq("selected", true)
      .eq("status", "ready")
      .or(`next_retry_at.is.null,next_retry_at.lte.${nowIso}`)
      .order("id", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (error) {
      throw new Error(error.message);
    }
    if (!next) {
      return false;
    }

    const { data: claimed, error: claimError } = await this.supabase
      .from("website_import_products")
      .update({
        status: "importing",
        importing_job_id: this.job.id,
        error: null,
        attempts: (next.attempts ?? 0) + 1,
        next_retry_at: null,
      })
      .eq("id", next.id)
      .eq("status", "ready")
      .select("*")
      .maybeSingle();

    if (claimError) {
      throw new Error(claimError.message);
    }
    if (!claimed) {
      return true;
    }

    try {
      const externalKey = externalKeyForProduct(
        claimed.external_id,
        claimed.source_url,
      );
      const { data: link, error: linkError } = await this.supabase
        .from("website_import_product_links")
        .select("product_id")
        .eq("source_id", this.source.id)
        .eq("external_key", externalKey)
        .maybeSingle();

      if (linkError) {
        throw new Error(linkError.message);
      }

      let productId: string;
      let updated = false;

      if (link?.product_id) {
        productId = link.product_id;
        await this.updateLinkedProduct(claimed, productId, "import");
        updated = true;
      } else {
        productId = await this.createLinkedProduct(claimed);
      }

      await this.markImportedProduct(claimed, productId);
      const patch: WebsiteImportJobUpdate = updated
        ? {
            processed_products: this.job.processed_products + 1,
            updated_products: this.job.updated_products + 1,
            progress: progressForJob(
              {
                ...this.job,
                processed_products: this.job.processed_products + 1,
              },
              this.source,
            ),
            stage: `Importing approved products — ${this.job.processed_products + 1}/${this.job.total_products}`,
          }
        : {
            processed_products: this.job.processed_products + 1,
            imported_products: this.job.imported_products + 1,
            progress: progressForJob(
              {
                ...this.job,
                processed_products: this.job.processed_products + 1,
              },
              this.source,
            ),
            stage: `Importing approved products — ${this.job.processed_products + 1}/${this.job.total_products}`,
          };
      await this.patchJob(patch);
    } catch (caught) {
      const message =
        caught instanceof Error ? caught.message : "Product import failed.";
      const terminal = await this.markProductFailure(claimed, message);
      if (terminal) {
        await this.patchJob({
          processed_products: this.job.processed_products + 1,
          failed_products: this.job.failed_products + 1,
          progress: progressForJob(
            {
              ...this.job,
              processed_products: this.job.processed_products + 1,
            },
            this.source,
          ),
        });
      }
      await this.log(
        terminal ? "error" : "warn",
        `Import failed for "${claimed.name.slice(0, 120)}": ${message}${
          terminal
            ? ""
            : ` — will retry (attempt ${claimed.attempts ?? 1}/${MAX_PRODUCT_ATTEMPTS}).`
        }`,
      );
    }

    return true;
  }

  private async processSyncProduct(): Promise<boolean> {
    const nowIso = new Date().toISOString();
    const { data: next, error } = await this.supabase
      .from("website_import_products")
      .select("*")
      .eq("job_id", this.job.id)
      .eq("status", "ready")
      .or(`next_retry_at.is.null,next_retry_at.lte.${nowIso}`)
      .order("id", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (error) {
      throw new Error(error.message);
    }
    if (!next) {
      return false;
    }

    const { data: claimed, error: claimError } = await this.supabase
      .from("website_import_products")
      .update({
        status: "importing",
        importing_job_id: this.job.id,
        error: null,
        attempts: (next.attempts ?? 0) + 1,
        next_retry_at: null,
      })
      .eq("id", next.id)
      .eq("status", "ready")
      .select("*")
      .maybeSingle();

    if (claimError) {
      throw new Error(claimError.message);
    }
    if (!claimed) {
      return true;
    }

    try {
      const externalKey = externalKeyForProduct(
        claimed.external_id,
        claimed.source_url,
      );
      const { data: link, error: linkError } = await this.supabase
        .from("website_import_product_links")
        .select("product_id, last_hash, last_price")
        .eq("source_id", this.source.id)
        .eq("external_key", externalKey)
        .maybeSingle();

      if (linkError) {
        throw new Error(linkError.message);
      }

      let productId: string | null = null;
      let imported = false;
      let updated = false;

      if (link?.product_id) {
        productId = link.product_id;
        const changed =
          link.last_hash !== claimed.source_hash ||
          Number(link.last_price ?? -1) !==
            sourcePrice(claimed.price, this.source);
        if (changed) {
          await this.updateLinkedProduct(claimed, productId, "sync");
          updated = true;
        } else {
          await this.linkProduct(
            claimed,
            productId,
            sourcePrice(claimed.price, this.source),
          );
        }
      } else if (this.source.sync_create_new) {
        productId = await this.createLinkedProduct(
          claimed,
          isDeliveryHobeUrl(this.source.source_url) ? null : "draft",
        );
        imported = true;
      } else {
        await this.supabase
          .from("website_import_products")
          .update({
            status: "skipped",
            importing_job_id: null,
            error: "New product is not linked. Enable “create new products” in sync settings to import it.",
            next_retry_at: null,
          })
          .eq("id", claimed.id);
      }

      if (productId) {
        await this.markImportedProduct(claimed, productId);
      }

      const processed = this.job.processed_products + 1;
      await this.patchJob({
        processed_products: processed,
        imported_products: this.job.imported_products + (imported ? 1 : 0),
        updated_products: this.job.updated_products + (updated ? 1 : 0),
        progress: progressForJob(
          { ...this.job, processed_products: processed },
          this.source,
        ),
        stage: `Applying catalogue changes — ${processed}/${this.job.total_products}`,
      });
    } catch (caught) {
      const message =
        caught instanceof Error ? caught.message : "Synchronization failed.";
      const terminal = await this.markProductFailure(claimed, message);
      if (terminal) {
        await this.patchJob({
          processed_products: this.job.processed_products + 1,
          failed_products: this.job.failed_products + 1,
          progress: progressForJob(
            {
              ...this.job,
              processed_products: this.job.processed_products + 1,
            },
            this.source,
          ),
        });
      }
      await this.log(
        terminal ? "error" : "warn",
        `Sync failed for "${claimed.name.slice(0, 120)}": ${message}${
          terminal
            ? ""
            : ` — will retry (attempt ${claimed.attempts ?? 1}/${MAX_PRODUCT_ATTEMPTS}).`
        }`,
      );
    }

    return true;
  }

  async release(): Promise<void> {
    if (!this.leaseToken) {
      return;
    }
    await this.supabase.rpc("release_website_import_job", {
      p_job_id: this.job.id,
      p_lease_token: this.leaseToken,
    });
  }

  get snapshot(): WebsiteImportJobRow {
    return this.job;
  }

  get triggerSource(): RunTrigger {
    return this.trigger;
  }
}

export async function getWebsiteImportJob(
  supabase: TypedSupabase,
  jobId: string,
): Promise<WebsiteImportJobRow | null> {
  const { data, error } = await supabase
    .from("website_import_jobs")
    .select("*")
    .eq("id", jobId)
    .maybeSingle();
  if (error) {
    throw new Error(error.message);
  }
  return data;
}

/**
 * Claim and run one bounded slice of a website import job. The DB lease makes
 * this safe against two admin tabs and the cron worker running together. Each
 * pass is resumable: the crawl frontier and extracted rows live in Postgres.
 */
export async function runWebsiteImportJob(
  supabase: TypedSupabase,
  jobId: string,
  options: {
    budgetMs?: number;
    trigger?: RunTrigger;
  } = {},
): Promise<WebsiteJobRunResult> {
  const claim = await supabase.rpc("claim_website_import_job", {
    p_job_id: jobId,
    p_lease_seconds: 120,
  });

  if (claim.error) {
    return { claimed: false, job: null, error: claim.error.message };
  }

  const payload = claim.data;
  if (!isJsonObject(payload) || payload["claimed"] !== true) {
    const job = await getWebsiteImportJob(supabase, jobId).catch(() => null);
    return { claimed: false, job, error: null };
  }

  const leaseToken = stringValue(payload["lease_token"]);
  if (!leaseToken) {
    return { claimed: false, job: null, error: "The job lease was not issued." };
  }

  const job = await getWebsiteImportJob(supabase, jobId);
  if (!job) {
    return { claimed: false, job: null, error: "The import job no longer exists." };
  }

  const { data: source, error: sourceError } = await supabase
    .from("website_import_sources")
    .select("*")
    .eq("id", job.source_id)
    .maybeSingle();

  if (sourceError || !source) {
    await supabase
      .from("website_import_jobs")
      .update({
        status: "failed",
        error: sourceError?.message ?? "The source website was deleted.",
        completed_at: new Date().toISOString(),
      })
      .eq("id", jobId);
    await supabase.rpc("release_website_import_job", {
      p_job_id: jobId,
      p_lease_token: leaseToken,
    });
    return {
      claimed: true,
      job,
      error: sourceError?.message ?? "The source website was deleted.",
    };
  }

  const runner = new WebsiteJobRunner({
    supabase,
    job,
    source,
    leaseToken,
    deadline: Date.now() + (options.budgetMs ?? DEFAULT_BUDGET_MS),
    trigger: options.trigger ?? "admin",
  });

  try {
    await runner.execute();
    return { claimed: true, job: runner.snapshot, error: null };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "The background job failed.";
    await supabase
      .from("website_import_jobs")
      .update({
        status: "failed",
        error: message.slice(0, 2000),
        stage: "Stopped",
        completed_at: new Date().toISOString(),
      })
      .eq("id", jobId);
    await insertEvent(supabase, jobId, "error", message);
    await supabase
      .from("website_import_sources")
      .update({ last_error: message.slice(0, 1000) })
      .eq("id", source.id);

    return { claimed: true, job: runner.snapshot, error: message };
  } finally {
    await runner.release();
  }
}

import type { SupabaseClient } from "@supabase/supabase-js";

import type {
  Database,
  WebsiteImportJobRow,
  WebsiteImportSourceRow,
} from "@/types/database";

type TypedSupabase = SupabaseClient<Database>;

export const ACTIVE_JOB_STATUSES = [
  "queued",
  "discovering",
  "extracting",
  "importing",
] as const;

export type CreateJobResult =
  | { error: null; jobId: string }
  | { error: string; jobId: null };

function minutesFromNow(minutes: number): string {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

async function hasActiveScanOrSync(
  supabase: TypedSupabase,
  sourceId: string,
): Promise<boolean> {
  const { count, error } = await supabase
    .from("website_import_jobs")
    .select("id", { count: "exact", head: true })
    .eq("source_id", sourceId)
    .in("job_type", ["scan", "sync"])
    .in("status", [...ACTIVE_JOB_STATUSES]);

  if (error) {
    throw new Error(error.message);
  }

  return (count ?? 0) > 0;
}

async function insertJobWithHomePage(
  supabase: TypedSupabase,
  input: {
    source: WebsiteImportSourceRow;
    jobType: "scan" | "sync";
    createdBy: string | null;
    parentJobId?: string | null;
    extraSettings?: Record<string, unknown>;
    stage?: string;
  },
): Promise<string> {
  const { data: job, error: jobError } = await supabase
    .from("website_import_jobs")
    .insert({
      source_id: input.source.id,
      created_by: input.createdBy,
      job_type: input.jobType,
      parent_job_id: input.parentJobId ?? null,
      status: "queued",
      stage:
        input.stage ??
        (input.jobType === "sync"
          ? "Queued — checking the live catalogue"
          : "Queued — discovering the catalogue"),
      settings: {
        discovery_mode: input.source.discovery_mode,
        max_categories: input.source.max_categories,
        max_products: input.source.max_products,
        max_pages: input.source.max_pages,
        include_out_of_stock: input.source.include_out_of_stock,
        download_images: input.source.download_images,
        max_images_per_product: input.source.max_images_per_product,
        currency: input.source.currency,
        currency_rate: input.source.currency_rate,
        price_markup_percent: input.source.price_markup_percent,
        ...(input.extraSettings ?? {}),
      },
    })
    .select("id")
    .single();

  if (jobError || !job) {
    throw new Error(jobError?.message ?? "Could not create the import job.");
  }

  const { error: pageError } = await supabase
    .from("website_import_pages")
    .insert({
      job_id: job.id,
      url: input.source.source_url,
      kind: "home",
      depth: 0,
    });

  if (pageError) {
    await supabase.from("website_import_jobs").delete().eq("id", job.id);
    throw new Error(pageError.message);
  }

  await supabase.from("website_import_events").insert({
    job_id: job.id,
    level: "info",
    message:
      input.jobType === "sync"
        ? `Synchronization queued for ${input.source.source_host}.`
        : `Scan queued for ${input.source.source_host}.`,
  });

  return job.id;
}

export async function createScanJob(
  supabase: TypedSupabase,
  source: WebsiteImportSourceRow,
  createdBy: string | null,
): Promise<CreateJobResult> {
  try {
    if (await hasActiveScanOrSync(supabase, source.id)) {
      return {
        error:
          "A scan or sync is already running for this website. Open that job, or wait for it to finish.",
        jobId: null,
      };
    }
    const jobId = await insertJobWithHomePage(supabase, {
      source,
      jobType: "scan",
      createdBy,
    });
    await supabase
      .from("website_import_sources")
      .update({ last_error: null })
      .eq("id", source.id);
    return { error: null, jobId };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Could not start the scan.",
      jobId: null,
    };
  }
}

/**
 * Scan job that reads only the given DeliveryHobe categories (resolved
 * category ids/slugs ride in the job settings; the runner feeds each
 * category's product pages through the generic API pipeline).
 */
export async function createDeliveryHobeCategoryScanJob(
  supabase: TypedSupabase,
  source: WebsiteImportSourceRow,
  createdBy: string | null,
  categories: Array<{ id: number; slug: string; name: string }>,
): Promise<CreateJobResult> {
  try {
    if (await hasActiveScanOrSync(supabase, source.id)) {
      return {
        error:
          "A scan or sync is already running for DeliveryHobe. Open that job, or wait for it to finish.",
        jobId: null,
      };
    }
    const jobId = await insertJobWithHomePage(supabase, {
      source,
      jobType: "scan",
      createdBy,
      stage: `Queued — reading ${categories.length} DeliveryHobe categor${categories.length === 1 ? "y" : "ies"}`,
      extraSettings: {
        deliveryhobe_category_mode: true,
        deliveryhobe_categories: categories,
      },
    });
    await supabase
      .from("website_import_sources")
      .update({ last_error: null })
      .eq("id", source.id);
    return { error: null, jobId };
  } catch (error) {
    return {
      error:
        error instanceof Error
          ? error.message
          : "Could not start the DeliveryHobe category scan.",
      jobId: null,
    };
  }
}

export async function createSyncJob(
  supabase: TypedSupabase,
  source: WebsiteImportSourceRow,
  createdBy: string | null,
): Promise<CreateJobResult> {
  try {
    if (await hasActiveScanOrSync(supabase, source.id)) {
      return {
        error:
          "A scan or sync is already running for this website. Try again when it finishes.",
        jobId: null,
      };
    }
    const jobId = await insertJobWithHomePage(supabase, {
      source,
      jobType: "sync",
      createdBy,
    });
    await supabase
      .from("website_import_sources")
      .update({
        last_error: null,
        next_sync_at: source.auto_sync_enabled
          ? minutesFromNow(source.sync_interval_hours * 60)
          : source.next_sync_at,
      })
      .eq("id", source.id);
    return { error: null, jobId };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Could not start the sync.",
      jobId: null,
    };
  }
}

export async function createImportJob(
  supabase: TypedSupabase,
  scanJob: WebsiteImportJobRow,
  source: WebsiteImportSourceRow,
  createdBy: string | null,
): Promise<CreateJobResult> {
  try {
    if (scanJob.job_type !== "scan") {
      return { error: "Products can only be imported from a scan.", jobId: null };
    }
    if (scanJob.status !== "review" && scanJob.status !== "completed") {
      return {
        error: "Wait until the scan finishes before importing products.",
        jobId: null,
      };
    }

    const { count, error: countError } = await supabase
      .from("website_import_products")
      .select("id", { count: "exact", head: true })
      .eq("job_id", scanJob.id)
      .eq("selected", true)
      .eq("status", "ready");

    if (countError) {
      return { error: countError.message, jobId: null };
    }
    if ((count ?? 0) === 0) {
      return {
        error:
          "No products are selected. Select at least one product or category before importing.",
        jobId: null,
      };
    }

    const { data: activeImport } = await supabase
      .from("website_import_jobs")
      .select("id")
      .eq("parent_job_id", scanJob.id)
      .eq("job_type", "import")
      .in("status", [...ACTIVE_JOB_STATUSES])
      .limit(1)
      .maybeSingle();

    if (activeImport) {
      return {
        error: "An import is already running for this scan.",
        jobId: null,
      };
    }

    const { data: job, error } = await supabase
      .from("website_import_jobs")
      .insert({
        source_id: source.id,
        created_by: createdBy,
        job_type: "import",
        parent_job_id: scanJob.id,
        status: "queued",
        stage: "Queued — importing approved products",
        total_products: count ?? 0,
        settings: {
          scan_job_id: scanJob.id,
          currency: source.currency,
          currency_rate: source.currency_rate,
          price_markup_percent: source.price_markup_percent,
          download_images: source.download_images,
          max_images_per_product: source.max_images_per_product,
          default_product_status: source.default_product_status,
        },
      })
      .select("id")
      .single();

    if (error || !job) {
      return {
        error: error?.message ?? "Could not create the import job.",
        jobId: null,
      };
    }

    await supabase.from("website_import_events").insert({
      job_id: job.id,
      level: "info",
      message: `Import queued for ${count ?? 0} approved product${count === 1 ? "" : "s"}.`,
    });

    return { error: null, jobId: job.id };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Could not start the import.",
      jobId: null,
    };
  }
}

export async function enqueueDueSyncJobs(
  supabase: TypedSupabase,
  limit = 10,
): Promise<{ created: number; jobIds: string[]; errors: string[] }> {
  const jobIds: string[] = [];
  const errors: string[] = [];
  const now = new Date().toISOString();

  const { data: dueSources, error } = await supabase
    .from("website_import_sources")
    .select("*")
    .eq("auto_sync_enabled", true)
    .not("next_sync_at", "is", null)
    .lte("next_sync_at", now)
    .order("next_sync_at", { ascending: true })
    .limit(limit);

  if (error) {
    return { created: 0, jobIds: [], errors: [error.message] };
  }

  for (const source of dueSources ?? []) {
    try {
      if (await hasActiveScanOrSync(supabase, source.id)) {
        await supabase
          .from("website_import_sources")
          .update({
            next_sync_at: minutesFromNow(source.sync_interval_hours * 60),
          })
          .eq("id", source.id);
        continue;
      }

      const jobId = await insertJobWithHomePage(supabase, {
        source,
        jobType: "sync",
        createdBy: null,
      });
      jobIds.push(jobId);

      await supabase
        .from("website_import_sources")
        .update({
          next_sync_at: minutesFromNow(source.sync_interval_hours * 60),
          last_error: null,
        })
        .eq("id", source.id);
    } catch (caught) {
      const message =
        caught instanceof Error
          ? caught.message
          : "Automatic synchronization could not be queued.";
      errors.push(`${source.source_host}: ${message}`);
      await supabase
        .from("website_import_sources")
        .update({
          last_error: message.slice(0, 1000),
          next_sync_at: minutesFromNow(Math.max(1, source.sync_interval_hours * 60)),
        })
        .eq("id", source.id);
    }
  }

  return { created: jobIds.length, jobIds, errors };
}

export function nextSyncFromNow(intervalHours: number): string {
  return minutesFromNow(Math.max(1, intervalHours) * 60);
}

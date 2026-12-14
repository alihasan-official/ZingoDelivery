import { AlertTriangle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import PageHeader from "@/components/admin/PageHeader";
import WebsiteImportJobDetail from "@/components/admin/website-import/WebsiteImportJobDetail";
import { requireAdmin } from "@/lib/auth/require-admin";
import { flattenCategories } from "@/lib/catalog/categories";
import { isUuid } from "@/lib/forms/parse";
import { adminButtonSecondary } from "@/lib/ui/admin";
import {
  toWebsiteJobView,
  toWebsiteSourceView,
} from "@/lib/website-import/adminTypes";
import { isCredentialEncryptionConfigured } from "@/lib/website-import/secrets";
import type {
  CategoryRow,
  WebsiteImportProductRow,
} from "@/types/database";

export const metadata: Metadata = { title: "Website import job · Zingo Admin" };

const PAGE_SIZE = 40;

const STATUS_FILTERS = new Set([
  "all",
  "ready",
  "imported",
  "importing",
  "failed",
  "skipped",
  "missing",
  "selected",
  "unselected",
]);

export default async function WebsiteImportJobPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    page?: string;
    status?: string;
    q?: string;
    category?: string;
  }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) {
    notFound();
  }

  const { supabase } = await requireAdmin();
  const query = await searchParams;

  const jobResult = await supabase
    .from("website_import_jobs")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (jobResult.error) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100">
        <p className="flex items-center gap-2 font-bold">
          <AlertTriangle size={16} aria-hidden="true" />
          This job could not be loaded.
        </p>
        <p className="mt-1 text-xs">
          Apply migration 042 if you have not. Details: {jobResult.error.message}
        </p>
        <Link
          href="/admin/catalogue/website-importer"
          className={`${adminButtonSecondary} mt-4`}
        >
          Back to website importer
        </Link>
      </div>
    );
  }

  if (!jobResult.data) {
    notFound();
  }
  const job = jobResult.data;

  const sourceResult = await supabase
    .from("website_import_sources")
    .select("*")
    .eq("id", job.source_id)
    .maybeSingle();

  if (!sourceResult.data) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
        <p className="font-bold">The source website for this job was deleted.</p>
        <Link
          href="/admin/catalogue/website-importer"
          className={`${adminButtonSecondary} mt-4`}
        >
          Back to website importer
        </Link>
      </div>
    );
  }
  const source = sourceResult.data;

  const statusFilter =
    typeof query.status === "string" && STATUS_FILTERS.has(query.status)
      ? query.status
      : "all";
  const productStatusFilter = job.job_type === "import" ? "failed" : statusFilter;
  const search =
    typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";
  const categoryFilter =
    typeof query.category === "string" && isUuid(query.category)
      ? query.category
      : "";
  const requestedPage = Number.parseInt(query.page ?? "1", 10);
  const page =
    Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  const isScan = job.job_type === "scan";
  const scanJobId = isScan ? job.id : job.parent_job_id;

  const [
    eventsResult,
    categoriesResult,
    zingoCategoriesResult,
    childJobsResult,
    parentJobResult,
  ] = await Promise.all([
    supabase
      .from("website_import_events")
      .select("*")
      .eq("job_id", id)
      .order("id", { ascending: false })
      .limit(120),
    scanJobId
      ? supabase
          .from("website_import_categories")
          .select("*")
          .eq("job_id", scanJobId)
          .order("source_path", { ascending: true })
          .limit(2000)
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from("categories")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    supabase
      .from("website_import_jobs")
      .select("*")
      .eq("parent_job_id", id)
      .order("created_at", { ascending: false })
      .limit(30),
    job.parent_job_id
      ? supabase
          .from("website_import_jobs")
          .select("*")
          .eq("id", job.parent_job_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  let products: WebsiteImportProductRow[] = [];
  let productCount = 0;
  let selectedCount = 0;
  let readyCount = 0;
  let failedCount = 0;
  let importedCount = 0;

  if (scanJobId) {
    let productQuery = supabase
      .from("website_import_products")
      .select("*", { count: "exact" })
      .eq("job_id", scanJobId)
      .order("id", { ascending: true });

    if (productStatusFilter === "selected") {
      productQuery = productQuery.eq("selected", true);
    } else if (productStatusFilter === "unselected") {
      productQuery = productQuery.eq("selected", false);
    } else if (productStatusFilter !== "all") {
      productQuery = productQuery.eq(
        "status",
        productStatusFilter as "ready" | "importing" | "imported" | "failed" | "skipped" | "missing",
      );
    }
    if (search) {
      productQuery = productQuery.ilike("name", `%${search}%`);
    }
    if (categoryFilter) {
      productQuery = productQuery.eq("category_id", categoryFilter);
    }

    const offset = (page - 1) * PAGE_SIZE;
    const [productsResult, selectedResult, readyResult, failedResult, importedResult] =
      await Promise.all([
        productQuery.range(offset, offset + PAGE_SIZE - 1),
        supabase
          .from("website_import_products")
          .select("id", { count: "exact", head: true })
          .eq("job_id", scanJobId)
          .eq("selected", true),
        supabase
          .from("website_import_products")
          .select("id", { count: "exact", head: true })
          .eq("job_id", scanJobId)
          .eq("status", "ready"),
        supabase
          .from("website_import_products")
          .select("id", { count: "exact", head: true })
          .eq("job_id", scanJobId)
          .eq("status", "failed"),
        supabase
          .from("website_import_products")
          .select("id", { count: "exact", head: true })
          .eq("job_id", scanJobId)
          .eq("status", "imported"),
      ]);

    products = productsResult.data ?? [];
    productCount = productsResult.count ?? 0;
    selectedCount = selectedResult.count ?? 0;
    readyCount = readyResult.count ?? 0;
    failedCount = failedResult.count ?? 0;
    importedCount = importedResult.count ?? 0;
  }

  const categories = categoriesResult.data ?? [];
  const categoryOptions = flattenCategories(
    (zingoCategoriesResult.data ?? []) as CategoryRow[],
  ).map((entry) => ({
    id: entry.category.id,
    name: entry.category.name,
    depth: entry.depth,
    pathLabel: entry.pathLabel,
  }));

  return (
    <div>
      <PageHeader
        eyebrow="Catalogue management · Website importer"
        title={
          job.job_type === "import"
            ? "Import job"
            : job.job_type === "sync"
              ? "Synchronization job"
              : "Website scan"
        }
        description={`${source.label || source.source_host} · ${source.source_url}`}
        action={
          <Link
            href="/admin/catalogue/website-importer"
            className={adminButtonSecondary}
          >
            Back to importer
          </Link>
        }
      />

      <WebsiteImportJobDetail
        job={toWebsiteJobView(job)}
        source={toWebsiteSourceView(source)}
        events={eventsResult.data ?? []}
        categories={categories}
        products={products}
        productCount={productCount}
        productPage={page}
        productPageSize={PAGE_SIZE}
        productFilters={{
          status: productStatusFilter,
          q: search,
          category: categoryFilter,
        }}
        selectedCount={selectedCount}
        readyCount={readyCount}
        failedCount={failedCount}
        importedCount={importedCount}
        childJobs={(childJobsResult.data ?? []).map(toWebsiteJobView)}
        parentJob={
          parentJobResult.data ? toWebsiteJobView(parentJobResult.data) : null
        }
        categoryOptions={categoryOptions}
        credentialsConfigured={isCredentialEncryptionConfigured()}
      />
    </div>
  );
}

import type { Metadata } from "next";
import { AlertTriangle, Database } from "lucide-react";

import PageHeader from "@/components/admin/PageHeader";
import BackgroundWorkerStatusStrip from "@/components/admin/BackgroundWorkerStatus";
import WebsiteImporter from "@/components/admin/website-import/WebsiteImporter";
import { requireAdmin } from "@/lib/auth/require-admin";
import { parseBackgroundWorkerStatus } from "@/lib/admin/backgroundStatus";
import { buildCategoryTree } from "@/lib/catalog/categories";
import {
  toWebsiteJobView,
  toWebsiteSourceView,
} from "@/lib/website-import/adminTypes";
import { isCredentialEncryptionConfigured } from "@/lib/website-import/secrets";
import type { CategoryRow } from "@/types/database";

export const metadata: Metadata = {
  title: "Website importer · Zingo Admin",
};

export default async function WebsiteImporterPage() {
  const { supabase } = await requireAdmin();

  const [sourcesResult, jobsResult, categoriesResult, backgroundResult] =
    await Promise.all([
      supabase
        .from("website_import_sources")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("website_import_jobs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(80),
      supabase
        .from("categories")
        .select("*")
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true }),
      supabase.rpc("importer_background_status"),
    ]);

  const backgroundStatus = parseBackgroundWorkerStatus(
    backgroundResult.data ?? null,
  );

  const setupError =
    sourcesResult.error?.message ??
    jobsResult.error?.message ??
    null;

  if (setupError) {
    return (
      <div>
        <PageHeader
          eyebrow="Catalogue management"
          title="Website Importer"
          description="Scan an authorized supplier website, review the catalogue and import it into ZingoDelivery."
        />
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100">
          <p className="flex items-center gap-2 font-bold">
            <AlertTriangle size={16} aria-hidden="true" />
            The website importer is not ready yet.
          </p>
          <p className="mt-2 text-xs leading-relaxed">
            Apply migration <strong>042_website_importer.sql</strong> in the
            Supabase SQL editor, then reload this page.
          </p>
          <p className="mt-2 break-words rounded-lg bg-amber-100/70 p-2 font-mono text-[11px] dark:bg-amber-900/40">
            {setupError}
          </p>
        </div>
      </div>
    );
  }

  const sources = (sourcesResult.data ?? []).map(toWebsiteSourceView);
  const jobs = (jobsResult.data ?? []).map(toWebsiteJobView);
  const categories = (categoriesResult.data ?? []) as CategoryRow[];
  const categoryTree = buildCategoryTree(categories).map((node) => ({
    id: node.id,
    name: node.name,
    depth: node.depth,
    pathLabel: node.pathLabel,
  }));

  return (
    <div>
      <PageHeader
        eyebrow="Catalogue management"
        title="Website Importer"
        description="Paste DeliveryHobe category links to fetch every product in them, or scan an authorized supplier website and bring its categories, products, images, attributes and variations into your catalogue. DeliveryHobe products publish immediately with stock shown once you import them."
      />

      <BackgroundWorkerStatusStrip status={backgroundStatus} />

      <div className="mb-4 flex items-start gap-2 rounded-xl border border-line bg-surface-2/60 p-3 text-xs text-muted">
        <Database size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
        <p>
          The scan runs in short background passes. You can close this tab and
          return later — progress is stored in the database. Automatic
          synchronization is handled by the protected cron worker.
        </p>
      </div>

      <WebsiteImporter
        sources={sources}
        jobs={jobs}
        categoryTree={categoryTree}
        credentialsConfigured={isCredentialEncryptionConfigured()}
      />
    </div>
  );
}

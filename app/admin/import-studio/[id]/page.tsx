import { AlertTriangle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import ImportBatchDetail from "@/components/admin/imports/ImportBatchDetail";
import { requireAdmin } from "@/lib/auth/require-admin";
import { isCatalogAiConfigured } from "@/lib/catalog/ai";
import { isUuid } from "@/lib/forms/parse";
import { adminButtonSecondary } from "@/lib/ui/admin";
import type { CategoryRow } from "@/types/database";

export const metadata: Metadata = { title: "Import batch · Zingo Admin" };

export default async function ImportBatchPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) {
    notFound();
  }

  const { supabase } = await requireAdmin();

  const [batchResult, entriesResult, categoriesResult, productsResult, sourcesResult] =
    await Promise.all([
      supabase
        .from("catalog_import_batches")
        .select("*")
        .eq("id", id)
        .maybeSingle(),
      supabase
        .from("catalog_import_entries")
        .select("*")
        .eq("batch_id", id)
        .order("file_path", { ascending: true }),
      supabase
        .from("categories")
        .select("*")
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true }),
      supabase
        .from("products")
        .select("*")
        .eq("import_batch_id", id)
        .order("created_at", { ascending: true }),
      supabase
        .from("catalog_import_source_products")
        .select("id, source_url, name, price, available")
        .eq("batch_id", id)
        .order("name", { ascending: true }),
    ]);

  if (batchResult.error) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100">
        <p className="font-bold">This import batch could not be loaded.</p>
        <p className="mt-1 text-xs">
          Apply migration 041 if you have not. Details: {batchResult.error.message}
        </p>
        <Link
          href="/admin/import-studio"
          className={`${adminButtonSecondary} mt-4`}
        >
          Back to import studio
        </Link>
      </div>
    );
  }

  if (!batchResult.data) {
    notFound();
  }

  if (entriesResult.error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
        <p className="flex items-center gap-2 font-bold">
          <AlertTriangle size={16} aria-hidden="true" />
          The image queue could not be loaded.
        </p>
        <p className="mt-1 text-xs">{entriesResult.error.message}</p>
        <Link
          href="/admin/import-studio"
          className={`${adminButtonSecondary} mt-4`}
        >
          Back to import studio
        </Link>
      </div>
    );
  }

  const categories = (categoriesResult.data ?? []) as CategoryRow[];

  return (
    <ImportBatchDetail
      batch={batchResult.data}
      entries={entriesResult.data ?? []}
      categories={categories}
      products={productsResult.data ?? []}
      sources={sourcesResult.data ?? []}
      aiConfigured={isCatalogAiConfigured()}
    />
  );
}

import type { Metadata } from "next";

import PageHeader from "@/components/admin/PageHeader";
import BackgroundWorkerStatusStrip from "@/components/admin/BackgroundWorkerStatus";
import ImportStudio from "@/components/admin/imports/ImportStudio";
import { requireAdmin } from "@/lib/auth/require-admin";
import { parseBackgroundWorkerStatus } from "@/lib/admin/backgroundStatus";
import { isCatalogAiConfigured } from "@/lib/catalog/ai";

export const metadata: Metadata = { title: "AI Bulk Import Studio · Zingo Admin" };

export default async function ImportStudioPage() {
  const { supabase } = await requireAdmin();

  const [result, backgroundResult] = await Promise.all([
    supabase
      .from("catalog_import_batches")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(60),
    supabase.rpc("importer_background_status"),
  ]);

  const backgroundStatus = parseBackgroundWorkerStatus(
    backgroundResult.data ?? null,
  );

  return (
    <div>
      <PageHeader
        eyebrow="Catalog"
        title="AI Bulk Import Studio"
        description="Turn supplier photo ZIPs into mapped, reviewable product drafts without publishing anything automatically."
      />
      <BackgroundWorkerStatusStrip status={backgroundStatus} />
      <ImportStudio
        batches={result.data ?? []}
        setupError={result.error?.message ?? null}
        aiConfigured={isCatalogAiConfigured()}
      />
    </div>
  );
}

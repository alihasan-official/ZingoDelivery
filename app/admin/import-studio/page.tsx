import type { Metadata } from "next";

import PageHeader from "@/components/admin/PageHeader";
import ImportStudio from "@/components/admin/imports/ImportStudio";
import { requireAdmin } from "@/lib/auth/require-admin";
import { isCatalogAiConfigured } from "@/lib/catalog/ai";

export const metadata: Metadata = { title: "AI Bulk Import Studio · Zingo Admin" };

export default async function ImportStudioPage() {
  const { supabase } = await requireAdmin();

  const result = await supabase
    .from("catalog_import_batches")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(60);

  return (
    <div>
      <PageHeader
        eyebrow="Catalog"
        title="AI Bulk Import Studio"
        description="Turn supplier photo ZIPs into mapped, reviewable product drafts without publishing anything automatically."
      />
      <ImportStudio
        batches={result.data ?? []}
        setupError={result.error?.message ?? null}
        aiConfigured={isCatalogAiConfigured()}
      />
    </div>
  );
}

import { LayoutTemplate } from "lucide-react";
import type { Metadata } from "next";

import PageHeader from "@/components/admin/PageHeader";
import StorefrontManager from "@/components/admin/storefront/StorefrontManager";
import { requireAdmin } from "@/lib/auth/require-admin";
import type {
  CategoryRow,
  StorefrontBannerRow,
  StorefrontSectionRow,
} from "@/types/database";

export const metadata: Metadata = {
  title: "Storefront management · Zingo Admin",
};

export default async function AdminStorefrontPage() {
  const { supabase } = await requireAdmin();

  const [
    bannersResult,
    sectionsResult,
    categoriesResult,
    schemaProbe,
  ] = await Promise.all([
    supabase
      .from("storefront_banners")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("storefront_sections")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("categories")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    supabase.from("categories").select("is_featured").limit(1),
  ]);

  const setupError =
    schemaProbe.error?.message ??
    bannersResult.error?.message ??
    sectionsResult.error?.message ??
    null;

  return (
    <div>
      <PageHeader
        eyebrow="Catalog"
        title="Storefront management"
        description="Control the customer homepage: promo banners, homepage section order, and the featured category spotlight."
        action={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-3 py-1.5 text-xs font-bold text-muted">
            <LayoutTemplate size={13} aria-hidden="true" />
            Live storefront
          </span>
        }
      />

      <StorefrontManager
        banners={(bannersResult.data ?? []) as StorefrontBannerRow[]}
        sections={(sectionsResult.data ?? []) as StorefrontSectionRow[]}
        categories={(categoriesResult.data ?? []) as CategoryRow[]}
        setupError={setupError}
      />
    </div>
  );
}

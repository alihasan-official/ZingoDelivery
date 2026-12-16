import type { MetadataRoute } from "next";

import { resolveSiteOrigin } from "@/lib/seo/siteOrigin";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = await resolveSiteOrigin();
  if (!origin) {
    return [];
  }

  const supabase = await createClient();
  const { data: products } = await supabase
    .from("public_products_view")
    .select("slug, created_at")
    .eq("status", "published")
    .order("created_at", { ascending: false })
    .limit(5000);

  return [
    {
      url: `${origin}/`,
      changeFrequency: "daily",
      priority: 1,
    },
    ...(products ?? []).map((product) => ({
      url: `${origin}/products/${product.slug}`,
      lastModified: new Date(product.created_at),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
  ];
}

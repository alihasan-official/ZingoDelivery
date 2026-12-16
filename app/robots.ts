import type { MetadataRoute } from "next";

import { resolveSiteOrigin } from "@/lib/seo/siteOrigin";

export const dynamic = "force-dynamic";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const origin = await resolveSiteOrigin();

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/admin",
          "/rider",
          "/api",
          "/auth",
          "/cart",
          "/checkout",
          "/orders",
          "/profile",
          "/favorites",
          "/notifications",
          "/support",
          "/login",
          "/register",
          "/forgot-password",
          "/update-password",
        ],
      },
    ],
    ...(origin ? { sitemap: `${origin}/sitemap.xml` } : {}),
  };
}

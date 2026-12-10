import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import PageHeader from "@/components/admin/PageHeader";
import ProductForm from "@/components/admin/products/ProductForm";
import { requireAdmin } from "@/lib/auth/require-admin";
import { adminButtonSecondary } from "@/lib/ui/admin";

export const metadata: Metadata = { title: "New product · Zingo Admin" };

export default async function NewProductPage() {
  const { supabase } = await requireAdmin();

  const { data: categories } = await supabase
    .from("categories")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  return (
    <div>
      <PageHeader
        eyebrow="Catalog"
        title="New product"
        description="Create the product first, then add own-warehouse and supplier stock sources."
        action={
          <Link href="/admin/products" className={adminButtonSecondary}>
            <ArrowLeft size={15} aria-hidden="true" />
            Back to products
          </Link>
        }
      />

      <ProductForm mode="create" categories={categories ?? []} />
    </div>
  );
}

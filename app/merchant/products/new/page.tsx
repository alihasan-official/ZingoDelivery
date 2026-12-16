import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import PageHeader from "@/components/admin/PageHeader";
import MerchantProductForm from "@/components/merchant/MerchantProductForm";
import { requireMerchant } from "@/lib/auth/require-merchant";
import { adminButtonSecondary, adminCard } from "@/lib/ui/admin";

export const metadata: Metadata = { title: "New merchant product · ZingoDelivery" };

export default async function NewMerchantProductPage() {
  const { supabase, user } = await requireMerchant();
  const { data: store } = await supabase
    .from("merchants")
    .select("id, is_suspended")
    .eq("owner_id", user.id)
    .maybeSingle();

  if (!store) {
    return (
      <div>
        <PageHeader eyebrow="Store operations" title="New product" />
        <div className={`${adminCard} p-6 text-sm text-muted`}>
          Set up your store profile before adding products.
        </div>
      </div>
    );
  }

  if (store.is_suspended) {
    return (
      <div>
        <PageHeader eyebrow="Store operations" title="New product" />
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          Your store is suspended. Catalog changes are disabled.
        </p>
      </div>
    );
  }

  const { data: categories, error } = await supabase
    .from("categories")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  return (
    <div>
      <PageHeader
        eyebrow="Store operations"
        title="New product"
        description="Add a product to your store catalog with price and stock."
        action={
          <Link href="/merchant/products" className={adminButtonSecondary}>
            <ArrowLeft size={15} aria-hidden="true" />
            Back to products
          </Link>
        }
      />
      {error && (
        <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          Categories could not be loaded; you can still save without a category.
        </p>
      )}
      <MerchantProductForm mode="create" categories={categories ?? []} />
    </div>
  );
}

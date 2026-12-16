"use client";

import { ImageIcon, Save } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";

import { saveMerchantProduct } from "@/app/merchant/products/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";
import {
  adminButtonSecondary,
  adminCard,
  adminInput,
  adminLabel,
} from "@/lib/ui/admin";
import type { CategoryRow, ProductRow, ProductStatus } from "@/types/database";

const STATUS_OPTIONS: { value: ProductStatus; label: string }[] = [
  { value: "draft", label: "Draft — hidden from storefront" },
  { value: "published", label: "Published — visible on storefront" },
  { value: "unavailable", label: "Unavailable — hidden from storefront" },
  { value: "discontinued", label: "Discontinued — archived" },
];

export default function MerchantProductForm({
  mode,
  product,
  categories,
  stockQty = 0,
  purchaseCost = 0,
}: {
  mode: "create" | "edit";
  product?: ProductRow;
  categories: CategoryRow[];
  stockQty?: number;
  purchaseCost?: number;
}) {
  const [state, formAction] = useActionState(
    saveMerchantProduct,
    emptyFormState,
  );
  const [imageUrl, setImageUrl] = useState(product?.image_url ?? "");
  const initialStatus: ProductStatus =
    product?.status === "out_of_stock" ? "published" : (product?.status ?? "draft");

  return (
    <form action={formAction} className="space-y-5">
      {product && <input type="hidden" name="id" value={product.id} />}
      <input type="hidden" name="slug" value={product?.slug ?? ""} />

      <section className={`${adminCard} p-4 sm:p-5`}>
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-muted">
          Product details
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="merchant-product-name" className={adminLabel}>
              Name
            </label>
            <input
              id="merchant-product-name"
              name="name"
              required
              maxLength={160}
              defaultValue={product?.name ?? ""}
              placeholder="e.g. Chicken Biryani"
              className={adminInput}
            />
          </div>
          <div>
            <label htmlFor="merchant-product-sku" className={adminLabel}>
              SKU (optional)
            </label>
            <input
              id="merchant-product-sku"
              name="sku"
              maxLength={60}
              defaultValue={product?.sku ?? ""}
              placeholder="e.g. BIR-001"
              className={adminInput}
            />
          </div>
          <div>
            <label htmlFor="merchant-product-category" className={adminLabel}>
              Category
            </label>
            <select
              id="merchant-product-category"
              name="category_id"
              defaultValue={product?.category_id ?? ""}
              className={adminInput}
            >
              <option value="">No category</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="merchant-product-unit" className={adminLabel}>
              Unit label
            </label>
            <input
              id="merchant-product-unit"
              name="unit_label"
              maxLength={40}
              defaultValue={product?.unit_label ?? "1 pc"}
              placeholder="e.g. 1 plate, 1 pc"
              className={adminInput}
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="merchant-product-description" className={adminLabel}>
              Description
            </label>
            <textarea
              id="merchant-product-description"
              name="description"
              rows={3}
              maxLength={4000}
              defaultValue={product?.description ?? ""}
              placeholder="Ingredients, portion size or what customers should know."
              className={adminInput}
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="merchant-product-image" className={adminLabel}>
              Image URL (optional)
            </label>
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-surface-2">
                {imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={imageUrl}
                    alt="Product preview"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <ImageIcon size={22} className="text-subtle" aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <input
                  id="merchant-product-image"
                  name="image_url"
                  type="url"
                  value={imageUrl}
                  onChange={(event) => setImageUrl(event.target.value)}
                  maxLength={1000}
                  placeholder="https://..."
                  className={adminInput}
                />
                <p className="mt-1 text-[11px] text-muted">
                  Paste a public https image link. Leave empty to use the default placeholder.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className={`${adminCard} p-4 sm:p-5`}>
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-muted">
          Pricing &amp; stock
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="merchant-product-price" className={adminLabel}>
              Selling price (৳)
            </label>
            <input
              id="merchant-product-price"
              name="selling_price"
              type="number"
              required
              min={0}
              max={1_000_000}
              step="0.01"
              defaultValue={product?.selling_price ?? ""}
              placeholder="0.00"
              className={adminInput}
            />
          </div>
          <div>
            <label htmlFor="merchant-product-stock" className={adminLabel}>
              Stock quantity
            </label>
            <input
              id="merchant-product-stock"
              name="stock_qty"
              type="number"
              required
              min={0}
              max={1_000_000}
              step={1}
              defaultValue={stockQty}
              className={adminInput}
            />
          </div>
          <div>
            <label htmlFor="merchant-product-cost" className={adminLabel}>
              Cost per unit (৳, private)
            </label>
            <input
              id="merchant-product-cost"
              name="purchase_cost"
              type="number"
              min={0}
              max={1_000_000}
              step="0.01"
              defaultValue={purchaseCost}
              className={adminInput}
            />
            <p className="mt-1 text-[11px] text-muted">
              Only you and admins can see this cost.
            </p>
          </div>
          <div>
            <label htmlFor="merchant-product-status" className={adminLabel}>
              Storefront status
            </label>
            <select
              id="merchant-product-status"
              name="status"
              defaultValue={initialStatus}
              className={adminInput}
            >
              {STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] leading-snug text-muted">
              Published items switch to Out of stock automatically when stock reaches zero.
            </p>
          </div>
          <div>
            <label htmlFor="merchant-product-low-stock" className={adminLabel}>
              Low stock alert at
            </label>
            <input
              id="merchant-product-low-stock"
              name="low_stock_threshold"
              type="number"
              min={0}
              max={1_000_000}
              step={1}
              defaultValue={product?.low_stock_threshold ?? 5}
              className={adminInput}
            />
          </div>
        </div>
      </section>

      <FormFeedback error={state.error} success={state.success} />

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Link href="/merchant/products" className={adminButtonSecondary}>
          Back to products
        </Link>
        <SubmitButton
          pendingLabel={mode === "create" ? "Creating…" : "Saving…"}
        >
          <Save size={15} aria-hidden="true" />
          {mode === "create" ? "Create product" : "Save product"}
        </SubmitButton>
      </div>
    </form>
  );
}

"use client";

import { Loader2, Plus, Save } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";

import { createCategory, saveProduct } from "@/app/admin/products/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import ImageUploader from "@/components/admin/products/ImageUploader";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";
import { flattenCategories } from "@/lib/catalog/categories";
import {
  manualStatusFor,
  type ManualProductStatus,
} from "@/lib/products/status";
import {
  adminButtonSecondary,
  adminCard,
  adminInput,
  adminLabel,
} from "@/lib/ui/admin";
import type { CategoryRow, ProductRow } from "@/types/database";

const STATUS_OPTIONS: { value: ManualProductStatus; label: string }[] = [
  { value: "draft", label: "Draft — hidden from storefront" },
  { value: "published", label: "Published — visible on storefront" },
  { value: "unavailable", label: "Unavailable — hidden from storefront" },
  { value: "discontinued", label: "Discontinued — hidden from storefront" },
];

export default function ProductForm({
  mode,
  product,
  categories,
  availableStock = 0,
}: {
  mode: "create" | "edit";
  product?: ProductRow;
  categories: CategoryRow[];
  availableStock?: number;
}) {
  const [state, formAction] = useActionState(saveProduct, emptyFormState);

  const [categoryOptions, setCategoryOptions] = useState(() =>
    flattenCategories(categories).map(({ category, pathLabel }) => ({
      id: category.id,
      name: pathLabel,
    })),
  );
  const [categoryId, setCategoryId] = useState(product?.category_id ?? "");
  const [newCategory, setNewCategory] = useState("");
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [imageUrl, setImageUrl] = useState(product?.image_url ?? "");
  const [isUploading, setIsUploading] = useState(false);
  const initialStatus = product ? manualStatusFor(product.status) : "draft";

  async function handleAddCategory() {
    const name = newCategory.trim();
    if (!name) {
      setCategoryError("Type a category name first.");
      return;
    }

    setCategoryError(null);
    setIsAddingCategory(true);

    try {
      const result = await createCategory(name, categoryId || null);
      const created = result.category;

      if (!created) {
        setCategoryError(result.error ?? "Could not add the category.");
        return;
      }

      setCategoryOptions((previous) => {
        if (previous.some((option) => option.id === created.id)) {
          return previous;
        }
        const parentPath = previous.find(
          (option) => option.id === categoryId,
        )?.name;
        return [
          ...previous,
          {
            id: created.id,
            name: parentPath
              ? `${parentPath} / ${created.name}`
              : created.name,
          },
        ];
      });
      setCategoryId(created.id);
      setNewCategory("");
    } catch {
      setCategoryError("Could not add the category. Try again.");
    } finally {
      setIsAddingCategory(false);
    }
  }

  return (
    <form action={formAction} className="space-y-5">
      {product && <input type="hidden" name="id" value={product.id} />}
      <input type="hidden" name="slug" value={product?.slug ?? ""} />
      <input type="hidden" name="image_url" value={imageUrl} />

      <section className={`${adminCard} p-4 sm:p-5`}>
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-muted">
          Basics
        </h2>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="product-name" className={adminLabel}>
              Name
            </label>
            <input
              id="product-name"
              name="name"
              required
              maxLength={160}
              defaultValue={product?.name ?? ""}
              placeholder="e.g. Fresh Tomatoes"
              className={adminInput}
            />
          </div>

          <div>
            <label htmlFor="product-sku" className={adminLabel}>
              SKU
            </label>
            <input
              id="product-sku"
              name="sku"
              maxLength={60}
              defaultValue={product?.sku ?? ""}
              placeholder="e.g. VEG-TOM-01"
              className={adminInput}
            />
          </div>

          <div>
            <label htmlFor="product-category" className={adminLabel}>
              Category
            </label>
            <select
              id="product-category"
              name="category_id"
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
              className={adminInput}
            >
              <option value="">No category</option>
              {categoryOptions.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>

            <div className="mt-2 flex gap-2">
              <input
                value={newCategory}
                onChange={(event) => setNewCategory(event.target.value)}
                maxLength={60}
                placeholder="Quick-add category"
                className={adminInput}
                aria-label="New category name"
              />
              <button
                type="button"
                onClick={handleAddCategory}
                disabled={isAddingCategory}
                className={adminButtonSecondary}
              >
                {isAddingCategory ? (
                  <Loader2
                    size={15}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Plus size={15} aria-hidden="true" />
                )}
                Add
              </button>
            </div>

            {categoryError && (
              <p className="mt-1 text-xs font-medium text-red-600">
                {categoryError}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="product-unit" className={adminLabel}>
              Unit label
            </label>
            <input
              id="product-unit"
              name="unit_label"
              maxLength={40}
              defaultValue={product?.unit_label ?? "1 pc"}
              placeholder="e.g. 1 kg, 500 ml, 1 pc"
              className={adminInput}
            />
          </div>

          <div>
            <label htmlFor="product-brand" className={adminLabel}>
              Brand
            </label>
            <input
              id="product-brand"
              name="brand"
              maxLength={120}
              defaultValue={product?.brand ?? ""}
              placeholder="Only if visible on the pack"
              className={adminInput}
            />
          </div>

          <div>
            <label htmlFor="product-tags" className={adminLabel}>
              Tags
            </label>
            <input
              id="product-tags"
              name="tags"
              defaultValue={(product?.tags ?? []).join(", ")}
              placeholder="fresh, vegetables, local"
              className={adminInput}
            />
            <p className="mt-1 text-[11px] leading-snug text-muted">
              Comma-separated, lowercase, up to 12 tags.
            </p>
          </div>
        </div>
      </section>

      <section className={`${adminCard} p-4 sm:p-5`}>
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-muted">
          Pricing &amp; visibility
        </h2>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="product-price" className={adminLabel}>
              Selling price (৳)
            </label>
            <input
              id="product-price"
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
            <label htmlFor="product-status" className={adminLabel}>
              Status
            </label>
            <select
              id="product-status"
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
              Published products switch to <strong>Out of stock</strong>{" "}
              automatically when available stock hits zero, and return to
              Published when stock is added.{" "}
              {product
                ? `${Math.max(0, availableStock)} available right now.`
                : "Add a stock source after creating the product."}
            </p>
          </div>

          <div>
            <label htmlFor="product-low-stock" className={adminLabel}>
              Low stock threshold
            </label>
            <input
              id="product-low-stock"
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

      <section className={`${adminCard} p-4 sm:p-5`}>
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-muted">
          Media
        </h2>
        <ImageUploader
          value={imageUrl}
          onChange={setImageUrl}
          onUploadingChange={setIsUploading}
        />
      </section>

      <section className={`${adminCard} p-4 sm:p-5`}>
        <label htmlFor="product-description" className={adminLabel}>
          Description
        </label>
        <textarea
          id="product-description"
          name="description"
          rows={4}
          maxLength={4000}
          defaultValue={product?.description ?? ""}
          placeholder="What customers should know about this product."
          className={adminInput}
        />
      </section>

      <FormFeedback error={state.error} />

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Link href="/admin/products" className={adminButtonSecondary}>
          Cancel
        </Link>
        <SubmitButton
          pendingLabel={mode === "create" ? "Creating..." : "Saving..."}
          disabled={isUploading}
        >
          <Save size={15} aria-hidden="true" />
          {mode === "create" ? "Create product" : "Save product"}
        </SubmitButton>
      </div>
    </form>
  );
}

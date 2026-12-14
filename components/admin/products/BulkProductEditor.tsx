"use client";

import {
  AlertTriangle,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  Layers,
  Loader2,
  Package,
  PencilLine,
  Save,
  Search,
  Send,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  bulkUpdateDrafts,
  deleteDraftProducts,
  publishDraftProducts,
  updateBulkProduct,
  type BulkDraftPatch,
  type BulkRowResult,
} from "@/app/admin/products/bulk-actions";
import ImageUploader from "@/components/admin/products/ImageUploader";
import ProductStatusPill from "@/components/admin/products/ProductStatusPill";
import { flattenCategories } from "@/lib/catalog/categories";
import { validateProductForPublish } from "@/lib/catalog/validation";
import {
  adminButton,
  adminButtonDanger,
  adminButtonSecondary,
  adminCard,
  adminInput,
} from "@/lib/ui/admin";
import { formatBdt, formatNumber } from "@/lib/utils/format";
import type {
  CategoryRow,
  ProductRow,
  ProductStatus,
} from "@/types/database";

export type BulkEditorRow = {
  product: ProductRow;
  available: number;
  sourceCount: number;
};

type StatusFilter = "all" | ProductStatus;
type SortKey = "newest" | "name_asc" | "price_asc" | "price_desc";

type Feedback = { error: string | null; success: string | null };

const STATUS_TABS: Array<{ value: StatusFilter; label: string }> = [
  { value: "draft", label: "Drafts" },
  { value: "published", label: "Published" },
  { value: "out_of_stock", label: "Out of stock" },
  { value: "unavailable", label: "Unavailable" },
  { value: "discontinued", label: "Discontinued" },
  { value: "all", label: "All" },
];

const SORT_OPTIONS: Array<{ value: SortKey; label: string }> = [
  { value: "newest", label: "Newest first" },
  { value: "name_asc", label: "Name A–Z" },
  { value: "price_asc", label: "Price low → high" },
  { value: "price_desc", label: "Price high → low" },
];

function buildHref(input: {
  status: StatusFilter;
  sort: SortKey;
  q: string;
  batch: string | null;
  page?: number;
}): string {
  const params = new URLSearchParams();
  if (input.status !== "draft") {
    params.set("status", input.status);
  }
  if (input.sort !== "newest") {
    params.set("sort", input.sort);
  }
  if (input.q) {
    params.set("q", input.q);
  }
  if (input.batch) {
    params.set("batch", input.batch);
  }
  if (input.page && input.page > 1) {
    params.set("page", String(input.page));
  }
  const query = params.toString();
  return query
    ? `/admin/products/bulk?${query}`
    : "/admin/products/bulk";
}

function ResultPanel({
  results,
  onRetry,
}: {
  results: BulkRowResult[];
  onRetry?: () => void;
}) {
  if (results.length === 0) {
    return null;
  }

  const successes = results.filter((result) => result.success);
  const failures = results.filter((result) => !result.success);
  const warnings = results.filter((result) => result.warnings.length > 0);

  return (
    <section
      className={`${adminCard} max-h-80 overflow-y-auto p-3`}
      aria-live="polite"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-black text-content">
          {successes.length > 0 && (
            <span className="text-emerald-700 dark:text-emerald-300">
              {successes.length} saved
            </span>
          )}
          {successes.length > 0 && failures.length > 0 ? " · " : ""}
          {failures.length > 0 && (
            <span className="text-red-600 dark:text-red-300">
              {failures.length} failed
            </span>
          )}
        </p>
        {failures.length > 0 && onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className={adminButtonSecondary}
          >
            Retry failed
          </button>
        )}
      </div>

      {failures.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {failures.map((result) => (
            <li
              key={result.productId}
              className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
            >
              <strong>{result.name}</strong>
              <span> — {result.errors.join(" ")}</span>
            </li>
          ))}
        </ul>
      )}

      {warnings.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {warnings.map((result) => (
            <li
              key={result.productId}
              className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
            >
              <strong>{result.name}</strong>
              <span> — {result.warnings.join(" ")}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DraftRowEditor({
  row,
  categories,
  selected,
  onToggleSelected,
  onChanged,
}: {
  row: BulkEditorRow;
  categories: CategoryRow[];
  selected: boolean;
  onToggleSelected: () => void;
  onChanged: (results: BulkRowResult[]) => void;
}) {
  const router = useRouter();
  const { product, available, sourceCount } = row;
  const isDraft = product.status === "draft";
  const flat = useMemo(() => flattenCategories(categories), [categories]);

  const [name, setName] = useState(product.name);
  const [sku, setSku] = useState(product.sku ?? "");
  const [categoryId, setCategoryId] = useState(product.category_id ?? "");
  const [price, setPrice] = useState(String(product.selling_price ?? ""));
  const [stock, setStock] = useState(String(available));
  const [description, setDescription] = useState(product.description ?? "");
  const [brand, setBrand] = useState(product.brand ?? "");
  const [tags, setTags] = useState((product.tags ?? []).join(", "));
  const [imageUrl, setImageUrl] = useState(product.image_url ?? "");
  const [expanded, setExpanded] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>({
    error: null,
    success: null,
  });

  const priceValue = Number(price);
  const stockValue = Number(stock);

  async function handleSave() {
    if (!isDraft) {
      return;
    }
    setFeedback({ error: null, success: null });

    if (!Number.isFinite(priceValue) || priceValue < 0) {
      setFeedback({ error: "Enter a valid selling price.", success: null });
      return;
    }
    if (!Number.isInteger(stockValue) || stockValue < 0) {
      setFeedback({
        error: "Stock must be a whole number of 0 or more.",
        success: null,
      });
      return;
    }

    setSaving(true);
    try {
      const result = await updateBulkProduct({
        id: product.id,
        name,
        sku,
        sellingPrice: priceValue,
        description,
        categoryId: categoryId || null,
        imageUrl,
        brand,
        tags: tags
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
        stock: stockValue,
      });
      onChanged([result]);
      if (result.success) {
        setFeedback({
          error: null,
          success: result.warnings.length > 0 ? result.warnings.join(" ") : "Draft saved.",
        });
        router.refresh();
      } else {
        setFeedback({ error: result.errors.join(" "), success: null });
      }
    } catch {
      setFeedback({
        error: "Could not save this draft. Try again.",
        success: null,
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!isDraft) {
      return;
    }
    const confirmed = window.confirm(
      `Delete the draft “${product.name}”? This cannot be undone.`,
    );
    if (!confirmed) {
      return;
    }
    setSaving(true);
    try {
      const results = await deleteDraftProducts([product.id]);
      onChanged(results);
      if (results[0]?.success) {
        router.refresh();
      } else {
        setFeedback({
          error: results[0]?.errors.join(" ") ?? "Draft could not be deleted.",
          success: null,
        });
      }
    } catch {
      setFeedback({ error: "Could not delete this draft.", success: null });
    } finally {
      setSaving(false);
    }
  }

  const rowTone = selected ? "bg-brand-50/60 dark:bg-brand-950/20" : "";

  return (
    <tbody className={rowTone}>
      <tr className="border-b border-line/70 align-top">
        <td className="px-2 py-2.5">
          <input
            type="checkbox"
            checked={selected}
            disabled={!isDraft}
            onChange={onToggleSelected}
            aria-label={`Select ${product.name}`}
            className="mt-1.5 h-4 w-4 rounded border-line text-brand-600 disabled:opacity-30"
          />
        </td>
        <td className="px-2 py-2.5">
          <div className="flex items-start gap-2">
            <button
              type="button"
              onClick={() => setExpanded((value) => !value)}
              className="group relative mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-surface-2"
              aria-label={
                expanded ? "Collapse row details" : "Open row details"
              }
              aria-expanded={expanded}
            >
              {imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={imageUrl}
                  alt=""
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              ) : (
                <ImageIcon size={15} className="text-subtle" aria-hidden="true" />
              )}
              <span className="absolute inset-0 flex items-center justify-center bg-slate-950/0 text-white opacity-0 transition group-hover:bg-slate-950/40 group-hover:opacity-100">
                <PencilLine size={13} aria-hidden="true" />
              </span>
            </button>
            <div className="min-w-0 flex-1">
              {isDraft ? (
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={160}
                  aria-label={`Name for ${product.name}`}
                  className={`${adminInput} min-w-[180px] py-1.5 text-xs`}
                />
              ) : (
                <Link
                  href={`/admin/products/${product.id}`}
                  className="line-clamp-2 text-xs font-bold text-content hover:text-brand-700"
                >
                  {product.name}
                </Link>
              )}
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-semibold text-subtle">
                  {product.sku ?? "No SKU"}
                </span>
                {sourceCount > 1 && (
                  <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold text-amber-700 ring-1 ring-inset ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-900">
                    {sourceCount} sources
                  </span>
                )}
                {product.import_batch_id && (
                  <span className="rounded-full bg-surface-2 px-1.5 py-0.5 text-[9px] font-bold text-muted">
                    Imported
                  </span>
                )}
              </div>
            </div>
          </div>
        </td>
        <td className="min-w-[190px] px-2 py-2.5">
          {isDraft ? (
            <select
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
              aria-label={`Category for ${product.name}`}
              className={`${adminInput} py-1.5 text-xs`}
            >
              <option value="">No category</option>
              {flat.map((entry) => (
                <option key={entry.category.id} value={entry.category.id}>
                  {"— ".repeat(entry.depth)}
                  {entry.pathLabel}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs text-muted">
              {product.category_id
                ? flat.find(
                    (entry) => entry.category.id === product.category_id,
                  )?.pathLabel ?? "Uncategorised"
                : "Uncategorised"}
            </span>
          )}
        </td>
        <td className="w-28 px-2 py-2.5">
          {isDraft ? (
            <input
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              type="number"
              min={0}
              max={1_000_000}
              step="0.01"
              aria-label={`Selling price for ${product.name}`}
              className={`${adminInput} py-1.5 text-xs ${
                Number(price) <= 0 ? "border-amber-300 bg-amber-50/50" : ""
              }`}
            />
          ) : (
            <span className="text-xs font-bold text-content">
              {formatBdt(Number(product.selling_price))}
            </span>
          )}
        </td>
        <td className="w-24 px-2 py-2.5">
          {isDraft ? (
            <input
              value={stock}
              onChange={(event) => setStock(event.target.value)}
              type="number"
              min={0}
              max={1_000_000}
              step={1}
              aria-label={`Available stock for ${product.name}`}
              className={`${adminInput} py-1.5 text-xs`}
            />
          ) : (
            <span className="text-xs text-muted">
              {formatNumber(available)}
            </span>
          )}
          {isDraft && sourceCount === 0 && (
            <p className="mt-1 text-[9px] leading-tight text-subtle">
              Creates own stock source, cost ৳0
            </p>
          )}
        </td>
        <td className="px-2 py-2.5">
          <ProductStatusPill
            status={product.status === "out_of_stock" ? "out_of_stock" : product.status}
          />
        </td>
        <td className="px-2 py-2.5">
          <div className="flex items-center justify-end gap-1">
            {isDraft ? (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || uploading}
                className={`${adminButton} px-2.5 py-1.5 text-xs`}
              >
                {saving ? (
                  <Loader2
                    size={12}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Save size={12} aria-hidden="true" />
                )}
                Save
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setExpanded((value) => !value)}
              aria-label={expanded ? "Collapse details" : "Expand details"}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-muted hover:text-content"
            >
              {expanded ? (
                <ChevronDown
                  size={14}
                  className="rotate-180"
                  aria-hidden="true"
                />
              ) : (
                <ChevronDown size={14} aria-hidden="true" />
              )}
            </button>
          </div>
        </td>
      </tr>

      {expanded && (
        <tr className="border-b border-line bg-surface-2/40">
          <td colSpan={7} className="px-3 py-3">
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <div className="space-y-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted">
                      SKU
                    </label>
                    <input
                      value={sku}
                      onChange={(event) => setSku(event.target.value)}
                      disabled={!isDraft}
                      maxLength={60}
                      className={`${adminInput} py-1.5 text-xs`}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted">
                      Brand
                    </label>
                    <input
                      value={brand}
                      onChange={(event) => setBrand(event.target.value)}
                      disabled={!isDraft}
                      maxLength={120}
                      placeholder="Only if visible on the pack"
                      className={`${adminInput} py-1.5 text-xs`}
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted">
                    Description
                  </label>
                  <textarea
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    disabled={!isDraft}
                    rows={3}
                    maxLength={4000}
                    className={`${adminInput} py-1.5 text-xs`}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted">
                    Tags (comma separated)
                  </label>
                  <input
                    value={tags}
                    onChange={(event) => setTags(event.target.value)}
                    disabled={!isDraft}
                    placeholder="fresh, vegetables, local"
                    className={`${adminInput} py-1.5 text-xs`}
                  />
                </div>
                {feedback.error && (
                  <p role="alert" className="text-xs font-medium text-red-600">
                    {feedback.error}
                  </p>
                )}
                {feedback.success && (
                  <p
                    role="status"
                    className="text-xs font-medium text-emerald-700 dark:text-emerald-300"
                  >
                    {feedback.success}
                  </p>
                )}
              </div>

              <div className="space-y-3">
                <ImageUploader
                  value={imageUrl}
                  onChange={setImageUrl}
                  onUploadingChange={setUploading}
                  label="Product image"
                  previewAlt=""
                  inputId={`bulk-image-${product.id}`}
                  pathPrefix="products"
                  helpText="Resized to max 800px WebP. Save the row after uploading."
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/admin/products/${product.id}`}
                    className={adminButtonSecondary}
                  >
                    Full product page
                  </Link>
                  {isDraft && (
                    <button
                      type="button"
                      onClick={handleDelete}
                      disabled={saving}
                      className={adminButtonDanger}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                      Delete draft
                    </button>
                  )}
                  {isDraft && (
                    <button
                      type="button"
                      onClick={handleSave}
                      disabled={saving || uploading}
                      className={adminButton}
                    >
                      {saving ? (
                        <Loader2
                          size={13}
                          className="animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <Save size={13} aria-hidden="true" />
                      )}
                      Save draft
                    </button>
                  )}
                </div>
                <p className="text-[10px] leading-relaxed text-subtle">
                  Stock changes create an own-warehouse source when none exists.
                  With multiple sources, the draft is left unchanged so live
                  stock is never guessed. Purchase cost stays a flagged
                  placeholder until set on the product page.
                </p>
              </div>
            </div>
          </td>
        </tr>
      )}
    </tbody>
  );
}

export default function BulkProductEditor({
  rows,
  categories,
  page,
  total,
  pageSize,
  status,
  sort,
  q,
  batch,
  statusCounts,
  loadError,
  setupError,
}: {
  rows: BulkEditorRow[];
  categories: CategoryRow[];
  page: number;
  total: number;
  pageSize: number;
  status: StatusFilter;
  sort: SortKey;
  q: string;
  batch: string | null;
  statusCounts: Record<string, number>;
  loadError: string | null;
  setupError: string | null;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [actionResults, setActionResults] = useState<BulkRowResult[]>([]);
  const [retryMode, setRetryMode] = useState<"publish" | null>(null);
  const [feedback, setFeedback] = useState<Feedback>({
    error: null,
    success: null,
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishConfirmed, setPublishConfirmed] = useState(false);

  const [applyPrice, setApplyPrice] = useState(false);
  const [bulkPrice, setBulkPrice] = useState("");
  const [applyCategory, setApplyCategory] = useState(false);
  const [bulkCategory, setBulkCategory] = useState("");
  const [applyStock, setApplyStock] = useState(false);
  const [bulkStock, setBulkStock] = useState("");

  const flat = useMemo(() => flattenCategories(categories), [categories]);
  const draftRows = rows.filter((row) => row.product.status === "draft");
  const selectableIds = draftRows.map((row) => row.product.id);
  const selectedRows = rows.filter((row) => selected.has(row.product.id));
  const allSelected =
    selectableIds.length > 0 &&
    selectableIds.every((id) => selected.has(id));
  const pageKey = rows.map((row) => row.product.id).join("|");
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    setSelected(new Set());
  }, [pageKey]);

  function toggleSelected(id: string) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function toggleAll() {
    setSelected(
      allSelected ? new Set() : new Set(selectableIds),
    );
  }

  function handleResults(results: BulkRowResult[]) {
    setActionResults(results);
    setRetryMode(null);
    const failed = results.filter((result) => !result.success);
    setFeedback(
      failed.length > 0
        ? {
            error: `${failed.length} selected product${failed.length === 1 ? "" : "s"} could not be updated.`,
            success: null,
          }
        : {
            error: null,
            success: `${results.length} product${results.length === 1 ? "" : "s"} updated.`,
          },
    );
  }

  async function handleBulkApply() {
    if (selected.size === 0) {
      return;
    }
    if (!applyPrice && !applyCategory && !applyStock) {
      setFeedback({
        error: "Tick at least one bulk field to apply.",
        success: null,
      });
      return;
    }

    const patch: BulkDraftPatch = { ids: [...selected] };
    if (applyPrice) {
      if (bulkPrice.trim() === "") {
        setFeedback({ error: "Enter a bulk price or untick it.", success: null });
        return;
      }
      const price = Number(bulkPrice);
      if (!Number.isFinite(price) || price < 0) {
        setFeedback({ error: "Enter a valid bulk price.", success: null });
        return;
      }
      patch.price = price;
    }
    if (applyCategory) {
      patch.categoryId = bulkCategory || null;
    }
    if (applyStock) {
      if (bulkStock.trim() === "") {
        setFeedback({ error: "Enter a bulk stock quantity or untick it.", success: null });
        return;
      }
      const stock = Number(bulkStock);
      if (!Number.isInteger(stock) || stock < 0) {
        setFeedback({
          error: "Enter a valid bulk stock quantity.",
          success: null,
        });
        return;
      }
      patch.stock = stock;
    }

    setBusy("bulk");
    setFeedback({ error: null, success: null });
    try {
      const results = await bulkUpdateDrafts(patch);
      handleResults(results);
      if (results.every((result) => result.success)) {
        router.refresh();
      }
    } catch {
      setFeedback({
        error: "Bulk update failed. Check your connection and retry.",
        success: null,
      });
    } finally {
      setBusy(null);
    }
  }

  async function handleBulkDelete() {
    if (selected.size === 0) {
      return;
    }
    const confirmed = window.confirm(
      `Delete ${selected.size} selected draft${selected.size === 1 ? "" : "s"}? Live products and drafts referenced by orders are protected. This cannot be undone.`,
    );
    if (!confirmed) {
      return;
    }

    setBusy("delete");
    try {
      const results = await deleteDraftProducts([...selected]);
      handleResults(results);
      if (results.every((result) => result.success)) {
        setSelected(new Set());
        router.refresh();
      }
    } catch {
      setFeedback({
        error: "Bulk delete failed. Try again.",
        success: null,
      });
    } finally {
      setBusy(null);
    }
  }

  const publishReview = useMemo(
    () =>
      selectedRows.map((row) => {
        const validation = validateProductForPublish({
          name: row.product.name,
          sellingPrice: Number(row.product.selling_price),
          sku: row.product.sku,
          categoryId: row.product.category_id,
          imageUrl: row.product.image_url,
          availableStock: row.available,
        });
        return {
          row,
          errors: validation.errors,
          warnings: validation.warnings,
        };
      }),
    [selectedRows],
  );

  const blockingCount = publishReview.filter(
    (item) => item.errors.length > 0,
  ).length;
  const warningCount = publishReview.reduce(
    (sum, item) => sum + item.warnings.length,
    0,
  );

  async function publishIds(ids: string[]) {
    setBusy("publish");
    setFeedback({ error: null, success: null });
    try {
      const results = await publishDraftProducts(ids);
      setActionResults(results);
      setRetryMode("publish");
      const failed = results.filter((result) => !result.success);
      const succeeded = results.length - failed.length;
      setSelected(new Set(failed.map((result) => result.productId)));
      setPublishOpen(false);
      setPublishConfirmed(false);
      setFeedback({
        error:
          failed.length > 0
            ? `${failed.length} draft${failed.length === 1 ? "" : "s"} could not be published. Review the per-product errors.`
            : null,
        success:
          succeeded > 0
            ? `${succeeded} product${succeeded === 1 ? "" : "s"} published. Zero-stock items show as out of stock.`
            : null,
      });
      if (succeeded > 0) {
        router.refresh();
      }
    } catch {
      setFeedback({
        error: "Publishing could not run. No product was changed by the failed request; retry safely.",
        success: null,
      });
    } finally {
      setBusy(null);
    }
  }

  async function handlePublish() {
    if (!publishConfirmed || selected.size === 0 || blockingCount > 0) {
      return;
    }
    await publishIds([...selected]);
  }

  return (
    <div className="space-y-4">
      {setupError && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100"
        >
          <p className="font-bold">Bulk editing needs migration 041.</p>
          <p className="mt-1 text-xs leading-relaxed">
            Apply <code>supabase/migrations/041_catalog_management.sql</code> to
            enable brand, tags and import metadata. Existing drafts still load,
            but saving those fields will fail until the migration is applied.
            Details: {setupError}
          </p>
        </div>
      )}

      {loadError && (
        <p
          role="alert"
          className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100"
        >
          Category data could not be loaded: {loadError}
        </p>
      )}

      {feedback.error && (
        <p role="alert" className="alert alert-error">
          {feedback.error}
        </p>
      )}
      {feedback.success && (
        <p role="status" className="alert alert-success">
          {feedback.success}
        </p>
      )}

      <ResultPanel
        results={actionResults}
        onRetry={
          retryMode === "publish" &&
          actionResults.some((result) => !result.success)
            ? () =>
                publishIds(
                  actionResults
                    .filter((result) => !result.success)
                    .map((result) => result.productId),
                )
            : undefined
        }
      />

      <div className={`${adminCard} overflow-hidden`}>
        <form
          action="/admin/products/bulk"
          method="get"
          className="flex flex-col gap-2 border-b border-line p-3 sm:flex-row sm:items-center"
        >
          {batch && <input type="hidden" name="batch" value={batch} />}
          {status !== "draft" && (
            <input type="hidden" name="status" value={status} />
          )}
          {sort !== "newest" && (
            <input type="hidden" name="sort" value={sort} />
          )}
          <div className="relative min-w-0 flex-1">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
              aria-hidden="true"
            />
            <input
              name="q"
              defaultValue={q}
              placeholder="Search name or SKU…"
              aria-label="Search products"
              className={`${adminInput} pl-9`}
            />
          </div>
          <label className="flex items-center gap-1.5 text-[11px] font-semibold text-muted">
            <ArrowDownWideNarrow size={13} aria-hidden="true" />
            <span className="sr-only">Sort</span>
            <select
              name="sort"
              defaultValue={sort}
              className={`${adminInput} py-1.5 text-xs`}
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className={adminButtonSecondary}>
            Apply
          </button>
        </form>

        <div className="flex gap-1 overflow-x-auto border-b border-line px-3 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {STATUS_TABS.map((tab) => {
            const active = status === tab.value;
            return (
              <Link
                key={tab.value}
                href={buildHref({ status: tab.value, sort, q, batch })}
                aria-current={active ? "page" : undefined}
                className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                  active
                    ? "border-content bg-content text-canvas"
                    : "border-line bg-surface text-muted hover:text-content"
                }`}
              >
                {tab.label} · {formatNumber(statusCounts[tab.value] ?? 0)}
              </Link>
            );
          })}
        </div>

        {selected.size > 0 && (
          <div className="border-b border-line bg-brand-50/60 p-3 dark:bg-brand-950/20">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-black text-content">
                {selected.size} selected
              </span>

              <label className="flex items-center gap-1 rounded-lg border border-line bg-surface px-2 py-1 text-[11px] font-semibold">
                <input
                  type="checkbox"
                  checked={applyPrice}
                  onChange={(event) => setApplyPrice(event.target.checked)}
                  className="h-3.5 w-3.5 rounded border-line text-brand-600"
                />
                Price
                <input
                  value={bulkPrice}
                  onChange={(event) => {
                    setBulkPrice(event.target.value);
                    setApplyPrice(true);
                  }}
                  type="number"
                  min={0}
                  max={1_000_000}
                  step="0.01"
                  placeholder="৳"
                  aria-label="Bulk selling price"
                  className="w-20 rounded border border-line bg-surface px-1.5 py-1 text-xs"
                />
              </label>

              <label className="flex items-center gap-1 rounded-lg border border-line bg-surface px-2 py-1 text-[11px] font-semibold">
                <input
                  type="checkbox"
                  checked={applyCategory}
                  onChange={(event) => setApplyCategory(event.target.checked)}
                  className="h-3.5 w-3.5 rounded border-line text-brand-600"
                />
                Category
                <select
                  value={bulkCategory}
                  onChange={(event) => {
                    setBulkCategory(event.target.value);
                    setApplyCategory(true);
                  }}
                  aria-label="Bulk category"
                  className="max-w-[180px] rounded border border-line bg-surface px-1.5 py-1 text-xs"
                >
                  <option value="">No category</option>
                  {flat.map((entry) => (
                    <option key={entry.category.id} value={entry.category.id}>
                      {"— ".repeat(entry.depth)}
                      {entry.pathLabel}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex items-center gap-1 rounded-lg border border-line bg-surface px-2 py-1 text-[11px] font-semibold">
                <input
                  type="checkbox"
                  checked={applyStock}
                  onChange={(event) => setApplyStock(event.target.checked)}
                  className="h-3.5 w-3.5 rounded border-line text-brand-600"
                />
                Stock
                <input
                  value={bulkStock}
                  onChange={(event) => {
                    setBulkStock(event.target.value);
                    setApplyStock(true);
                  }}
                  type="number"
                  min={0}
                  max={1_000_000}
                  step={1}
                  aria-label="Bulk available stock"
                  className="w-20 rounded border border-line bg-surface px-1.5 py-1 text-xs"
                />
              </label>

              <button
                type="button"
                onClick={handleBulkApply}
                disabled={Boolean(busy)}
                className={`${adminButton} ml-auto px-2.5 py-1.5 text-xs`}
              >
                {busy === "bulk" ? (
                  <Loader2
                    size={12}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Layers size={12} aria-hidden="true" />
                )}
                Apply to selected
              </button>
              <button
                type="button"
                onClick={() => {
                  setPublishOpen(true);
                  setPublishConfirmed(false);
                }}
                disabled={Boolean(busy) || selectedRows.length === 0}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send size={12} aria-hidden="true" />
                Publish selected…
              </button>
              <button
                type="button"
                onClick={handleBulkDelete}
                disabled={Boolean(busy)}
                className={`${adminButtonDanger} px-2.5 py-1.5 text-xs`}
              >
                <Trash2 size={12} aria-hidden="true" />
                Delete drafts
              </button>
            </div>
            <p className="mt-1.5 text-[10px] leading-relaxed text-muted">
              Bulk changes are saved as drafts only. Publishing is a separate
              reviewed step. Multi-source stock rows are reported instead of
              being overwritten.
            </p>
          </div>
        )}

        {rows.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <Package
              size={28}
              className="mx-auto text-subtle"
              aria-hidden="true"
            />
            <p className="mt-3 text-sm font-bold text-content">
              No products in this view
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs text-muted">
              {q
                ? `Nothing matched “${q}”. Try a shorter search or another tab.`
                : status === "draft"
                  ? "There are no drafts waiting. Import a ZIP to generate drafts, or create a product manually."
                  : "Switch tabs to see other products."}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Link
                href={buildHref({ status: "draft", sort, q: "", batch })}
                className={adminButtonSecondary}
              >
                Show drafts
              </Link>
              <Link href="/admin/import-studio" className={adminButton}>
                Open import studio
              </Link>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse text-left">
              <thead>
                <tr className="border-b border-line bg-surface-2/60 text-[10px] font-black uppercase tracking-wide text-muted">
                  <th className="w-8 px-2 py-2">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleAll}
                      disabled={selectableIds.length === 0}
                      aria-label="Select all editable drafts on this page"
                      className="h-4 w-4 rounded border-line text-brand-600 disabled:opacity-30"
                    />
                  </th>
                  <th className="px-2 py-2">Product</th>
                  <th className="px-2 py-2">Category</th>
                  <th className="px-2 py-2">Price</th>
                  <th className="px-2 py-2">Stock</th>
                  <th className="px-2 py-2">Status</th>
                  <th className="px-2 py-2 text-right">Actions</th>
                </tr>
              </thead>
              {rows.map((row) => (
                <DraftRowEditor
                  key={[
                    row.product.id,
                    row.product.name,
                    row.product.selling_price,
                    row.product.category_id ?? "",
                    row.product.sku ?? "",
                    row.product.description ?? "",
                    row.product.image_url ?? "",
                    row.product.brand ?? "",
                    (row.product.tags ?? []).join(","),
                    row.available,
                    row.sourceCount,
                  ].join("::")}
                  row={row}
                  categories={categories}
                  selected={selected.has(row.product.id)}
                  onToggleSelected={() => toggleSelected(row.product.id)}
                  onChanged={handleResults}
                />
              ))}
            </table>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2 text-xs text-muted">
          <span>
            {formatNumber(total)} product{total === 1 ? "" : "s"} · page{" "}
            {Math.min(page, totalPages)} of {totalPages}
          </span>
          <div className="flex gap-1">
            <Link
              href={buildHref({
                status,
                sort,
                q,
                batch,
                page: Math.max(1, page - 1),
              })}
              aria-disabled={page <= 1}
              className={`${adminButtonSecondary} ${
                page <= 1 ? "pointer-events-none opacity-40" : ""
              }`}
            >
              <ChevronLeft size={13} aria-hidden="true" />
              Prev
            </Link>
            <Link
              href={buildHref({
                status,
                sort,
                q,
                batch,
                page: Math.min(totalPages, page + 1),
              })}
              aria-disabled={page >= totalPages}
              className={`${adminButtonSecondary} ${
                page >= totalPages ? "pointer-events-none opacity-40" : ""
              }`}
            >
              Next
              <ChevronRight size={13} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>

      {publishOpen && (
        <div className="fixed inset-0 z-[95] flex items-end justify-center bg-slate-950/55 backdrop-blur-sm sm:items-center sm:p-6">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="publish-drafts-title"
            className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-line bg-surface shadow-2xl sm:rounded-3xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
              <div>
                <p className="text-[11px] font-black uppercase tracking-[0.18em] text-emerald-600">
                  Explicit approval required
                </p>
                <h2
                  id="publish-drafts-title"
                  className="mt-0.5 text-lg font-black text-content"
                >
                  Review before publishing
                </h2>
                <p className="mt-1 text-xs text-muted">
                  {selectedRows.length} selected · {blockingCount} with blocking
                  issues · {warningCount} warnings
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPublishOpen(false)}
                aria-label="Close publish review"
                className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-content"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-3 p-5">
              {blockingCount > 0 && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
                  <p className="flex items-center gap-1.5 font-bold">
                    <AlertTriangle size={14} aria-hidden="true" />
                    Deselect products with blocking issues, or fix them first.
                    Publishing is disabled.
                  </p>
                </div>
              )}

              <ul className="max-h-72 space-y-2 overflow-y-auto">
                {publishReview.map(({ row, errors, warnings }) => (
                  <li
                    key={row.product.id}
                    className={`rounded-xl border p-2.5 ${
                      errors.length > 0
                        ? "border-red-200 bg-red-50/60 dark:border-red-900/60 dark:bg-red-950/20"
                        : "border-line bg-surface-2/40"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="min-w-0 truncate text-xs font-bold text-content">
                        {row.product.name}
                      </p>
                      <span className="text-[11px] font-semibold text-muted">
                        {Number(row.product.selling_price) > 0
                          ? formatBdt(Number(row.product.selling_price))
                          : "No price"}{" "}
                        · {formatNumber(row.available)} stock
                      </span>
                    </div>
                    {errors.length > 0 && (
                      <p className="mt-1 text-[11px] font-semibold text-red-700 dark:text-red-300">
                        Blocking: {errors.join(" ")}
                      </p>
                    )}
                    {warnings.length > 0 && (
                      <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
                        Warnings: {warnings.join(" ")}
                      </p>
                    )}
                  </li>
                ))}
              </ul>

              <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-100">
                <input
                  type="checkbox"
                  checked={publishConfirmed}
                  onChange={(event) => setPublishConfirmed(event.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-emerald-300 text-emerald-600"
                />
                <span>
                  <strong>I reviewed these drafts and approve publishing.</strong>{" "}
                  Products with stock will go live; zero-stock products will show
                  as out of stock. Prices and categories are not changed by this
                  step.
                </span>
              </label>

              <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setPublishOpen(false)}
                  className={adminButtonSecondary}
                >
                  Not yet
                </button>
                <button
                  type="button"
                  onClick={handlePublish}
                  disabled={
                    !publishConfirmed ||
                    blockingCount > 0 ||
                    selectedRows.length === 0 ||
                    busy === "publish"
                  }
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busy === "publish" ? (
                    <Loader2
                      size={14}
                      className="animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <CheckCircle2 size={14} aria-hidden="true" />
                  )}
                  Publish {selectedRows.length} draft
                  {selectedRows.length === 1 ? "" : "s"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface-2/40 px-4 py-3 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <ArrowUpNarrowWide size={13} aria-hidden="true" />
          Inline edits and bulk changes never publish automatically. Stock
          updates are cautious around reserved and multi-source inventory.
        </span>
        <Link
          href="/admin/products"
          className="inline-flex items-center gap-1 font-bold text-brand-700 hover:underline dark:text-brand-300"
        >
          Full product management <ChevronRight size={12} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

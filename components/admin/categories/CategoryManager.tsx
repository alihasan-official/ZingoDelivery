"use client";

import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  EyeOff,
  FolderPlus,
  FolderTree,
  Image as ImageIcon,
  Layers,
  Loader2,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import {
  deleteCategory,
  reorderCategory,
  saveCategory,
  type CategorySaveInput,
} from "@/app/admin/categories/actions";
import ImageUploader from "@/components/admin/products/ImageUploader";
import {
  buildCategoryTree,
  categoryLineageIds,
  flattenCategories,
  nextSiblingSortOrder,
  type CategoryNode,
} from "@/lib/catalog/categories";
import {
  adminButton,
  adminButtonDanger,
  adminButtonSecondary,
  adminCard,
  adminInput,
  adminLabel,
} from "@/lib/ui/admin";
import { formatNumber } from "@/lib/utils/format";
import type { CategoryRow } from "@/types/database";

type Feedback = { error: string | null; success: string | null };

type EditorState =
  | { mode: "create"; parentId: string | null }
  | { mode: "edit"; category: CategoryRow };

function countDirect(
  productCounts: Record<string, number>,
  categoryId: string,
): number {
  return productCounts[categoryId] ?? 0;
}

function countTree(
  node: CategoryNode,
  productCounts: Record<string, number>,
): number {
  return (
    countDirect(productCounts, node.id) +
    node.children.reduce(
      (sum, child) => sum + countTree(child, productCounts),
      0,
    )
  );
}

function filterTree(nodes: CategoryNode[], needle: string): CategoryNode[] {
  if (!needle) {
    return nodes;
  }

  const result: CategoryNode[] = [];
  for (const node of nodes) {
    const selfMatch =
      node.name.toLowerCase().includes(needle) ||
      (node.description ?? "").toLowerCase().includes(needle) ||
      node.slug.toLowerCase().includes(needle);
    const children = filterTree(node.children, needle);
    if (selfMatch) {
      result.push(node);
    } else if (children.length > 0) {
      result.push({ ...node, children });
    }
  }
  return result;
}

function IconButton({
  label,
  onClick,
  disabled,
  children,
  danger = false,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border text-muted transition disabled:cursor-not-allowed disabled:opacity-40 ${
        danger
          ? "border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:text-red-300 dark:hover:bg-red-950/40"
          : "border-line bg-surface hover:bg-surface-2 hover:text-content"
      }`}
    >
      {children}
    </button>
  );
}

function CategoryEditor({
  state,
  categories,
  productCounts,
  onClose,
  onSaved,
}: {
  state: EditorState;
  categories: CategoryRow[];
  productCounts: Record<string, number>;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const router = useRouter();
  const editing = state.mode === "edit" ? state.category : null;
  const flat = useMemo(() => flattenCategories(categories), [categories]);
  const blockedParents = useMemo(
    () =>
      new Set(
        editing ? categoryLineageIds(categories, editing.id) : [],
      ),
    [categories, editing],
  );

  const [name, setName] = useState(editing?.name ?? "");
  const [parentId, setParentId] = useState(
    editing?.parent_id ?? (state.mode === "create" ? state.parentId : "") ?? "",
  );
  const [description, setDescription] = useState(
    editing?.description ?? "",
  );
  const [imageUrl, setImageUrl] = useState(editing?.image_url ?? "");
  const [isActive, setIsActive] = useState(editing?.is_active ?? true);
  const [isFeatured, setIsFeatured] = useState(
    editing?.is_featured ?? false,
  );
  const [sortOrder, setSortOrder] = useState(
    editing?.sort_order ??
      nextSiblingSortOrder(
        categories,
        state.mode === "create" ? (state.parentId ?? null) : null,
      ),
  );
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const parentOptions = flat.filter(
    (entry) =>
      !blockedParents.has(entry.category.id) || entry.category.id === parentId,
  );
  const directProducts = editing
    ? countDirect(productCounts, editing.id)
    : 0;
  const descendantProducts = editing
    ? categoryLineageIds(categories, editing.id).reduce(
        (sum, categoryId) => sum + countDirect(productCounts, categoryId),
        0,
      )
    : 0;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (name.trim().length < 2) {
      setError("Category name must be at least 2 characters.");
      return;
    }

    setIsSaving(true);
    const input: CategorySaveInput = {
      id: editing?.id,
      name,
      parentId: parentId || null,
      description,
      imageUrl,
      isActive,
      isFeatured,
      sortOrder: Number(sortOrder) || 0,
    };

    try {
      const result = await saveCategory(input);
      if (result.error) {
        setError(result.error);
        return;
      }
      router.refresh();
      onSaved(editing ? "Category updated." : "Category created.");
      onClose();
    } catch {
      setError("Could not save the category. Check your connection and retry.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete() {
    if (!editing) {
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      const result = await deleteCategory(editing.id);
      if (result.error) {
        setError(result.error);
        return;
      }
      router.refresh();
      onSaved(`Deleted “${editing.name}”.`);
      onClose();
    } catch {
      setError("Could not delete the category. Try again.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-sm sm:items-center sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="category-editor-title"
        className="max-h-[94dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-line bg-surface shadow-2xl sm:rounded-3xl"
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line bg-surface/95 px-5 py-4 backdrop-blur">
          <div className="min-w-0">
            <p className="text-[11px] font-black uppercase tracking-[0.18em] text-brand-700 dark:text-brand-300">
              Category management
            </p>
            <h2
              id="category-editor-title"
              className="mt-0.5 truncate text-lg font-black text-content"
            >
              {editing ? `Edit “${editing.name}”` : "New category"}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close category editor"
            onClick={onClose}
            className="rounded-lg p-2 text-muted transition hover:bg-surface-2 hover:text-content"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-5">
          <section className="space-y-3">
            <div>
              <label htmlFor="category-name" className={adminLabel}>
                Name
              </label>
              <input
                id="category-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                maxLength={60}
                placeholder="e.g. Cold drinks"
                className={adminInput}
                autoFocus
              />
            </div>

            <div>
              <label htmlFor="category-parent" className={adminLabel}>
                Parent category
              </label>
              <select
                id="category-parent"
                value={parentId}
                onChange={(event) => setParentId(event.target.value)}
                className={adminInput}
              >
                <option value="">Top-level category</option>
                {parentOptions.map(({ category, pathLabel, depth }) => (
                  <option key={category.id} value={category.id}>
                    {"— ".repeat(depth)}
                    {pathLabel}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-muted">
                Categories can nest as deep as you need. A category can never
                become its own ancestor.
              </p>
            </div>

            <div>
              <label htmlFor="category-description" className={adminLabel}>
                Description
              </label>
              <textarea
                id="category-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                rows={3}
                maxLength={1000}
                placeholder="Short customer-facing description for this aisle."
                className={adminInput}
              />
              <p className="mt-1 text-right text-[11px] text-subtle">
                {description.length}/1000
              </p>
            </div>
          </section>

          <section>
            <ImageUploader
              value={imageUrl}
              onChange={setImageUrl}
              onUploadingChange={setIsUploading}
              label="Category image"
              previewAlt="Category preview"
              inputId="category-image"
              pathPrefix="categories"
              helpText="Category images appear on storefront tiles and navigation. Resized to max 800px WebP."
            />
          </section>

          <section className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="category-sort" className={adminLabel}>
                Display order
              </label>
              <input
                id="category-sort"
                type="number"
                min={0}
                max={1_000_000}
                step={1}
                value={sortOrder}
                onChange={(event) =>
                  setSortOrder(Number(event.target.value) || 0)
                }
                className={adminInput}
              />
              <p className="mt-1 text-xs text-muted">
                Lower numbers appear first among siblings.
              </p>
            </div>

            <div className="space-y-2 rounded-xl border border-line bg-surface-2/60 p-3">
              <label className="flex cursor-pointer items-start gap-2 text-sm font-semibold text-content">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(event) => setIsActive(event.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-line text-brand-600"
                />
                <span>
                  Visible on storefront
                  <span className="block text-xs font-normal text-muted">
                    Hidden categories are removed along with their children.
                  </span>
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2 text-sm font-semibold text-content">
                <input
                  type="checkbox"
                  checked={isFeatured}
                  onChange={(event) => setIsFeatured(event.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-line text-brand-600"
                />
                <span>
                  Featured aisle
                  <span className="block text-xs font-normal text-muted">
                    Featured categories can appear in the homepage spotlight.
                  </span>
                </span>
              </label>
            </div>
          </section>

          {editing && (
            <p className="rounded-xl border border-line bg-surface-2/60 px-3 py-2 text-xs text-muted">
              {formatNumber(directProducts)} product
              {directProducts === 1 ? "" : "s"} directly in this category.
              {descendantProducts > directProducts
                ? ` ${formatNumber(descendantProducts)} including all subcategories.`
                : ""}
            </p>
          )}

          {error && (
            <p role="alert" className="alert alert-error">
              {error}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              {editing &&
                (confirmDelete ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDelete}
                      disabled={isSaving}
                      className={adminButtonDanger}
                    >
                      {isSaving ? (
                        <Loader2
                          size={15}
                          className="animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <Trash2 size={15} aria-hidden="true" />
                      )}
                      Delete permanently
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="text-xs font-semibold text-muted underline-offset-2 hover:underline"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-red-600 hover:text-red-700 dark:text-red-300"
                  >
                    <Trash2 size={15} aria-hidden="true" />
                    Delete category
                  </button>
                ))}
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className={adminButtonSecondary}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving || isUploading}
                className={adminButton}
              >
                {(isSaving || isUploading) && (
                  <Loader2
                    size={15}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                )}
                {isUploading
                  ? "Uploading image…"
                  : isSaving
                    ? "Saving…"
                    : editing
                      ? "Save changes"
                      : "Create category"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function CategoryManager({
  categories,
  productCounts,
  loadError,
}: {
  categories: CategoryRow[];
  productCounts: Record<string, number>;
  loadError?: string | null;
}) {
  const router = useRouter();
  const tree = useMemo(() => buildCategoryTree(categories), [categories]);
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set(categories.map((category) => category.id)),
  );
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [feedback, setFeedback] = useState<Feedback>({
    error: null,
    success: null,
  });
  const [busyId, setBusyId] = useState<string | null>(null);

  const needle = search.trim().toLowerCase();
  const visibleTree = useMemo(
    () => filterTree(tree, needle),
    [tree, needle],
  );

  const totalProducts = useMemo(
    () => tree.reduce((sum, node) => sum + countTree(node, productCounts), 0),
    [tree, productCounts],
  );

  const featuredCount = categories.filter(
    (category) => category.is_featured,
  ).length;
  const hiddenCount = categories.filter(
    (category) => !category.is_active,
  ).length;

  function toggleExpanded(id: string) {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  async function handleMove(id: string, direction: "up" | "down") {
    setFeedback({ error: null, success: null });
    setBusyId(id);
    try {
      const result = await reorderCategory(id, direction);
      if (result.error) {
        setFeedback({ error: result.error, success: null });
        return;
      }
      router.refresh();
    } catch {
      setFeedback({
        error: "Could not reorder categories. Try again.",
        success: null,
      });
    } finally {
      setBusyId(null);
    }
  }

  function renderRow(node: CategoryNode): ReactNode {
    const hasChildren = node.children.length > 0;
    const isExpanded = expanded.has(node.id) || needle.length > 0;
    const total = countTree(node, productCounts);
    const direct = countDirect(productCounts, node.id);
    const busy = busyId === node.id;

    return (
      <li key={node.id}>
        <div
          className={`group flex items-start gap-2 border-b border-line/70 px-2 py-2.5 transition last:border-b-0 hover:bg-surface-2/60 sm:px-3 ${
            busy ? "opacity-60" : ""
          }`}
          style={{
            paddingLeft: `${Math.min(node.depth, 8) * 16 + 8}px`,
          }}
        >
          <button
            type="button"
            onClick={() => hasChildren && toggleExpanded(node.id)}
            aria-label={
              hasChildren
                ? isExpanded
                  ? `Collapse ${node.name}`
                  : `Expand ${node.name}`
                : undefined
            }
            aria-expanded={hasChildren ? isExpanded : undefined}
            disabled={!hasChildren}
            className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
              hasChildren
                ? "text-muted hover:bg-surface-2 hover:text-content"
                : "text-transparent"
            }`}
          >
            {hasChildren ? (
              isExpanded ? (
                <ChevronDown size={15} aria-hidden="true" />
              ) : (
                <ChevronRight size={15} aria-hidden="true" />
              )
            ) : (
              <span className="h-1.5 w-1.5 rounded-full bg-line" />
            )}
          </button>

          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-surface-2">
            {node.image_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={node.image_url}
                alt=""
                className="h-full w-full object-cover"
                loading="lazy"
              />
            ) : (
              <ImageIcon
                size={14}
                className="text-subtle"
                aria-hidden="true"
              />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="truncate text-sm font-bold text-content">
                {node.name}
              </p>
              {node.is_featured && (
                <span
                  title="Featured category"
                  className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-700 ring-1 ring-inset ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-900"
                >
                  <Star size={9} aria-hidden="true" />
                  Featured
                </span>
              )}
              {!node.is_active && (
                <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-muted ring-1 ring-inset ring-line">
                  <EyeOff size={9} aria-hidden="true" />
                  Hidden
                </span>
              )}
              {hasChildren && (
                <span className="rounded-full bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                  {node.children.length} sub
                </span>
              )}
            </div>
            <p className="mt-0.5 line-clamp-1 text-[11px] text-subtle">
              {total > 0
                ? `${formatNumber(total)} product${total === 1 ? "" : "s"}`
                : "No products yet"}
              {total > direct && direct > 0
                ? ` · ${formatNumber(direct)} direct`
                : ""}
              {node.description ? ` · ${node.description}` : ""}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <IconButton
              label={`Add subcategory under ${node.name}`}
              onClick={() =>
                setEditor({ mode: "create", parentId: node.id })
              }
            >
              <FolderPlus size={14} aria-hidden="true" />
            </IconButton>
            <IconButton
              label={`Edit ${node.name}`}
              onClick={() => setEditor({ mode: "edit", category: node })}
            >
              <Pencil size={14} aria-hidden="true" />
            </IconButton>
            <div className="hidden items-center gap-1 sm:flex">
              <IconButton
                label={`Move ${node.name} up`}
                onClick={() => handleMove(node.id, "up")}
                disabled={busy}
              >
                {busy ? (
                  <Loader2
                    size={14}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <ArrowUp size={14} aria-hidden="true" />
                )}
              </IconButton>
              <IconButton
                label={`Move ${node.name} down`}
                onClick={() => handleMove(node.id, "down")}
                disabled={busy}
              >
                <ArrowDown size={14} aria-hidden="true" />
              </IconButton>
            </div>
          </div>
        </div>

        {hasChildren && isExpanded && (
          <ul>{node.children.map((child) => renderRow(child))}</ul>
        )}
      </li>
    );
  }

  return (
    <div className="space-y-4">
      {loadError && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100"
        >
          <p className="font-bold">Category tools are waiting for migration 041.</p>
          <p className="mt-1 text-xs leading-relaxed">
            Apply <code>supabase/migrations/041_catalog_management.sql</code> to
            enable nested categories, images, featured flags and storefront
            controls. Details: {loadError}
          </p>
        </div>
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

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className={`${adminCard} p-3`}>
          <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-muted">
            <Layers size={12} aria-hidden="true" /> Categories
          </p>
          <p className="text-xl font-black text-content">
            {formatNumber(categories.length)}
          </p>
        </div>
        <div className={`${adminCard} p-3`}>
          <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-muted">
            <FolderTree size={12} aria-hidden="true" /> Top-level
          </p>
          <p className="text-xl font-black text-content">
            {formatNumber(tree.length)}
          </p>
        </div>
        <div className={`${adminCard} p-3`}>
          <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-muted">
            <Star size={12} aria-hidden="true" /> Featured
          </p>
          <p className="text-xl font-black text-amber-700">
            {formatNumber(featuredCount)}
          </p>
        </div>
        <div className={`${adminCard} p-3`}>
          <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-muted">
            <EyeOff size={12} aria-hidden="true" /> Hidden
          </p>
          <p className="text-xl font-black text-content">
            {formatNumber(hiddenCount)}
          </p>
          <p className="text-[11px] text-muted">
            {formatNumber(totalProducts)} products in tree
          </p>
        </div>
      </div>

      <div className={`${adminCard} overflow-hidden`}>
        <div className="flex flex-col gap-3 border-b border-line p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative min-w-0 flex-1 sm:max-w-sm">
            <Search
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
              aria-hidden="true"
            />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search categories, descriptions or slugs…"
              aria-label="Search categories"
              className={`${adminInput} pl-9`}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear category search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-subtle hover:text-content"
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setExpanded(new Set(categories.map((category) => category.id)))
              }
              className={adminButtonSecondary}
            >
              Expand all
            </button>
            <button
              type="button"
              onClick={() => setExpanded(new Set())}
              className={adminButtonSecondary}
            >
              Collapse
            </button>
            <button
              type="button"
              onClick={() => setEditor({ mode: "create", parentId: null })}
              className={adminButton}
            >
              <Plus size={15} aria-hidden="true" />
              Add category
            </button>
          </div>
        </div>

        {visibleTree.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <FolderTree
              size={30}
              className="mx-auto text-subtle"
              aria-hidden="true"
            />
            <p className="mt-3 text-sm font-bold text-content">
              {needle ? "No matching categories" : "No categories yet"}
            </p>
            <p className="mt-1 text-xs text-muted">
              {needle
                ? "Try a shorter search, or clear the filter."
                : "Create your first top-level category, then nest subcategories under it."}
            </p>
            <button
              type="button"
              onClick={() => setEditor({ mode: "create", parentId: null })}
              className={`${adminButton} mt-4`}
            >
              <Plus size={15} aria-hidden="true" />
              Add category
            </button>
          </div>
        ) : (
          <ul aria-label="Category tree">
            {visibleTree.map((node) => renderRow(node))}
          </ul>
        )}
      </div>

      <p className="text-xs leading-relaxed text-subtle">
        Deleting a category is blocked while it still has subcategories or
        products. Use the pencil to move a category to a different parent; the
        server checks the whole ancestor chain before saving.
      </p>

      {editor && (
        <CategoryEditor
          key={
            editor.mode === "edit"
              ? editor.category.id
              : `new-${editor.parentId ?? "root"}`
          }
          state={editor}
          categories={categories}
          productCounts={productCounts}
          onClose={() => setEditor(null)}
          onSaved={(message) =>
            setFeedback({ error: null, success: message })
          }
        />
      )}
    </div>
  );
}

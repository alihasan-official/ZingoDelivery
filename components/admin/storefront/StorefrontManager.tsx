"use client";

import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  CheckCircle2,
  EyeOff,
  Image as ImageIcon,
  LayoutTemplate,
  Link2,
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
  deleteStorefrontBanner,
  deleteStorefrontSection,
  reorderStorefrontBanner,
  reorderStorefrontSection,
  saveStorefrontBanner,
  saveStorefrontSection,
  setCategoryFeatured,
  type BannerInput,
  type SectionInput,
} from "@/app/admin/storefront/actions";
import ImageUploader from "@/components/admin/products/ImageUploader";
import { flattenCategories } from "@/lib/catalog/categories";
import {
  adminButton,
  adminButtonDanger,
  adminButtonSecondary,
  adminCard,
  adminInput,
  adminLabel,
} from "@/lib/ui/admin";
import { formatDhakaDateTime, formatNumber } from "@/lib/utils/format";
import type {
  CategoryRow,
  StorefrontBannerRow,
  StorefrontSectionRow,
  StorefrontSectionType,
} from "@/types/database";

type Feedback = { error: string | null; success: string | null };

type BannerEditor =
  | { mode: "create" }
  | { mode: "edit"; banner: StorefrontBannerRow };

type SectionEditor =
  | { mode: "create" }
  | { mode: "edit"; section: StorefrontSectionRow };

const SECTION_TYPE_LABELS: Record<StorefrontSectionType, string> = {
  banner_carousel: "Promo banner carousel",
  featured_categories: "Featured category spotlight",
  category_grid: "Shop-by-category grid",
  product_rail: "Product catalog / popular rail",
};

const SECTION_TYPE_HINTS: Record<StorefrontSectionType, string> = {
  banner_carousel: "Shows active promo banners. Hidden automatically when none are configured.",
  featured_categories: "Large image cards for categories marked as featured.",
  category_grid: "The live, nested category tile grid.",
  product_rail: "Places the product catalog at this point in the homepage order.",
};

function nextOrder(rows: Array<{ sort_order: number }>): number {
  return rows.reduce((max, row) => Math.max(max, row.sort_order), 0) + 10;
}

function isoToLocalInput(iso: string | null): string {
  if (!iso) {
    return "";
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

function localInputToIso(value: string): string {
  if (!value) {
    return "";
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

function Modal({
  title,
  eyebrow,
  onClose,
  children,
}: {
  title: string;
  eyebrow: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-[95] flex items-end justify-center bg-slate-950/55 backdrop-blur-sm sm:items-center sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[94dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-line bg-surface shadow-2xl sm:rounded-3xl"
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line bg-surface/95 px-5 py-4 backdrop-blur">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[0.18em] text-brand-700 dark:text-brand-300">
              {eyebrow}
            </p>
            <h2 className="mt-0.5 text-lg font-black text-content">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close editor"
            className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-content"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function BannerForm({
  state,
  nextSort,
  onClose,
  onSaved,
}: {
  state: BannerEditor;
  nextSort: number;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const router = useRouter();
  const banner = state.mode === "edit" ? state.banner : null;
  const [title, setTitle] = useState(banner?.title ?? "");
  const [subtitle, setSubtitle] = useState(banner?.subtitle ?? "");
  const [ctaLabel, setCtaLabel] = useState(banner?.cta_label ?? "");
  const [imageUrl, setImageUrl] = useState(banner?.image_url ?? "");
  const [linkUrl, setLinkUrl] = useState(banner?.link_url ?? "");
  const [sortOrder, setSortOrder] = useState(
    banner?.sort_order ?? nextSort,
  );
  const [isActive, setIsActive] = useState(banner?.is_active ?? true);
  const [startsAt, setStartsAt] = useState(
    isoToLocalInput(banner?.starts_at ?? null),
  );
  const [endsAt, setEndsAt] = useState(
    isoToLocalInput(banner?.ends_at ?? null),
  );
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    const input: BannerInput = {
      id: banner?.id,
      title,
      subtitle,
      ctaLabel,
      imageUrl,
      linkUrl,
      sortOrder,
      isActive,
      startsAt: localInputToIso(startsAt),
      endsAt: localInputToIso(endsAt),
    };
    try {
      const result = await saveStorefrontBanner(input);
      if (result.error) {
        setError(result.error);
        return;
      }
      router.refresh();
      onSaved(result.success ?? "Banner saved.");
      onClose();
    } catch {
      setError("Could not save the banner. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      eyebrow="Storefront management"
      title={banner ? "Edit promo banner" : "New promo banner"}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4 p-5">
        <div>
          <label htmlFor="banner-title" className={adminLabel}>
            Title
          </label>
          <input
            id="banner-title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={120}
            required
            className={adminInput}
            placeholder="Weekend fresh market"
          />
        </div>

        <div>
          <label htmlFor="banner-subtitle" className={adminLabel}>
            Subtitle
          </label>
          <input
            id="banner-subtitle"
            value={subtitle}
            onChange={(event) => setSubtitle(event.target.value)}
            maxLength={240}
            className={adminInput}
            placeholder="Short supporting line"
          />
        </div>

        <ImageUploader
          value={imageUrl}
          onChange={setImageUrl}
          onUploadingChange={setUploading}
          label="Banner image (required)"
          previewAlt="Banner preview"
          inputId="banner-image"
          pathPrefix="storefront"
          maxDimension={1600}
          helpText="Wide images work best. Resized to max 1600px WebP, so keep the main subject centred."
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="banner-cta" className={adminLabel}>
              Button label
            </label>
            <input
              id="banner-cta"
              value={ctaLabel}
              onChange={(event) => setCtaLabel(event.target.value)}
              maxLength={40}
              className={adminInput}
              placeholder="Shop the sale"
            />
          </div>
          <div>
            <label htmlFor="banner-link" className={adminLabel}>
              Link
            </label>
            <div className="relative">
              <Link2
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
                aria-hidden="true"
              />
              <input
                id="banner-link"
                value={linkUrl}
                onChange={(event) => setLinkUrl(event.target.value)}
                maxLength={500}
                className={`${adminInput} pl-9`}
                placeholder="/?category=fresh-vegetables"
              />
            </div>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="banner-start" className={adminLabel}>
              Starts
            </label>
            <input
              id="banner-start"
              type="datetime-local"
              value={startsAt}
              onChange={(event) => setStartsAt(event.target.value)}
              className={adminInput}
            />
          </div>
          <div>
            <label htmlFor="banner-end" className={adminLabel}>
              Ends
            </label>
            <input
              id="banner-end"
              type="datetime-local"
              value={endsAt}
              onChange={(event) => setEndsAt(event.target.value)}
              className={adminInput}
            />
          </div>
        </div>
        <p className="-mt-2 text-[11px] text-muted">
          Leave both dates blank for an always-on banner. Ending exactly at the
          end date hides it automatically.
        </p>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="banner-order" className={adminLabel}>
              Display order
            </label>
            <input
              id="banner-order"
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
          </div>
          <label className="flex cursor-pointer items-start gap-2 self-end rounded-xl border border-line bg-surface-2/60 p-3 text-sm font-semibold text-content">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(event) => setIsActive(event.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-line text-brand-600"
            />
            <span>
              Active banner
              <span className="block text-xs font-normal text-muted">
                Inactive banners stay configured but never show.
              </span>
            </span>
          </label>
        </div>

        {error && (
          <p role="alert" className="alert alert-error">
            {error}
          </p>
        )}

        <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            {banner && (
              <button
                type="button"
                onClick={async () => {
                  if (!window.confirm(`Delete the banner “${banner.title}”?`)) {
                    return;
                  }
                  setSaving(true);
                  const result = await deleteStorefrontBanner(banner.id);
                  setSaving(false);
                  if (result.error) {
                    setError(result.error);
                    return;
                  }
                  router.refresh();
                  onSaved(result.success ?? "Banner deleted.");
                  onClose();
                }}
                disabled={saving}
                className={adminButtonDanger}
              >
                <Trash2 size={14} aria-hidden="true" />
                Delete
              </button>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className={adminButtonSecondary}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploading}
              className={adminButton}
            >
              {(saving || uploading) && (
                <Loader2
                  size={14}
                  className="animate-spin"
                  aria-hidden="true"
                />
              )}
              {uploading
                ? "Uploading image…"
                : saving
                  ? "Saving…"
                  : banner
                    ? "Save banner"
                    : "Create banner"}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function SectionForm({
  state,
  nextSort,
  onClose,
  onSaved,
}: {
  state: SectionEditor;
  nextSort: number;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const router = useRouter();
  const section = state.mode === "edit" ? state.section : null;
  const [sectionKey, setSectionKey] = useState(section?.section_key ?? "");
  const [title, setTitle] = useState(section?.title ?? "");
  const [subtitle, setSubtitle] = useState(section?.subtitle ?? "");
  const [sectionType, setSectionType] = useState<StorefrontSectionType>(
    section?.section_type ?? "category_grid",
  );
  const [sortOrder, setSortOrder] = useState(section?.sort_order ?? nextSort);
  const [isActive, setIsActive] = useState(section?.is_active ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    const input: SectionInput = {
      id: section?.id,
      sectionKey,
      title,
      subtitle,
      sectionType,
      sortOrder,
      isActive,
    };
    try {
      const result = await saveStorefrontSection(input);
      if (result.error) {
        setError(result.error);
        return;
      }
      router.refresh();
      onSaved(result.success ?? "Section saved.");
      onClose();
    } catch {
      setError("Could not save this section. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      eyebrow="Storefront management"
      title={section ? "Edit homepage section" : "New homepage section"}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4 p-5">
        <div>
          <label htmlFor="section-type" className={adminLabel}>
            Section type
          </label>
          <select
            id="section-type"
            value={sectionType}
            onChange={(event) =>
              setSectionType(event.target.value as StorefrontSectionType)
            }
            className={adminInput}
          >
            {(
              Object.keys(SECTION_TYPE_LABELS) as StorefrontSectionType[]
            ).map((type) => (
              <option key={type} value={type}>
                {SECTION_TYPE_LABELS[type]}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-muted">
            {SECTION_TYPE_HINTS[sectionType]}
          </p>
        </div>

        <div>
          <label htmlFor="section-title" className={adminLabel}>
            Heading
          </label>
          <input
            id="section-title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={120}
            required
            className={adminInput}
            placeholder="Featured aisles"
          />
        </div>

        <div>
          <label htmlFor="section-subtitle" className={adminLabel}>
            Subtitle
          </label>
          <input
            id="section-subtitle"
            value={subtitle}
            onChange={(event) => setSubtitle(event.target.value)}
            maxLength={240}
            className={adminInput}
            placeholder="Optional supporting line"
          />
        </div>

        {!section && (
          <div>
            <label htmlFor="section-key" className={adminLabel}>
              Internal key (optional)
            </label>
            <input
              id="section-key"
              value={sectionKey}
              onChange={(event) => setSectionKey(event.target.value)}
              maxLength={80}
              className={adminInput}
              placeholder="auto-generated from the heading"
            />
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="section-order" className={adminLabel}>
              Display order
            </label>
            <input
              id="section-order"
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
          </div>
          <label className="flex cursor-pointer items-start gap-2 self-end rounded-xl border border-line bg-surface-2/60 p-3 text-sm font-semibold text-content">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(event) => setIsActive(event.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-line text-brand-600"
            />
            <span>
              Visible section
              <span className="block text-xs font-normal text-muted">
                Inactive sections stay saved but are skipped.
              </span>
            </span>
          </label>
        </div>

        {error && (
          <p role="alert" className="alert alert-error">
            {error}
          </p>
        )}

        <div className="flex justify-between gap-2 border-t border-line pt-4">
          <div>
            {section && (
              <button
                type="button"
                onClick={async () => {
                  if (
                    !window.confirm(
                      `Delete the section “${section.title}”? The homepage will reflow automatically.`,
                    )
                  ) {
                    return;
                  }
                  setSaving(true);
                  const result = await deleteStorefrontSection(section.id);
                  setSaving(false);
                  if (result.error) {
                    setError(result.error);
                    return;
                  }
                  router.refresh();
                  onSaved(result.success ?? "Section deleted.");
                  onClose();
                }}
                disabled={saving}
                className={adminButtonDanger}
              >
                <Trash2 size={14} aria-hidden="true" />
                Delete
              </button>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className={adminButtonSecondary}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className={adminButton}
            >
              {saving && (
                <Loader2
                  size={14}
                  className="animate-spin"
                  aria-hidden="true"
                />
              )}
              {saving ? "Saving…" : section ? "Save section" : "Create section"}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

export default function StorefrontManager({
  banners,
  sections,
  categories,
  setupError,
}: {
  banners: StorefrontBannerRow[];
  sections: StorefrontSectionRow[];
  categories: CategoryRow[];
  setupError: string | null;
}) {
  const router = useRouter();
  const flat = useMemo(() => flattenCategories(categories), [categories]);
  const [featured, setFeatured] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(
      categories.map((category) => [category.id, category.is_featured]),
    ),
  );
  const [featuredBusy, setFeaturedBusy] = useState<string | null>(null);
  const [categorySearch, setCategorySearch] = useState("");
  const [bannerEditor, setBannerEditor] = useState<BannerEditor | null>(null);
  const [sectionEditor, setSectionEditor] = useState<SectionEditor | null>(
    null,
  );
  const [feedback, setFeedback] = useState<Feedback>({
    error: null,
    success: null,
  });
  const [busy, setBusy] = useState<string | null>(null);

  const filteredCategories = flat.filter((entry) => {
    const needle = categorySearch.trim().toLowerCase();
    if (!needle) {
      return true;
    }
    return (
      entry.pathLabel.toLowerCase().includes(needle) ||
      entry.category.slug.toLowerCase().includes(needle)
    );
  });

  const featuredCount = Object.values(featured).filter(Boolean).length;

  async function toggleFeatured(categoryId: string, next: boolean) {
    setFeedback({ error: null, success: null });
    setFeaturedBusy(categoryId);
    try {
      const result = await setCategoryFeatured(categoryId, next);
      if (result.error) {
        setFeedback({ error: result.error, success: null });
        return;
      }
      setFeatured((previous) => ({ ...previous, [categoryId]: next }));
      setFeedback({ error: null, success: result.success });
      router.refresh();
    } catch {
      setFeedback({
        error: "Could not update the featured category.",
        success: null,
      });
    } finally {
      setFeaturedBusy(null);
    }
  }

  async function moveBanner(id: string, direction: "up" | "down") {
    setBusy(`banner-${id}`);
    try {
      const result = await reorderStorefrontBanner(id, direction);
      if (result.error) {
        setFeedback({ error: result.error, success: null });
        return;
      }
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  async function moveSection(id: string, direction: "up" | "down") {
    setBusy(`section-${id}`);
    try {
      const result = await reorderStorefrontSection(id, direction);
      if (result.error) {
        setFeedback({ error: result.error, success: null });
        return;
      }
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      {setupError && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100"
        >
          <p className="font-bold">
            Storefront controls need migration 041.
          </p>
          <p className="mt-1 text-xs leading-relaxed">
            Apply <code>supabase/migrations/041_catalog_management.sql</code> to
            enable banners, section ordering and featured categories. The
            storefront keeps its current fallback layout until then. Details:{" "}
            {setupError}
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
          <CheckCircle2 size={15} aria-hidden="true" />
          {feedback.success}
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className={`${adminCard} p-3`}>
          <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-muted">
            <LayoutTemplate size={12} aria-hidden="true" /> Sections
          </p>
          <p className="text-xl font-black text-content">
            {formatNumber(sections.length)}
          </p>
        </div>
        <div className={`${adminCard} p-3`}>
          <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-muted">
            <ImageIcon size={12} aria-hidden="true" /> Banners
          </p>
          <p className="text-xl font-black text-content">
            {formatNumber(banners.length)}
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
            {formatNumber(
              banners.filter((banner) => !banner.is_active).length +
                sections.filter((section) => !section.is_active).length,
            )}
          </p>
        </div>
      </div>

      <section className={`${adminCard} overflow-hidden`}>
        <div className="flex flex-col gap-2 border-b border-line p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-black text-content">
              <ImageIcon size={17} aria-hidden="true" />
              Promo banners
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Banners appear in the carousel section in their display order and
              only during their active window.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setBannerEditor({ mode: "create" })}
            className={adminButton}
          >
            <Plus size={15} aria-hidden="true" />
            Add banner
          </button>
        </div>

        {banners.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <ImageIcon
              size={26}
              className="mx-auto text-subtle"
              aria-hidden="true"
            />
            <p className="mt-2 text-sm font-bold text-content">
              No promo banners yet
            </p>
            <p className="mt-1 text-xs text-muted">
              Add a wide image, headline and optional link. The carousel stays
              hidden until a banner is active.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {banners.map((banner) => (
              <li
                key={banner.id}
                className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center"
              >
                <div className="flex h-16 w-full shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-surface-2 sm:w-28">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={banner.image_url}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="truncate text-sm font-bold text-content">
                      {banner.title}
                    </p>
                    {banner.is_active ? (
                      <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide text-emerald-700 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-900">
                        Active
                      </span>
                    ) : (
                      <span className="rounded-full bg-surface-2 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide text-muted ring-1 ring-inset ring-line">
                        Hidden
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 line-clamp-1 text-xs text-muted">
                    {banner.subtitle ?? "No subtitle"}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[11px] text-subtle">
                    <span className="inline-flex items-center gap-1">
                      <CalendarClock size={11} aria-hidden="true" />
                      {banner.starts_at || banner.ends_at
                        ? `${formatDhakaDateTime(banner.starts_at)} → ${formatDhakaDateTime(banner.ends_at)}`
                        : "Always on"}
                    </span>
                    <span>Order {banner.sort_order}</span>
                    {banner.link_url && (
                      <span className="inline-flex items-center gap-1 truncate">
                        <Link2 size={11} aria-hidden="true" />
                        {banner.link_url}
                      </span>
                    )}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => moveBanner(banner.id, "up")}
                    disabled={busy === `banner-${banner.id}`}
                    aria-label={`Move ${banner.title} up`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-muted hover:text-content disabled:opacity-40"
                  >
                    <ArrowUp size={13} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveBanner(banner.id, "down")}
                    disabled={busy === `banner-${banner.id}`}
                    aria-label={`Move ${banner.title} down`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-muted hover:text-content disabled:opacity-40"
                  >
                    <ArrowDown size={13} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setBannerEditor({ mode: "edit", banner })
                    }
                    className={adminButtonSecondary}
                  >
                    <Pencil size={13} aria-hidden="true" />
                    Edit
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={`${adminCard} overflow-hidden`}>
        <div className="flex flex-col gap-2 border-b border-line p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-black text-content">
              <LayoutTemplate size={17} aria-hidden="true" />
              Homepage sections
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Order the customer homepage. The product catalog section is a
              marker; sections around it render in this order.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSectionEditor({ mode: "create" })}
            className={adminButton}
          >
            <Plus size={15} aria-hidden="true" />
            Add section
          </button>
        </div>

        {sections.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <LayoutTemplate
              size={26}
              className="mx-auto text-subtle"
              aria-hidden="true"
            />
            <p className="mt-2 text-sm font-bold text-content">
              No sections configured
            </p>
            <p className="mt-1 text-xs text-muted">
              The storefront uses its safe default layout until a section is
              added.
            </p>
          </div>
        ) : (
          <ol className="divide-y divide-line">
            {sections.map((section, index) => (
              <li
                key={section.id}
                className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-black text-muted">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="truncate text-sm font-bold text-content">
                      {section.title}
                    </p>
                    {section.is_active ? (
                      <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide text-emerald-700 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-900">
                        Visible
                      </span>
                    ) : (
                      <span className="rounded-full bg-surface-2 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide text-muted ring-1 ring-inset ring-line">
                        Hidden
                      </span>
                    )}
                    {section.section_type === "product_rail" && (
                      <span className="rounded-full bg-brand-50 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide text-brand-700 ring-1 ring-inset ring-brand-200 dark:bg-brand-950/40 dark:text-brand-300 dark:ring-brand-900">
                        Catalog marker
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-muted">
                    {section.subtitle ?? SECTION_TYPE_LABELS[section.section_type]}
                  </p>
                  <p className="mt-0.5 text-[11px] text-subtle">
                    {SECTION_TYPE_LABELS[section.section_type]} · key{" "}
                    <code>{section.section_key}</code>
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => moveSection(section.id, "up")}
                    disabled={busy === `section-${section.id}`}
                    aria-label={`Move ${section.title} up`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-muted hover:text-content disabled:opacity-40"
                  >
                    <ArrowUp size={13} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveSection(section.id, "down")}
                    disabled={busy === `section-${section.id}`}
                    aria-label={`Move ${section.title} down`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-muted hover:text-content disabled:opacity-40"
                  >
                    <ArrowDown size={13} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSectionEditor({ mode: "edit", section })
                    }
                    className={adminButtonSecondary}
                  >
                    <Pencil size={13} aria-hidden="true" />
                    Edit
                  </button>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className={`${adminCard} overflow-hidden`}>
        <div className="flex flex-col gap-2 border-b border-line p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-black text-content">
              <Star size={17} aria-hidden="true" />
              Featured aisles
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Featured categories power the homepage spotlight, using their
              category image and nested path.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search
              size={13}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
              aria-hidden="true"
            />
            <input
              value={categorySearch}
              onChange={(event) => setCategorySearch(event.target.value)}
              placeholder="Search categories…"
              aria-label="Search categories to feature"
              className={`${adminInput} py-1.5 pl-8 text-xs`}
            />
          </div>
        </div>

        {filteredCategories.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <Star
              size={26}
              className="mx-auto text-subtle"
              aria-hidden="true"
            />
            <p className="mt-2 text-sm font-bold text-content">
              No matching categories
            </p>
          </div>
        ) : (
          <ul className="max-h-80 divide-y divide-line overflow-y-auto">
            {filteredCategories.map(({ category, pathLabel, depth }) => (
              <li
                key={category.id}
                className="flex items-center gap-3 px-3 py-2.5"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-surface-2">
                  {category.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={category.image_url}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <ImageIcon
                      size={13}
                      className="text-subtle"
                      aria-hidden="true"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p
                    className="truncate text-xs font-bold text-content"
                    style={{ paddingLeft: `${Math.min(depth, 6) * 8}px` }}
                  >
                    {pathLabel}
                  </p>
                  <p className="truncate text-[10px] text-subtle">
                    /{category.slug} ·{" "}
                    {category.is_active ? "visible" : "hidden category"}
                  </p>
                </div>
                <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-[11px] font-bold text-muted">
                  <input
                    type="checkbox"
                    checked={Boolean(featured[category.id])}
                    disabled={featuredBusy === category.id}
                    onChange={(event) =>
                      toggleFeatured(category.id, event.target.checked)
                    }
                    className="h-4 w-4 rounded border-line text-brand-600"
                  />
                  Featured
                </label>
              </li>
            ))}
          </ul>
        )}
        <div className="border-t border-line bg-surface-2/40 px-4 py-2 text-[11px] text-muted">
          Hidden categories can be featured, but they stay off the storefront
          until made visible in Category management.
        </div>
      </section>

      {bannerEditor && (
        <BannerForm
          state={bannerEditor}
          nextSort={nextOrder(banners)}
          onClose={() => setBannerEditor(null)}
          onSaved={(message) => setFeedback({ error: null, success: message })}
        />
      )}

      {sectionEditor && (
        <SectionForm
          state={sectionEditor}
          nextSort={nextOrder(sections)}
          onClose={() => setSectionEditor(null)}
          onSaved={(message) => setFeedback({ error: null, success: message })}
        />
      )}
    </div>
  );
}

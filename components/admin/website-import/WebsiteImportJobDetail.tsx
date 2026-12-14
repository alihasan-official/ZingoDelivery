"use client";

import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleSlash,
  ExternalLink,
  FolderTree,
  Image as ImageIcon,
  Loader2,
  Package,
  PencilLine,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useTransition,
  type ReactNode,
} from "react";

import {
  cancelWebsiteJob,
  deleteWebsiteJob,
  mapWebsiteCategory,
  retryFailedWebsiteProducts,
  setWebsiteProductSelection,
  startWebsiteImport,
} from "@/app/admin/catalogue/website-importer/actions";
import {
  isActiveWebsiteJob,
  type WebsiteImportJobView,
  type WebsiteImportSourceView,
} from "@/lib/website-import/adminTypes";
import {
  adminButton,
  adminButtonSecondary,
  adminCard,
  adminInput,
} from "@/lib/ui/admin";
import {
  formatDhakaDateTime,
  formatNumber,
} from "@/lib/utils/format";
import type {
  Json,
  WebsiteImportCategoryRow,
  WebsiteImportEventRow,
  WebsiteImportProductRow,
} from "@/types/database";

type Feedback = { error: string | null; success: string | null };

type CategoryOption = {
  id: string;
  name: string;
  depth: number;
  pathLabel: string;
};

const ACTIVE_STATUS_STYLES: Record<string, string> = {
  review:
    "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:ring-emerald-900",
  completed:
    "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:ring-emerald-900",
  failed:
    "bg-red-50 text-red-800 ring-red-200 dark:bg-red-950/40 dark:text-red-200 dark:ring-red-900",
  cancelled: "bg-surface-2 text-subtle ring-line",
  importing:
    "bg-indigo-50 text-indigo-800 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-200 dark:ring-indigo-900",
  queued:
    "bg-sky-50 text-sky-800 ring-sky-200 dark:bg-sky-950/40 dark:text-sky-200 dark:ring-sky-900",
  discovering:
    "bg-sky-50 text-sky-800 ring-sky-200 dark:bg-sky-950/40 dark:text-sky-200 dark:ring-sky-900",
  extracting:
    "bg-sky-50 text-sky-800 ring-sky-200 dark:bg-sky-950/40 dark:text-sky-200 dark:ring-sky-900",
};

const PRODUCT_STATUS_STYLES: Record<string, string> = {
  ready: "bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-950/40 dark:text-sky-200 dark:ring-sky-900",
  importing:
    "bg-indigo-50 text-indigo-700 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-200 dark:ring-indigo-900",
  imported:
    "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:ring-emerald-900",
  failed:
    "bg-red-50 text-red-700 ring-red-200 dark:bg-red-950/40 dark:text-red-200 dark:ring-red-900",
  skipped: "bg-surface-2 text-muted ring-line",
  missing: "bg-surface-2 text-muted ring-line",
};

const EVENT_STYLES: Record<string, string> = {
  info: "border-l-sky-400 bg-sky-50/50 dark:bg-sky-950/20",
  success:
    "border-l-emerald-400 bg-emerald-50/60 dark:bg-emerald-950/20",
  warn: "border-l-amber-400 bg-amber-50/60 dark:bg-amber-950/20",
  error: "border-l-red-400 bg-red-50/60 dark:bg-red-950/20",
};

const STATUS_OPTIONS = [
  ["all", "All products"],
  ["selected", "Selected"],
  ["unselected", "Not selected"],
  ["ready", "Ready to import"],
  ["imported", "Imported"],
  ["failed", "Failed"],
  ["skipped", "Skipped"],
] as const;

function JobBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wide ring-1 ring-inset ${
        ACTIVE_STATUS_STYLES[status] ?? "bg-surface-2 text-muted ring-line"
      }`}
    >
      {status.replaceAll("_", " ")}
    </span>
  );
}

function ProductBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wide ring-1 ring-inset ${
        PRODUCT_STATUS_STYLES[status] ?? "bg-surface-2 text-muted ring-line"
      }`}
    >
      {status}
    </span>
  );
}

function StatCard({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: "default" | "good" | "warn" | "bad";
}) {
  const color =
    tone === "good"
      ? "text-emerald-700 dark:text-emerald-300"
      : tone === "warn"
        ? "text-amber-700 dark:text-amber-300"
        : tone === "bad"
          ? "text-red-600 dark:text-red-300"
          : "text-content";

  return (
    <div className={`${adminCard} p-3`}>
      <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
        {label}
      </p>
      <p className={`text-lg font-black ${color}`}>{value}</p>
      {hint && <p className="mt-0.5 text-[10px] text-subtle">{hint}</p>}
    </div>
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function imagePreview(value: Json): Array<{ url: string; alt: string | null }> {
  if (!Array.isArray(value)) {
    return [];
  }
  const images: Array<{ url: string; alt: string | null }> = [];
  for (const entry of value) {
    if (!isRecord(entry) || typeof entry.url !== "string" || !entry.url) {
      continue;
    }
    images.push({
      url: entry.url,
      alt: typeof entry.alt === "string" ? entry.alt : null,
    });
    if (images.length >= 6) {
      break;
    }
  }
  return images;
}

function jsonArrayLength(value: Json): number {
  return Array.isArray(value) ? value.length : 0;
}

function previewUrl(url: string): string {
  return `/api/admin/website-imports/image?url=${encodeURIComponent(url)}`;
}

function formatSourcePrice(product: WebsiteImportProductRow): string {
  const currency = product.currency || "BDT";
  return `${currency} ${formatNumber(product.price)}`;
}

function LiveRunner({
  job,
  onFinished,
}: {
  job: WebsiteImportJobView;
  onFinished: () => void;
}) {
  const [snapshot, setSnapshot] = useState<WebsiteImportJobView>(job);
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [runId, setRunId] = useState(0);

  useEffect(() => {
    if (!isActiveWebsiteJob(job)) {
      return;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let finished = false;

    async function run() {
      setWaiting(false);
      try {
        const response = await fetch(
          `/api/admin/website-imports/${job.id}/run`,
          { method: "POST" },
        );
        const payload = (await response.json()) as {
          error?: string | null;
          claimed?: boolean;
          job?: WebsiteImportJobView | null;
        };
        if (cancelled) {
          return;
        }

        const nextJob = payload.job ?? null;
        if (nextJob) {
          setSnapshot(nextJob);
        }

        if (payload.error) {
          setError(payload.error);
        } else {
          setError(null);
        }

        if (nextJob && !isActiveWebsiteJob(nextJob)) {
          finished = true;
          onFinished();
          return;
        }

        if (!nextJob) {
          if (!response.ok || payload.claimed === false) {
            setError(payload.error ?? "The background worker could not run.");
            return;
          }
          // The job may have been claimed by another worker; keep polling the
          // same job instead of dropping the live view.
        }

        if (payload.claimed === false) {
          setWaiting(true);
          timer = setTimeout(run, 2000);
          return;
        }

        timer = setTimeout(run, 450);
      } catch {
        if (!cancelled && !finished) {
          setError(
            "The background connection dropped. Progress is saved; press “Resume background pass”.",
          );
        }
      }
    }

    run();

    return () => {
      cancelled = true;
      if (timer) {
        clearTimeout(timer);
      }
    };
  }, [job, runId, onFinished]);

  const active = isActiveWebsiteJob(snapshot);

  return (
    <div className={`${adminCard} p-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-xs font-bold text-content">
          {active ? (
            <Loader2 size={15} className="animate-spin text-brand-600" aria-hidden="true" />
          ) : (
            <CheckCircle2 size={15} className="text-emerald-600" aria-hidden="true" />
          )}
          {snapshot.stage || snapshot.status}
        </p>
        <JobBadge status={snapshot.status} />
      </div>

      <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2">
        <div
          className={`h-full rounded-full transition-all ${
            snapshot.status === "failed"
              ? "bg-red-500"
              : "bg-brand-500"
          }`}
          style={{ width: `${Math.max(2, snapshot.progress)}%` }}
        />
      </div>
      <p className="mt-1 text-right text-[10px] font-bold text-muted">
        {snapshot.progress}%
      </p>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {job.job_type === "import" ? (
          <>
            <StatCard
              label="Processed"
              value={`${formatNumber(snapshot.processed_products)} / ${formatNumber(snapshot.total_products)}`}
            />
            <StatCard label="Imported" value={formatNumber(snapshot.imported_products)} tone="good" />
            <StatCard label="Updated" value={formatNumber(snapshot.updated_products)} />
            <StatCard
              label="Failed"
              value={formatNumber(snapshot.failed_products)}
              tone={snapshot.failed_products > 0 ? "bad" : "default"}
            />
          </>
        ) : (
          <>
            <StatCard label="Pages fetched" value={formatNumber(snapshot.pages_fetched)} />
            <StatCard label="Categories" value={formatNumber(snapshot.categories_found)} />
            <StatCard label="Products" value={formatNumber(snapshot.products_found)} tone="good" />
            <StatCard label="Images" value={formatNumber(snapshot.images_found)} />
          </>
        )}
      </div>

      {waiting && (
        <p className="mt-3 rounded-xl border border-line bg-surface-2/60 p-2.5 text-[11px] font-semibold text-muted">
          Another worker is holding the job lease. Waiting for it to finish…
        </p>
      )}

      {error && (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100">
          <p className="flex items-start gap-2 font-semibold">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            {error}
          </p>
          {active && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setRunId((value) => value + 1);
              }}
              className={`${adminButtonSecondary} mt-2`}
            >
              <RefreshCw size={13} aria-hidden="true" />
              Resume background pass
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function CategoryMappingRow({
  category,
  options,
  onFeedback,
}: {
  category: WebsiteImportCategoryRow;
  options: CategoryOption[];
  onFeedback: (feedback: Feedback) => void;
}) {
  const router = useRouter();
  const [value, setValue] = useState(category.zingo_category_id ?? "");
  const [busy, setBusy] = useState(false);
  const [selecting, setSelecting] = useState(false);

  async function changeMapping(next: string) {
    const previous = value;
    setValue(next);
    setBusy(true);
    const result = await mapWebsiteCategory(category.id, next || null);
    setBusy(false);
    if (result.error) {
      setValue(previous);
      onFeedback({ error: result.error, success: null });
      return;
    }
    onFeedback({ error: null, success: result.success });
    router.refresh();
  }

  async function toggleSelection() {
    setSelecting(true);
    const result = await setWebsiteProductSelection({
      jobId: category.job_id,
      scope: "category",
      categoryId: category.id,
      selected: !category.selected,
    });
    setSelecting(false);
    if (result.error) {
      onFeedback({ error: result.error, success: null });
      return;
    }
    router.refresh();
  }

  return (
    <div
      className="flex items-start gap-2 border-t border-line py-2 first:border-t-0"
      style={{ paddingLeft: `${Math.min(category.depth, 6) * 14}px` }}
    >
      <input
        type="checkbox"
        checked={category.selected}
        disabled={selecting}
        onChange={toggleSelection}
        aria-label={`Select products in ${category.source_path}`}
        className="mt-1"
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate text-xs font-bold text-content">
            {category.name}
          </p>
          <span className="rounded-full bg-surface-2 px-1.5 py-0.5 text-[10px] font-bold text-muted">
            {formatNumber(category.product_count)} products
          </span>
          {selecting && (
            <Loader2 size={11} className="animate-spin text-muted" aria-hidden="true" />
          )}
        </div>
        <div className="mt-1 flex items-center gap-1.5">
          <select
            value={value}
            disabled={busy}
            onChange={(event) => changeMapping(event.target.value)}
            aria-label={`Map ${category.name} to a Zingo category`}
            className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 py-1 text-[11px] text-content"
          >
            <option value="">Auto-create under fallback / parent</option>
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.pathLabel}
              </option>
            ))}
          </select>
          {busy && (
            <Loader2 size={12} className="animate-spin text-muted" aria-hidden="true" />
          )}
        </div>
      </div>
    </div>
  );
}

function ProductCard({
  product,
  categoryLabel,
  onFeedback,
}: {
  product: WebsiteImportProductRow;
  categoryLabel: string;
  onFeedback: (feedback: Feedback) => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const images = imagePreview(product.images);

  async function toggle() {
    setBusy(true);
    const result = await setWebsiteProductSelection({
      jobId: product.job_id,
      scope: "product",
      productId: product.id,
      selected: !product.selected,
    });
    setBusy(false);
    if (result.error) {
      onFeedback({ error: result.error, success: null });
      return;
    }
    router.refresh();
  }

  return (
    <div className={`${adminCard} p-3`}>
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={product.selected}
          disabled={busy}
          onChange={toggle}
          aria-label={`Select ${product.name}`}
          className="mt-1"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row">
          <div className="flex shrink-0 gap-1">
            {images.slice(0, 3).map((image) => (
              <a
                key={image.url}
                href={image.url}
                target="_blank"
                rel="noreferrer"
                className="block h-16 w-16 overflow-hidden rounded-lg border border-line bg-surface-2"
                title={image.alt ?? product.name}
              >
                {/* Remote image goes through the admin-only, SSRF-safe proxy. */}
                <img
                  src={previewUrl(image.url)}
                  alt={image.alt ?? product.name}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              </a>
            ))}
            {images.length === 0 && (
              <span className="flex h-16 w-16 items-center justify-center rounded-lg border border-line bg-surface-2 text-muted">
                <ImageIcon size={18} aria-hidden="true" />
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-bold text-content">{product.name}</p>
                <p className="mt-0.5 text-[11px] text-muted">
                  {categoryLabel || "Uncategorised"} ·{" "}
                  {product.brand || "No brand"}
                  {product.sku ? ` · SKU ${product.sku}` : ""}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <ProductBadge status={product.status} />
                <span className="text-sm font-black text-content">
                  {formatSourcePrice(product)}
                </span>
              </div>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] text-muted">
              <span>{formatNumber(images.length)} images found</span>
              <span>·</span>
              <span>{formatNumber(jsonArrayLength(product.variations))} variations</span>
              <span>·</span>
              <span>{formatNumber(jsonArrayLength(product.attributes))} attributes</span>
              {product.availability && (
                <>
                  <span>·</span>
                  <span>{product.availability.replaceAll("_", " ")}</span>
                </>
              )}
              {product.compare_at_price !== null &&
                product.compare_at_price > product.price && (
                  <>
                    <span>·</span>
                    <span className="line-through">
                      {product.currency} {formatNumber(product.compare_at_price)}
                    </span>
                  </>
                )}
            </div>

            {product.tags.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {product.tags.slice(0, 6).map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full bg-surface-2 px-1.5 py-0.5 text-[10px] text-muted"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}

            {product.error && (
              <p className="mt-2 rounded-lg border border-red-200 bg-red-50 p-2 text-[11px] font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
                {product.error}
              </p>
            )}

            <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px]">
              <a
                href={product.source_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-brand-600 hover:underline"
              >
                Source page
                <ExternalLink size={11} aria-hidden="true" />
              </a>
              {product.imported_product_id && (
                <Link
                  href={`/admin/products/${product.imported_product_id}`}
                  className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline dark:text-emerald-300"
                >
                  Open imported product
                  <ArrowRight size={11} aria-hidden="true" />
                </Link>
              )}
              {busy && (
                <span className="inline-flex items-center gap-1 text-muted">
                  <Loader2 size={11} className="animate-spin" aria-hidden="true" />
                  Saving selection…
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function EventsPanel({ events }: { events: WebsiteImportEventRow[] }) {
  if (events.length === 0) {
    return (
      <div className={`${adminCard} p-4 text-xs text-muted`}>
        No background events yet.
      </div>
    );
  }

  return (
    <div className={`${adminCard} max-h-80 overflow-y-auto p-3`}>
      <ol className="space-y-1.5">
        {events.map((event) => (
          <li
            key={event.id}
            className={`rounded-r-lg border-l-2 px-2.5 py-1.5 text-[11px] text-content ${
              EVENT_STYLES[event.level] ?? EVENT_STYLES.info
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 break-words">{event.message}</span>
              <span className="shrink-0 text-[10px] text-subtle">
                {formatDhakaDateTime(event.created_at)}
              </span>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function JobHistoryMini({ jobs }: { jobs: WebsiteImportJobView[] }) {
  if (jobs.length === 0) {
    return null;
  }
  return (
    <div className={`${adminCard} p-3`}>
      <p className="mb-2 text-[11px] font-black uppercase tracking-wide text-muted">
        Import jobs from this scan
      </p>
      <ul className="space-y-1.5">
        {jobs.map((job) => (
          <li key={job.id} className="flex items-center justify-between gap-2">
            <Link
              href={`/admin/catalogue/website-importer/${job.id}`}
              className="min-w-0 truncate text-xs font-semibold text-brand-600 hover:underline"
            >
              {job.stage || job.summary || "Import job"}
            </Link>
            <span className="flex shrink-0 items-center gap-1.5">
              <JobBadge status={job.status} />
              <span className="text-[10px] text-subtle">
                {formatDhakaDateTime(job.created_at)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function WebsiteImportJobDetail({
  job,
  source,
  events,
  categories,
  products,
  productCount,
  productPage,
  productPageSize,
  productFilters,
  selectedCount,
  readyCount,
  failedCount,
  importedCount,
  childJobs,
  parentJob,
  categoryOptions,
  credentialsConfigured,
}: {
  job: WebsiteImportJobView;
  source: WebsiteImportSourceView;
  events: WebsiteImportEventRow[];
  categories: WebsiteImportCategoryRow[];
  products: WebsiteImportProductRow[];
  productCount: number;
  productPage: number;
  productPageSize: number;
  productFilters: { status: string; q: string; category: string };
  selectedCount: number;
  readyCount: number;
  failedCount: number;
  importedCount: number;
  childJobs: WebsiteImportJobView[];
  parentJob: WebsiteImportJobView | null;
  categoryOptions: CategoryOption[];
  credentialsConfigured: boolean;
}) {
  const router = useRouter();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [importing, startImporting] = useTransition();
  const [selectingAll, startSelectingAll] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const active = isActiveWebsiteJob(job);
  const isScan = job.job_type === "scan";
  const isImport = job.job_type === "import";

  const categoriesById = useMemo(
    () => new Map(categories.map((category) => [category.id, category])),
    [categories],
  );

  const totalPages = Math.max(1, Math.ceil(productCount / productPageSize));
  const pageLinks = useMemo(() => {
    function href(page: number): string {
      const params = new URLSearchParams();
      if (productFilters.status !== "all") {
        params.set("status", productFilters.status);
      }
      if (productFilters.q) {
        params.set("q", productFilters.q);
      }
      if (productFilters.category) {
        params.set("category", productFilters.category);
      }
      params.set("page", String(page));
      return `?${params.toString()}`;
    }
    return {
      previous: productPage > 1 ? href(productPage - 1) : null,
      next: productPage < totalPages ? href(productPage + 1) : null,
    };
  }, [productCount, productPage, productPageSize, productFilters]);

  const finished = useCallback(() => {
    router.refresh();
  }, [router]);
  async function cancelJob() {
    if (!window.confirm("Cancel this running job? Progress already saved is kept.")) {
      return;
    }
    setBusy("cancel");
    const result = await cancelWebsiteJob(job.id);
    setBusy(null);
    if (result.error) {
      setFeedback({ error: result.error, success: null });
      return;
    }
    setFeedback({ error: null, success: result.success });
    router.refresh();
  }

  async function removeJob() {
    if (!window.confirm("Delete this job and its discovered rows? Imported products stay in the catalogue.")) {
      return;
    }
    setBusy("delete");
    const result = await deleteWebsiteJob(job.id);
    setBusy(null);
    if (result.error) {
      setFeedback({ error: result.error, success: null });
      return;
    }
    router.push("/admin/catalogue/website-importer");
  }

  async function retryFailed() {
    setBusy("retry");
    const result = await retryFailedWebsiteProducts(job.id);
    setBusy(null);
    if (result.error) {
      setFeedback({ error: result.error, success: null });
      return;
    }
    setFeedback({ error: null, success: result.success });
    router.refresh();
  }

  function selectAll(selected: boolean) {
    startSelectingAll(async () => {
      const result = await setWebsiteProductSelection({
        jobId: job.id,
        scope: "all",
        selected,
      });
      if (result.error) {
        setFeedback({ error: result.error, success: null });
        return;
      }
      setFeedback({ error: null, success: result.success });
      router.refresh();
    });
  }

  function beginImport() {
    startImporting(async () => {
      const result = await startWebsiteImport(job.id);
      if (result.error || !result.jobId) {
        setFeedback({
          error: result.error ?? "The import could not start.",
          success: null,
        });
        return;
      }
      setFeedback({ error: null, success: "Import queued." });
      router.push(`/admin/catalogue/website-importer/${result.jobId}`);
    });
  }

  return (
    <div className="space-y-4">
      {feedback && (
        <div
          className={`flex items-start justify-between gap-3 rounded-xl p-3 text-sm font-semibold ${
            feedback.error
              ? "border border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
              : "border border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
          }`}
        >
          <p className="flex items-start gap-2">
            {feedback.error ? (
              <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            )}
            {feedback.error ?? feedback.success}
          </p>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss message"
            className="rounded-lg p-1 hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      )}

      <div className={`${adminCard} p-4`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <JobBadge status={job.status} />
              <span className="text-[11px] font-bold uppercase tracking-wide text-muted">
                {job.job_type} · {job.platform ?? "generic crawl"}
              </span>
            </div>
            <p className="mt-1 text-sm font-black text-content">
              {job.stage || job.summary || "Waiting to start"}
            </p>
            <p className="mt-0.5 text-[11px] text-muted">
              Started {formatDhakaDateTime(job.started_at ?? job.created_at)}
              {job.completed_at
                ? ` · Finished ${formatDhakaDateTime(job.completed_at)}`
                : ""}
            </p>
            {job.summary && job.stage && (
              <p className="mt-1 text-xs text-muted">{job.summary}</p>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {active && (
              <button
                type="button"
                onClick={cancelJob}
                disabled={busy !== null}
                className={adminButtonSecondary}
              >
                {busy === "cancel" ? (
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                ) : (
                  <CircleSlash size={14} aria-hidden="true" />
                )}
                Cancel job
              </button>
            )}
            {!active && (
              <>
                <Link
                  href="/admin/catalogue/website-importer"
                  className={adminButtonSecondary}
                >
                  <PencilLine size={14} aria-hidden="true" />
                  Edit source settings
                </Link>
                <button
                  type="button"
                  onClick={removeJob}
                  disabled={busy !== null}
                  className={adminButtonSecondary}
                >
                  {busy === "delete" ? (
                    <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Trash2 size={14} aria-hidden="true" />
                  )}
                  Delete job
                </button>
              </>
            )}
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          <StatCard label="Pages fetched" value={formatNumber(job.pages_fetched)} hint={`${formatNumber(job.pages_failed)} failed`} />
          <StatCard label="Categories" value={formatNumber(job.categories_found)} />
          <StatCard label="Products found" value={formatNumber(job.products_found)} tone="good" />
          <StatCard label="Images found" value={formatNumber(job.images_found)} />
          <StatCard label="Selected" value={formatNumber(selectedCount)} />
          <StatCard
            label="Failed"
            value={formatNumber(failedCount)}
            tone={failedCount > 0 ? "bad" : "default"}
          />
        </div>

        {parentJob && (
          <p className="mt-3 text-xs text-muted">
            Created from scan{" "}
            <Link
              href={`/admin/catalogue/website-importer/${parentJob.id}`}
              className="font-bold text-brand-600 hover:underline"
            >
              {formatDhakaDateTime(parentJob.created_at)}
            </Link>
            .
          </p>
        )}

        {source.auth_type !== "none" && !credentialsConfigured && (
          <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100">
            Authorized access is configured for this source, but
            WEBSITE_IMPORT_SECRET_KEY is missing on the server. Scans will stop
            until the key is restored.
          </p>
        )}

        {job.error && (
          <p className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            {job.error}
          </p>
        )}
      </div>

      {active && <LiveRunner job={job} onFinished={finished} />}

      {!active && job.status === "failed" && (
        <div className={`${adminCard} p-4`}>
          <p className="text-sm font-bold text-content">This job stopped before finishing.</p>
          <p className="mt-1 text-xs text-muted">
            Review the error above, update the source settings if needed, then
            start a new scan from the importer page. Discovered progress is kept
            for reference.
          </p>
          <Link
            href="/admin/catalogue/website-importer"
            className={`${adminButton} mt-3`}
          >
            <ArrowLeft size={14} aria-hidden="true" />
            Back to source websites
          </Link>
        </div>
      )}

      {isScan && job.status === "review" && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.6fr)]">
          <div className="space-y-3">
            <div className={`${adminCard} p-4`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-black text-content">
                    <FolderTree size={16} aria-hidden="true" />
                    Category review
                  </h2>
                  <p className="mt-1 text-[11px] text-muted">
                    Tick a category to include its products. Map it to an
                    existing Zingo category, or leave it on auto-create.
                  </p>
                </div>
                <span className="text-[10px] font-bold text-subtle">
                  {formatNumber(categories.length)} categories
                </span>
              </div>

              <div className="mt-3 max-h-[26rem] overflow-y-auto pr-1">
                {categories.length === 0 ? (
                  <p className="text-xs text-muted">
                    No source categories were discovered; products can still be
                    imported under the fallback category.
                  </p>
                ) : (
                  categories.map((category) => (
                    <CategoryMappingRow
                      key={category.id}
                      category={category}
                      options={categoryOptions}
                      onFeedback={setFeedback}
                    />
                  ))
                )}
              </div>
            </div>

            <JobHistoryMini jobs={childJobs} />
          </div>

          <div className="space-y-3">
            <div className={`${adminCard} p-4`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-black text-content">
                    <Package size={16} aria-hidden="true" />
                    Product review
                  </h2>
                  <p className="mt-1 text-[11px] text-muted">
                    {formatNumber(selectedCount)} selected ·{" "}
                    {formatNumber(readyCount)} ready ·{" "}
                    {formatNumber(importedCount)} imported ·{" "}
                    {formatNumber(failedCount)} failed
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => selectAll(true)}
                    disabled={selectingAll}
                    className={adminButtonSecondary}
                  >
                    {selectingAll ? (
                      <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 size={13} aria-hidden="true" />
                    )}
                    Select all
                  </button>
                  <button
                    type="button"
                    onClick={() => selectAll(false)}
                    disabled={selectingAll}
                    className={adminButtonSecondary}
                  >
                    Clear selection
                  </button>
                  {failedCount > 0 && (
                    <button
                      type="button"
                      onClick={retryFailed}
                      disabled={busy !== null}
                      className={adminButtonSecondary}
                    >
                      {busy === "retry" ? (
                        <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <RefreshCw size={13} aria-hidden="true" />
                      )}
                      Retry failed
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={beginImport}
                    disabled={importing || selectedCount === 0 || readyCount === 0}
                    className={adminButton}
                  >
                    {importing ? (
                      <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <Play size={14} aria-hidden="true" />
                    )}
                    Import selected
                  </button>
                </div>
              </div>

              <form method="get" className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
                <div>
                  <label className="sr-only" htmlFor="website-product-search">
                    Search products
                  </label>
                  <input
                    id="website-product-search"
                    name="q"
                    defaultValue={productFilters.q}
                    placeholder="Search product names"
                    className={adminInput}
                  />
                </div>
                <div>
                  <label className="sr-only" htmlFor="website-product-status">
                    Product status
                  </label>
                  <select
                    id="website-product-status"
                    name="status"
                    defaultValue={productFilters.status}
                    className={adminInput}
                  >
                    {STATUS_OPTIONS.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="sr-only" htmlFor="website-product-category">
                    Category
                  </label>
                  <select
                    id="website-product-category"
                    name="category"
                    defaultValue={productFilters.category}
                    className={adminInput}
                  >
                    <option value="">All discovered categories</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.source_path}
                      </option>
                    ))}
                  </select>
                </div>
                <button type="submit" className={adminButtonSecondary}>
                  <Search size={14} aria-hidden="true" />
                  Filter
                </button>
              </form>

              <p className="mt-2 text-[11px] text-muted">
                Showing {products.length === 0 ? 0 : (productPage - 1) * productPageSize + 1}
                –{Math.min(productPage * productPageSize, productCount)} of{" "}
                {formatNumber(productCount)} matching products.
              </p>

              <div className="mt-2 space-y-2">
                {products.length === 0 ? (
                  <div className="rounded-xl border border-line bg-surface-2/40 p-5 text-center text-xs text-muted">
                    No products match this filter.
                  </div>
                ) : (
                  products.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      categoryLabel={
                        product.category_id
                          ? categoriesById.get(product.category_id)?.source_path ?? ""
                          : ""
                      }
                      onFeedback={setFeedback}
                    />
                  ))
                )}
              </div>

              <div className="mt-3 flex items-center justify-between gap-2">
                {pageLinks.previous ? (
                  <Link href={pageLinks.previous} className={adminButtonSecondary}>
                    <ChevronLeft size={14} aria-hidden="true" />
                    Previous
                  </Link>
                ) : (
                  <span />
                )}
                <span className="text-[11px] font-bold text-muted">
                  Page {productPage} of {totalPages}
                </span>
                {pageLinks.next ? (
                  <Link href={pageLinks.next} className={adminButtonSecondary}>
                    Next
                    <ChevronRight size={14} aria-hidden="true" />
                  </Link>
                ) : (
                  <span />
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {isScan && job.status !== "review" && !active && (
        <div className={`${adminCard} p-4`}>
          <p className="text-sm font-bold text-content">
            Scan finished with status “{job.status}”.
          </p>
          <p className="mt-1 text-xs text-muted">
            {job.summary ||
              "Review the event log and error above. Start a new scan after updating the source settings."}
          </p>
          <Link
            href="/admin/catalogue/website-importer"
            className={`${adminButton} mt-3`}
          >
            <ArrowLeft size={14} aria-hidden="true" />
            Back to source websites
          </Link>
        </div>
      )}

      {isImport && !active && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,0.85fr)]">
          <div className={`${adminCard} p-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-black text-content">
                <AlertTriangle size={16} aria-hidden="true" />
                Failed products
              </h2>
              <span className="text-[11px] text-muted">
                {formatNumber(failedCount)} failed
              </span>
            </div>
            <p className="mt-1 text-[11px] text-muted">
              These rows could not be imported. Fix the source or destination
              setup, then retry them from the scan review.
            </p>
            <div className="mt-3 space-y-2">
              {products.length === 0 ? (
                <p className="rounded-xl border border-line bg-surface-2/40 p-4 text-xs text-muted">
                  No failed products. Everything selected was imported.
                </p>
              ) : (
                products.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    categoryLabel={
                      product.category_id
                        ? categoriesById.get(product.category_id)?.source_path ?? ""
                        : ""
                    }
                    onFeedback={setFeedback}
                  />
                ))
              )}
            </div>
            <div className="mt-3 flex items-center justify-between">
              {pageLinks.previous ? (
                <Link href={pageLinks.previous} className={adminButtonSecondary}>
                  <ChevronLeft size={14} aria-hidden="true" />
                  Previous
                </Link>
              ) : (
                <span />
              )}
              <span className="text-[11px] font-bold text-muted">
                Page {productPage} of {totalPages}
              </span>
              {pageLinks.next ? (
                <Link href={pageLinks.next} className={adminButtonSecondary}>
                  Next
                  <ChevronRight size={14} aria-hidden="true" />
                </Link>
              ) : (
                <span />
              )}
            </div>
          </div>
          <div className="space-y-3">
            <JobHistoryMini jobs={childJobs} />
            <Link
              href={
                parentJob
                  ? `/admin/catalogue/website-importer/${parentJob.id}`
                  : "/admin/catalogue/website-importer"
              }
              className={adminButtonSecondary}
            >
              <ArrowLeft size={14} aria-hidden="true" />
              Back to scan review
            </Link>
          </div>
        </div>
      )}

      <div>
        <h2 className="mb-2 text-sm font-black uppercase tracking-wide text-muted">
          Background log
        </h2>
        <EventsPanel events={events} />
      </div>

      <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted">
        <span className="inline-flex items-center gap-1">
          <ShieldCheck size={12} aria-hidden="true" />
          Admin-only importer
        </span>
        <span className="inline-flex items-center gap-1">
          <RefreshCw size={12} aria-hidden="true" />
          Resumable background jobs
        </span>
        <span className="inline-flex items-center gap-1">
          <FolderTree size={12} aria-hidden="true" />
          {formatNumber(categories.length)} source categories
        </span>
      </div>
    </div>
  );
}

"use client";

import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileArchive,
  FolderTree,
  Image as ImageIcon,
  Loader2,
  PencilLine,
  RefreshCw,
  Search,
  Sparkles,
  StopCircle,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  cancelImportBatch,
  retryImportBatch,
  saveImportMapping,
  startImportBatch,
} from "@/app/admin/import-studio/actions";
import {
  flattenCategories,
} from "@/lib/catalog/categories";
import {
  adminButton,
  adminButtonDanger,
  adminButtonSecondary,
  adminCard,
  adminInput,
} from "@/lib/ui/admin";
import { formatDhakaDateTime, formatNumber } from "@/lib/utils/format";
import type {
  CatalogImportBatchRow,
  CatalogImportEntryRow,
  CatalogImportEntryStatus,
  CategoryRow,
  ProductRow,
} from "@/types/database";

type Feedback = { error: string | null; success: string | null };

type ProgressState = {
  status: string;
  totalEntries: number;
  processedImages: number;
  failedImages: number;
  duplicateImages: number;
  draftCount: number;
  skippedCount: number;
};

const ENTRY_STATUS_LABELS: Record<CatalogImportEntryStatus, string> = {
  pending: "Pending",
  processing: "Processing",
  draft_ready: "Draft ready",
  duplicate: "Duplicate",
  failed: "Failed",
  skipped: "Skipped",
};

const MATCH_KIND_LABELS: Record<string, string> = {
  explicit: "Matched by file name",
  filename: "Matched by product ID",
  folder: "Matched by folder",
  hash: "Photo fingerprint match",
  name: "Matched by product name",
};

function StatusBadge({ status }: { status: string }) {
  const style =
    status === "review" || status === "completed"
      ? "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:ring-emerald-900"
      : status === "failed" || status === "cancelled"
        ? "bg-red-50 text-red-800 ring-red-200 dark:bg-red-950/40 dark:text-red-200 dark:ring-red-900"
        : status === "mapping"
          ? "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-900"
          : "bg-sky-50 text-sky-800 ring-sky-200 dark:bg-sky-950/40 dark:text-sky-200 dark:ring-sky-900";

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wide ring-1 ring-inset ${style}`}
    >
      {status.replaceAll("_", " ")}
    </span>
  );
}

function StatCard({
  label,
  value,
  tone = "default",
  hint,
}: {
  label: string;
  value: ReactNode;
  tone?: "default" | "good" | "warn" | "bad";
  hint?: string;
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
      <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
        {label}
      </p>
      <p className={`text-xl font-black ${color}`}>{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-muted">{hint}</p>}
    </div>
  );
}

function ProgressPanel({
  batchId,
  initialStatus,
}: {
  batchId: string;
  initialStatus: string;
}) {
  const router = useRouter();
  const [progress, setProgress] = useState<ProgressState>({
    status: initialStatus,
    totalEntries: 0,
    processedImages: 0,
    failedImages: 0,
    duplicateImages: 0,
    draftCount: 0,
    skippedCount: 0,
  });
  const [error, setError] = useState<string | null>(null);
  const [runId, setRunId] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let failures = 0;

    async function run() {
      try {
        const response = await fetch("/api/admin/imports/process", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ batchId }),
        });
        const payload = (await response.json()) as {
          error?: string | null;
          progress?: ProgressState | null;
        };

        if (cancelled) {
          return;
        }

        if (payload.progress) {
          setProgress(payload.progress);
        }

        if (!response.ok && !payload.progress) {
          setError(payload.error ?? "The import worker could not run.");
          return;
        }

        if (payload.error) {
          failures += 1;
          setError(payload.error);
          if (failures >= 3) {
            return;
          }
        } else {
          failures = 0;
          setError(null);
        }

        const status = payload.progress?.status ?? progress.status;
        if (status === "queued" || status === "processing") {
          timer = setTimeout(run, 650);
        } else {
          router.refresh();
        }
      } catch {
        if (!cancelled) {
          setError(
            "The processing connection dropped. Progress is saved; press Resume to continue.",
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
    // `progress.status` is intentionally read once per resumed run; the
    // response drives subsequent scheduling.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batchId, runId, router]);

  const percent =
    progress.totalEntries > 0
      ? Math.min(
          100,
          Math.round(
            (progress.processedImages / progress.totalEntries) * 100,
          ),
        )
      : 0;
  const isFinished =
    progress.status !== "queued" && progress.status !== "processing";
  const drafts =
    progress.draftCount ||
    Math.max(
      0,
      progress.processedImages -
        progress.failedImages -
        progress.duplicateImages -
        progress.skippedCount,
    );

  return (
    <section className={`${adminCard} p-4 sm:p-5`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-black text-content">
            {isFinished ? (
              <CheckCircle2
                size={18}
                className="text-emerald-600"
                aria-hidden="true"
              />
            ) : (
              <Loader2
                size={18}
                className="animate-spin text-brand-600"
                aria-hidden="true"
              />
            )}
            {isFinished ? "Processing finished" : "Processing images…"}
          </h2>
          <p className="mt-1 text-xs text-muted">
            This survives page reloads: progress is stored in the database, and
            the next worker pass resumes from the first unfinished image.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setError(null);
              setRunId((value) => value + 1);
            }}
            className={adminButtonSecondary}
          >
            <RefreshCw size={14} aria-hidden="true" />
            Resume
          </button>
          <button
            type="button"
            onClick={() => router.refresh()}
            className={adminButtonSecondary}
          >
            Refresh
          </button>
        </div>
      </div>

      <div className="mt-4">
        <div className="flex items-center justify-between text-xs font-semibold text-muted">
          <span>
            {formatNumber(progress.processedImages)} /{" "}
            {formatNumber(progress.totalEntries)} images
          </span>
          <span>{percent}%</span>
        </div>
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2">
          <div
            className="h-full rounded-full bg-brand-600 transition-all duration-500"
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-xl bg-emerald-50 px-3 py-2 dark:bg-emerald-950/40">
          <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
            Drafts
          </p>
          <p className="text-lg font-black text-emerald-800 dark:text-emerald-200">
            {formatNumber(drafts)}
          </p>
        </div>
        <div className="rounded-xl bg-amber-50 px-3 py-2 dark:bg-amber-950/40">
          <p className="text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">
            Duplicates
          </p>
          <p className="text-lg font-black text-amber-800 dark:text-amber-200">
            {formatNumber(progress.duplicateImages)}
          </p>
        </div>
        <div className="rounded-xl bg-red-50 px-3 py-2 dark:bg-red-950/40">
          <p className="text-[10px] font-bold uppercase tracking-wide text-red-700 dark:text-red-300">
            Failed
          </p>
          <p className="text-lg font-black text-red-800 dark:text-red-200">
            {formatNumber(progress.failedImages)}
          </p>
        </div>
        <div className="rounded-xl bg-surface-2 px-3 py-2">
          <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
            Remaining
          </p>
          <p className="text-lg font-black text-content">
            {formatNumber(
              Math.max(
                0,
                progress.totalEntries - progress.processedImages,
              ),
            )}
          </p>
        </div>
      </div>

      {error && (
        <p role="alert" className="alert alert-error mt-3">
          <AlertTriangle size={15} aria-hidden="true" />
          {error}
        </p>
      )}
    </section>
  );
}

type PathGroup = {
  path: string;
  categoryId: string;
  count: number;
  sample: string;
};

export default function ImportBatchDetail({
  batch,
  entries,
  categories,
  products,
  sources,
  aiConfigured,
}: {
  batch: CatalogImportBatchRow;
  entries: CatalogImportEntryRow[];
  categories: CategoryRow[];
  products: ProductRow[];
  sources: Array<{
    id: string;
    source_url: string;
    name: string;
    price: number;
    available: boolean;
  }>;
  aiConfigured: boolean;
}) {
  const router = useRouter();
  const flat = useMemo(() => flattenCategories(categories), [categories]);

  const pathGroups = useMemo<PathGroup[]>(() => {
    const groups = new Map<string, PathGroup>();
    for (const entry of entries) {
      const existing = groups.get(entry.category_path);
      if (existing) {
        existing.count += 1;
      } else {
        groups.set(entry.category_path, {
          path: entry.category_path,
          categoryId: entry.category_id ?? "",
          count: 1,
          sample: entry.file_name,
        });
      }
    }
    return [...groups.values()].sort((a, b) => a.path.localeCompare(b.path));
  }, [entries]);

  const [mapping, setMapping] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      pathGroups.map((group) => [group.path, group.categoryId]),
    ),
  );
  const [feedback, setFeedback] = useState<Feedback>({
    error: null,
    success: null,
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [localStarted, setLocalStarted] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [entryFilter, setEntryFilter] = useState<
    "all" | CatalogImportEntryStatus
  >("all");
  const [entrySearch, setEntrySearch] = useState("");
  const [entryPage, setEntryPage] = useState(1);

  useEffect(() => {
    if (
      batch.status !== "queued" &&
      batch.status !== "processing" &&
      batch.status !== "mapping"
    ) {
      setLocalStarted(false);
    }
  }, [batch.status]);

  const productById = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    [products],
  );

  const sourceById = useMemo(
    () => new Map(sources.map((source) => [source.id, source])),
    [sources],
  );

  const countByStatus = useMemo(() => {
    const counts: Record<string, number> = { all: entries.length };
    for (const entry of entries) {
      counts[entry.status] = (counts[entry.status] ?? 0) + 1;
    }
    return counts;
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const needle = entrySearch.trim().toLowerCase();
    return entries.filter((entry) => {
      if (entryFilter !== "all" && entry.status !== entryFilter) {
        return false;
      }
      if (!needle) {
        return true;
      }
      return (
        entry.file_path.toLowerCase().includes(needle) ||
        entry.category_path.toLowerCase().includes(needle) ||
        (entry.error ?? "").toLowerCase().includes(needle)
      );
    });
  }, [entries, entryFilter, entrySearch]);

  const PAGE_SIZE = 40;
  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / PAGE_SIZE));
  const safePage = Math.min(entryPage, totalPages);
  const pageEntries = filteredEntries.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  const mappedCount = pathGroups.filter(
    (group) => mapping[group.path],
  ).length;
  const isMapping = batch.status === "mapping" && !localStarted;
  const isProcessing =
    localStarted ||
    batch.status === "queued" ||
    batch.status === "processing";
  const failedCount = batch.failed_images;
  const draftCount = Math.max(
    0,
    products.filter((product) => product.status === "draft").length,
  );
  const publishedCount = Math.max(0, products.length - draftCount);

  async function persistMapping(): Promise<boolean> {
    const mappings = pathGroups.map((group) => ({
      path: group.path,
      categoryId: mapping[group.path] ?? "",
    }));
    if (mappings.some((item) => !item.categoryId)) {
      setFeedback({
        error: "Choose a category for every folder path before starting.",
        success: null,
      });
      return false;
    }

    const result = await saveImportMapping(batch.id, mappings);
    if (result.error) {
      setFeedback({ error: result.error, success: null });
      return false;
    }
    setFeedback({ error: null, success: result.success });
    return true;
  }

  async function handleSaveMapping() {
    setBusy("mapping");
    try {
      await persistMapping();
      router.refresh();
    } catch {
      setFeedback({
        error: "Could not save the mapping. Try again.",
        success: null,
      });
    } finally {
      setBusy(null);
    }
  }

  async function handleStart() {
    setBusy("start");
    setFeedback({ error: null, success: null });
    try {
      const saved = await persistMapping();
      if (!saved) {
        return;
      }
      const result = await startImportBatch(batch.id);
      if (result.error) {
        setFeedback({ error: result.error, success: null });
        return;
      }
      setLocalStarted(true);
      setFeedback({ error: null, success: result.success });
      router.refresh();
    } catch {
      setFeedback({
        error: "Could not start processing. Try again.",
        success: null,
      });
    } finally {
      setBusy(null);
    }
  }

  async function handleRetry() {
    setBusy("retry");
    setFeedback({ error: null, success: null });
    try {
      const result = await retryImportBatch(batch.id);
      if (result.error) {
        setFeedback({ error: result.error, success: null });
        return;
      }
      setLocalStarted(true);
      setFeedback({ error: null, success: result.success });
      router.refresh();
    } catch {
      setFeedback({
        error: "Could not retry this batch. Try again.",
        success: null,
      });
    } finally {
      setBusy(null);
    }
  }

  async function handleCancel() {
    setBusy("cancel");
    try {
      const result = await cancelImportBatch(batch.id);
      if (result.error) {
        setFeedback({ error: result.error, success: null });
        return;
      }
      setConfirmCancel(false);
      setFeedback({ error: null, success: result.success });
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link
            href="/admin/import-studio"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-muted transition hover:text-brand-700 dark:hover:text-brand-300"
          >
            <ArrowLeft size={13} aria-hidden="true" />
            Back to import studio
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="truncate text-2xl font-black tracking-tight text-content">
              {batch.archive_name}
            </h1>
            <StatusBadge status={batch.status} />
            {batch.ai_enabled && (
              <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-1 text-[10px] font-black uppercase tracking-wide text-brand-700 ring-1 ring-inset ring-brand-200 dark:bg-brand-950/40 dark:text-brand-300 dark:ring-brand-900">
                <Sparkles size={10} aria-hidden="true" />
                AI assisted
              </span>
            )}
            {batch.source_provider === "deliveryhobe" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-black uppercase tracking-wide text-emerald-700 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-900">
                DeliveryHobe · {formatNumber(batch.source_links_count)} links
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-muted">
            Uploaded {formatDhakaDateTime(batch.created_at)} · root category{" "}
            <strong>{batch.source_category_name}</strong> ·{" "}
            {formatNumber(batch.archive_size / 1024 / 1024)} MB
            {batch.source_provider === "deliveryhobe" &&
            batch.source_match_stage === "indexing"
              ? " · indexing product photos…"
              : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isProcessing && (
            <button
              type="button"
              onClick={() => setConfirmCancel(true)}
              disabled={Boolean(busy)}
              className={adminButtonDanger}
            >
              <StopCircle size={14} aria-hidden="true" />
              Cancel
            </button>
          )}
          {batch.status === "cancelled" && (
            <button
              type="button"
              onClick={handleRetry}
              disabled={Boolean(busy)}
              className={adminButtonSecondary}
            >
              {busy === "retry" ? (
                <Loader2
                  size={14}
                  className="animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <RefreshCw size={14} aria-hidden="true" />
              )}
              Resume import
            </button>
          )}
        </div>
      </div>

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

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Images" value={formatNumber(entries.length)} />
        <StatCard
          label="Drafts"
          value={formatNumber(draftCount)}
          tone="good"
        />
        <StatCard
          label="Published"
          value={formatNumber(publishedCount)}
          tone="good"
        />
        <StatCard
          label="Duplicates"
          value={formatNumber(batch.duplicate_images)}
          tone="warn"
        />
        <StatCard
          label="Failed"
          value={formatNumber(
            entries.filter((entry) => entry.status === "failed").length,
          )}
          tone="bad"
        />
        <StatCard
          label="Folders"
          value={formatNumber(pathGroups.length)}
          hint={`${mappedCount} mapped`}
        />
      </div>

      {isMapping && (
        <section className={`${adminCard} overflow-hidden`}>
          <div className="flex flex-col gap-2 border-b border-line p-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-base font-black text-content">
                <FolderTree size={18} aria-hidden="true" />
                Review category mapping
              </h2>
              <p className="mt-1 max-w-2xl text-xs text-muted">
                The ZIP folder names were auto-matched to categories, creating
                missing levels. Change any folder to a different category
                before processing. Each image becomes a draft only.
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                onClick={handleSaveMapping}
                disabled={Boolean(busy)}
                className={adminButtonSecondary}
              >
                {busy === "mapping" ? (
                  <Loader2
                    size={14}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <PencilLine size={14} aria-hidden="true" />
                )}
                Save mapping
              </button>
              <button
                type="button"
                onClick={handleStart}
                disabled={Boolean(busy)}
                className={adminButton}
              >
                {busy === "start" ? (
                  <Loader2
                    size={14}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <ArrowRight size={14} aria-hidden="true" />
                )}
                Start processing
              </button>
            </div>
          </div>

          <div className="divide-y divide-line">
            {pathGroups.map((group) => (
              <div
                key={group.path}
                className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(220px,0.8fr)] sm:items-center"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-content">
                    {group.path}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-subtle">
                    {formatNumber(group.count)} image
                    {group.count === 1 ? "" : "s"} · {group.sample}
                  </p>
                </div>
                <select
                  value={mapping[group.path] ?? ""}
                  onChange={(event) =>
                    setMapping((previous) => ({
                      ...previous,
                      [group.path]: event.target.value,
                    }))
                  }
                  aria-label={`Category for ${group.path}`}
                  className={adminInput}
                >
                  <option value="">Choose a category</option>
                  {flat.map((entry) => (
                    <option key={entry.category.id} value={entry.category.id}>
                      {"— ".repeat(entry.depth)}
                      {entry.pathLabel}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-2/40 px-4 py-3 text-xs text-muted">
            <span>
              {mappedCount} of {pathGroups.length} folders mapped ·{" "}
              {formatNumber(entries.length)} images will be processed.
            </span>
            <span>
              {batch.ai_enabled && aiConfigured
                ? "AI recognition is on for this batch."
                : "Basic filename-based import (AI off)."}
            </span>
          </div>
        </section>
      )}

      {isProcessing && (
        <ProgressPanel batchId={batch.id} initialStatus={batch.status} />
      )}

      {batch.status === "review" && (
        <section className={`${adminCard} p-4 sm:p-5`}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-black text-content">
                Drafts are ready for review
              </h2>
              <p className="mt-1 text-xs text-muted">
                Set selling prices, stock and categories in the bulk editor.
                Publishing is a separate, validated step — nothing is live yet.
              </p>
            </div>
            <Link
              href={`/admin/products/bulk?batch=${batch.id}`}
              className={adminButton}
            >
              Review &amp; publish drafts
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </section>
      )}

      {(batch.status === "failed" ||
        (batch.failed_images > 0 && batch.status !== "processing")) && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-bold">
                {failedCount > 0
                  ? `${formatNumber(failedCount)} image${failedCount === 1 ? "" : "s"} could not be imported`
                  : "Some images need another attempt"}
              </p>
              <p className="mt-0.5 text-xs">
                Failed entries keep their error. Retrying only touches failed
                images; drafts that already exist are never duplicated.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRetry}
              disabled={Boolean(busy)}
              className={adminButton}
            >
              {busy === "retry" ? (
                <Loader2
                  size={14}
                  className="animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <RefreshCw size={14} aria-hidden="true" />
              )}
              Retry failed images
            </button>
          </div>
        </section>
      )}

      <section className={`${adminCard} overflow-hidden`}>
        <div className="flex flex-col gap-3 border-b border-line p-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-black text-content">
              <FileArchive size={15} aria-hidden="true" />
              Image queue
            </h2>
            <p className="text-[11px] text-muted">
              Every image, its folder-derived category and draft result.
            </p>
          </div>
          <div className="relative min-w-0 lg:w-72">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
              aria-hidden="true"
            />
            <input
              value={entrySearch}
              onChange={(event) => {
                setEntrySearch(event.target.value);
                setEntryPage(1);
              }}
              placeholder="Search file, folder or error…"
              aria-label="Search imported images"
              className={`${adminInput} pl-9`}
            />
          </div>
        </div>

        <div className="flex gap-1 overflow-x-auto border-b border-line px-3 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {(
            [
              ["all", "All"],
              ["pending", "Pending"],
              ["processing", "Processing"],
              ["draft_ready", "Drafts"],
              ["duplicate", "Duplicates"],
              ["failed", "Failed"],
              ["skipped", "Skipped"],
            ] as const
          ).map(([value, label]) => {
            const active = entryFilter === value;
            return (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setEntryFilter(value);
                  setEntryPage(1);
                }}
                className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                  active
                    ? "border-content bg-content text-canvas"
                    : "border-line bg-surface text-muted hover:text-content"
                }`}
              >
                {label} · {formatNumber(countByStatus[value] ?? 0)}
              </button>
            );
          })}
        </div>

        {pageEntries.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <ImageIcon
              size={26}
              className="mx-auto text-subtle"
              aria-hidden="true"
            />
            <p className="mt-2 text-sm font-bold text-content">
              No images match this filter
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {pageEntries.map((entry) => {
              const product = entry.product_id
                ? productById.get(entry.product_id)
                : undefined;
              return (
                <li key={entry.id} className="px-3 py-2.5 sm:px-4">
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-surface-2">
                      {entry.public_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={entry.public_url}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <ImageIcon
                          size={15}
                          className="text-subtle"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="min-w-0 truncate text-xs font-bold text-content">
                          {entry.file_name}
                        </p>
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide ring-1 ring-inset ${
                            entry.status === "draft_ready"
                              ? "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-900"
                              : entry.status === "failed"
                                ? "bg-red-50 text-red-700 ring-red-200 dark:bg-red-950/40 dark:text-red-300 dark:ring-red-900"
                                : entry.status === "duplicate"
                                  ? "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-900"
                                  : "bg-surface-2 text-muted ring-line"
                          }`}
                        >
                          {ENTRY_STATUS_LABELS[entry.status]}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-subtle">
                        {entry.category_path} ·{" "}
                        {formatNumber(entry.file_size / 1024)} KB
                        {entry.image_width && entry.image_height
                          ? ` · ${entry.image_width}×${entry.image_height}`
                          : ""}
                      </p>
                      {entry.source_product_id &&
                        sourceById.get(entry.source_product_id) && (
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="rounded-full bg-brand-50 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide text-brand-700 ring-1 ring-inset ring-brand-200 dark:bg-brand-950/40 dark:text-brand-300 dark:ring-brand-900">
                              {MATCH_KIND_LABELS[entry.match_kind ?? ""] ??
                                "Matched"}
                              {entry.match_score !== null
                                ? ` · ${Math.round(entry.match_score)}%`
                                : ""}
                            </span>
                            <a
                              href={
                                sourceById.get(entry.source_product_id)!
                                  .source_url
                              }
                              target="_blank"
                              rel="noreferrer"
                              className="min-w-0 truncate font-semibold text-brand-700 hover:underline dark:text-brand-300"
                            >
                              {sourceById.get(entry.source_product_id)!.name}
                            </a>
                          </div>
                        )}
                      {entry.error && (
                        <p className="mt-1 line-clamp-2 text-[11px] text-red-600 dark:text-red-300">
                          {entry.error}
                        </p>
                      )}
                      {product && (
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="font-semibold text-content">
                            {product.name}
                          </span>
                          <span className="text-subtle">
                            {product.sku ?? "No SKU"} ·{" "}
                            {product.selling_price > 0
                              ? `৳${Number(product.selling_price).toFixed(2)}`
                              : "Price not set"}
                          </span>
                          <Link
                            href={`/admin/products/${product.id}`}
                            className="inline-flex items-center gap-0.5 font-bold text-brand-700 hover:underline dark:text-brand-300"
                          >
                            Open draft <ChevronRight size={11} />
                          </Link>
                        </div>
                      )}
                    </div>
                    {entry.status === "duplicate" && (
                      <Copy
                        size={14}
                        className="mt-1 shrink-0 text-amber-600"
                        aria-hidden="true"
                      />
                    )}
                    {entry.status === "failed" && (
                      <XCircle
                        size={14}
                        className="mt-1 shrink-0 text-red-500"
                        aria-hidden="true"
                      />
                    )}
                    {entry.status === "draft_ready" && (
                      <CheckCircle2
                        size={14}
                        className="mt-1 shrink-0 text-emerald-500"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between gap-2 border-t border-line px-3 py-2 text-xs text-muted">
            <span>
              Page {safePage} of {totalPages} ·{" "}
              {formatNumber(filteredEntries.length)} images
            </span>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => setEntryPage(Math.max(1, safePage - 1))}
                disabled={safePage <= 1}
                className={adminButtonSecondary}
              >
                <ChevronLeft size={13} aria-hidden="true" />
                Prev
              </button>
              <button
                type="button"
                onClick={() =>
                  setEntryPage(Math.min(totalPages, safePage + 1))
                }
                disabled={safePage >= totalPages}
                className={adminButtonSecondary}
              >
                Next
                <ChevronRight size={13} aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </section>

      {confirmCancel && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-import-title"
            className="w-full max-w-md rounded-2xl border border-line bg-surface p-5 shadow-2xl"
          >
            <h2
              id="cancel-import-title"
              className="text-lg font-black text-content"
            >
              Cancel this import?
            </h2>
            <p className="mt-2 text-sm text-muted">
              Processing stops after the current image. Drafts already created
              stay in the catalog for review; no products are published or
              deleted.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmCancel(false)}
                className={adminButtonSecondary}
              >
                Keep processing
              </button>
              <button
                type="button"
                onClick={handleCancel}
                disabled={busy === "cancel"}
                className={adminButtonDanger}
              >
                {busy === "cancel" && (
                  <Loader2
                    size={14}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                )}
                Cancel import
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface-2/40 px-4 py-3 text-xs text-muted">
        <span>
          Category IDs and draft links are stored with every entry, so this
          batch history stays useful even after drafts are edited.
        </span>
        <Link
          href="/admin/categories"
          className="inline-flex items-center gap-1 font-bold text-brand-700 hover:underline dark:text-brand-300"
        >
          Category management <ArrowRight size={12} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

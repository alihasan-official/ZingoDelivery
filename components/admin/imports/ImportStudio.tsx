"use client";

import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock3,
  CloudUpload,
  FileArchive,
  FolderTree,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";

import {
  adminButton,
  adminButtonSecondary,
  adminCard,
} from "@/lib/ui/admin";
import { formatDhakaDateTime, formatNumber } from "@/lib/utils/format";
import type {
  CatalogImportBatchRow,
  CatalogImportBatchStatus,
} from "@/types/database";

const MAX_ZIP_BYTES = 150 * 1024 * 1024;

type UploadResult = {
  batchId: string;
  archiveName: string;
  images: number;
  ignoredFiles: number;
  sourceLinks: number;
  explicitMatches: number;
  unresolvedLinks: number;
  invalidLinkLines: number;
};

type UploadState = {
  fileName: string;
  percent: number;
};

const STATUS_LABELS: Record<CatalogImportBatchStatus, string> = {
  mapping: "Needs mapping",
  queued: "Queued",
  processing: "Processing",
  review: "Ready to review",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
};

const STATUS_STYLES: Record<CatalogImportBatchStatus, string> = {
  mapping:
    "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-900",
  queued:
    "bg-sky-50 text-sky-800 ring-sky-200 dark:bg-sky-950/40 dark:text-sky-200 dark:ring-sky-900",
  processing:
    "bg-indigo-50 text-indigo-800 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-200 dark:ring-indigo-900",
  review:
    "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:ring-emerald-900",
  completed:
    "bg-surface-2 text-muted ring-line",
  failed:
    "bg-red-50 text-red-800 ring-red-200 dark:bg-red-950/40 dark:text-red-200 dark:ring-red-900",
  cancelled:
    "bg-surface-2 text-subtle ring-line",
};

function progressPercent(batch: CatalogImportBatchRow): number {
  if (batch.status === "completed") {
    return 100;
  }
  if (batch.total_entries <= 0) {
    return 0;
  }
  return Math.min(
    100,
    Math.round((batch.processed_images / batch.total_entries) * 100),
  );
}

function BatchCard({ batch }: { batch: CatalogImportBatchRow }) {
  const percent = progressPercent(batch);
  const active =
    batch.status === "processing" ||
    batch.status === "queued" ||
    batch.status === "mapping";

  return (
    <Link
      href={`/admin/import-studio/${batch.id}`}
      className={`${adminCard} block p-4 transition hover:-translate-y-0.5 hover:shadow-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300">
            <FileArchive size={19} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-black text-content">
              {batch.archive_name}
            </p>
            <p className="mt-0.5 text-[11px] text-subtle">
              {batch.source_category_name} ·{" "}
              {formatDhakaDateTime(batch.created_at)}
            </p>
          </div>
        </div>
        <span
          className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-black uppercase tracking-wide ring-1 ring-inset ${STATUS_STYLES[batch.status]}`}
        >
          {STATUS_LABELS[batch.status]}
        </span>
      </div>

      <div className="mt-3">
        <div className="flex items-center justify-between text-[11px] text-muted">
          <span>
            {formatNumber(batch.processed_images)} /{" "}
            {formatNumber(batch.total_entries)} images
          </span>
          <span>{percent}%</span>
        </div>
        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2">
          <div
            className={`h-full rounded-full transition-all ${
              batch.status === "failed"
                ? "bg-red-500"
                : batch.status === "review" || batch.status === "completed"
                  ? "bg-emerald-500"
                  : "bg-brand-500"
            }`}
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-subtle">
        <span className="inline-flex items-center gap-1">
          <CheckCircle2 size={11} aria-hidden="true" />
          {formatNumber(
            batch.processed_images -
              batch.failed_images -
              batch.duplicate_images,
          )}{" "}
          drafts
        </span>
        {batch.duplicate_images > 0 && (
          <span>{formatNumber(batch.duplicate_images)} duplicates</span>
        )}
        {batch.failed_images > 0 && (
          <span className="text-red-600 dark:text-red-300">
            {formatNumber(batch.failed_images)} failed
          </span>
        )}
        {batch.ai_enabled && (
          <span className="inline-flex items-center gap-1 text-brand-700 dark:text-brand-300">
            <Sparkles size={11} aria-hidden="true" />
            AI assisted
          </span>
        )}
        {active && (
          <span className="inline-flex items-center gap-1">
            <Clock3 size={11} aria-hidden="true" />
            resumable
          </span>
        )}
        <span className="ml-auto inline-flex items-center gap-1 font-bold text-brand-700 dark:text-brand-300">
          Open <ArrowRight size={11} aria-hidden="true" />
        </span>
      </div>

      {batch.error && (
        <p className="mt-2 line-clamp-2 rounded-lg bg-red-50 px-2 py-1.5 text-[11px] text-red-700 dark:bg-red-950/40 dark:text-red-200">
          {batch.error}
        </p>
      )}
    </Link>
  );
}

export default function ImportStudio({
  batches,
  setupError,
  aiConfigured,
}: {
  batches: CatalogImportBatchRow[];
  setupError: string | null;
  aiConfigured: boolean;
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const linksInputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [linksFile, setLinksFile] = useState<File | null>(null);
  const [useAi, setUseAi] = useState(false);
  const [uploading, setUploading] = useState<UploadState | null>(null);
  const [uploadQueue, setUploadQueue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<UploadResult[]>([]);
  const [dragActive, setDragActive] = useState(false);

  function addFiles(incoming: File[]) {
    setError(null);
    const accepted: File[] = [];
    for (const file of incoming) {
      if (!/\.zip$/i.test(file.name)) {
        setError(`“${file.name}” is not a .zip archive.`);
        continue;
      }
      if (file.size > MAX_ZIP_BYTES) {
        setError(`“${file.name}” is larger than 150 MB.`);
        continue;
      }
      accepted.push(file);
    }
    if (accepted.length === 0) {
      return;
    }
    setFiles((previous) => {
      const names = new Set(previous.map((file) => file.name));
      return [
        ...previous,
        ...accepted.filter((file) => !names.has(file.name)),
      ];
    });
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    addFiles(Array.from(event.target.files ?? []));
    event.target.value = "";
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragActive(false);
    addFiles(Array.from(event.dataTransfer.files));
  }

  function uploadOne(file: File): Promise<UploadResult> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/admin/imports/upload");
      xhr.responseType = "json";

      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable) {
          return;
        }
        setUploading({
          fileName: file.name,
          percent: Math.min(
            99,
            Math.round((event.loaded / event.total) * 100),
          ),
        });
      };

      xhr.onload = () => {
        const body =
          xhr.response && typeof xhr.response === "object"
            ? (xhr.response as Record<string, unknown>)
            : null;
        if (xhr.status >= 200 && xhr.status < 300 && body?.batchId) {
          resolve({
            batchId: String(body.batchId),
            archiveName: String(body.archiveName ?? file.name),
            images: Number(body.images ?? 0),
            ignoredFiles: Number(body.ignoredFiles ?? 0),
            sourceLinks: Number(body.sourceLinks ?? 0),
            explicitMatches: Number(body.explicitMatches ?? 0),
            unresolvedLinks: Array.isArray(body.unresolvedLinks)
              ? body.unresolvedLinks.length
              : 0,
            invalidLinkLines: Array.isArray(body.invalidLinkLines)
              ? body.invalidLinkLines.length
              : 0,
          });
          return;
        }
        reject(
          new Error(
            typeof body?.error === "string"
              ? body.error
              : `Upload failed (${xhr.status}).`,
          ),
        );
      };

      xhr.onerror = () =>
        reject(new Error("Network error while uploading the ZIP."));
      xhr.onabort = () => reject(new Error("Upload cancelled."));

      const data = new FormData();
      data.append("file", file);
      data.append("ai", useAi && aiConfigured ? "true" : "false");
      data.append("links", linksFile ?? "");
      xhr.send(data);
    });
  }

  async function handleUpload() {
    if (files.length === 0 || uploading) {
      return;
    }
    if (linksFile && files.length > 1) {
      setError(
        "Upload one ZIP at a time when a DeliveryHobe links file is attached — the links belong to that single batch.",
      );
      return;
    }
    setError(null);
    setResults([]);
    const uploaded: UploadResult[] = [];

    for (let index = 0; index < files.length; index += 1) {
      const file = files[index];
      setUploadQueue(`${index + 1} of ${files.length}`);
      setUploading({ fileName: file.name, percent: 0 });
      try {
        const result = await uploadOne(file);
        uploaded.push(result);
        setResults([...uploaded]);
        setFiles((previous) =>
          previous.filter((candidate) => candidate.name !== file.name),
        );
        setLinksFile(null);
      } catch (caught) {
        setError(
          caught instanceof Error
            ? caught.message
            : "The ZIP could not be uploaded.",
        );
        break;
      }
    }

    setUploading(null);
    setUploadQueue("");
    if (uploaded.length > 0) {
      router.refresh();
    }
  }

  return (
    <div className="space-y-5">
      {setupError && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100"
        >
          <p className="font-bold">
            The import studio needs migration 041 applied.
          </p>
          <p className="mt-1 text-xs leading-relaxed">
            Apply <code>supabase/migrations/041_catalog_management.sql</code>,
            then reload. Details: {setupError}
          </p>
        </div>
      )}

      <section className={`${adminCard} overflow-hidden`}>
        <div className="grid gap-0 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
          <div className="p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-sm">
                <CloudUpload size={22} aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-lg font-black text-content">
                  Upload product photo ZIPs
                </h2>
                <p className="mt-1 text-sm text-muted">
                  One ZIP can contain up to 500 JPG, PNG or WebP photos. The
                  ZIP filename becomes the top category; each folder becomes a
                  nested subcategory. Attach a DeliveryHobe links file and
                  names, prices, descriptions, tags and stock fill themselves
                  in. Nothing is published until you approve the drafts.
                </p>
              </div>
            </div>

            <div
              onDragOver={(event) => {
                event.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              className={`mt-4 rounded-2xl border-2 border-dashed p-5 text-center transition ${
                dragActive
                  ? "border-brand-500 bg-brand-50/70 dark:bg-brand-950/30"
                  : "border-line bg-surface-2/50"
              }`}
            >
              <Upload
                size={26}
                className="mx-auto text-subtle"
                aria-hidden="true"
              />
              <p className="mt-2 text-sm font-bold text-content">
                Drop ZIP files here, or choose them
              </p>
              <p className="mt-0.5 text-xs text-muted">
                Multiple archives supported · max 150 MB each · up to 500
                images per ZIP
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".zip,application/zip,application/x-zip-compressed"
                multiple
                className="sr-only"
                id="import-zip-files"
                onChange={handleFileChange}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`${adminButtonSecondary} mt-3`}
                disabled={Boolean(uploading)}
              >
                <FileArchive size={15} aria-hidden="true" />
                Choose ZIP files
              </button>
            </div>

            <div className="mt-3 rounded-2xl border border-line bg-surface px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-content">
                    DeliveryHobe product links{" "}
                    <span className="font-semibold text-subtle">(optional)</span>
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
                    A .txt of product links (one per line) or a .csv with{" "}
                    <code>link</code>, optional <code>image</code> and{" "}
                    <code>price</code> columns. Names, prices, descriptions,
                    tags and stock are filled from DeliveryHobe automatically.
                  </p>
                </div>
                <input
                  ref={linksInputRef}
                  type="file"
                  accept=".txt,.csv,text/plain,text/csv"
                  className="sr-only"
                  id="import-links-file"
                  onChange={(event) => {
                    const selected = event.target.files?.[0] ?? null;
                    if (selected && selected.size > 2 * 1024 * 1024) {
                      setError("The links file is larger than 2 MB.");
                      event.target.value = "";
                      return;
                    }
                    setError(null);
                    setLinksFile(selected);
                  }}
                />
                <button
                  type="button"
                  onClick={() => linksInputRef.current?.click()}
                  className={`${adminButtonSecondary} shrink-0`}
                  disabled={Boolean(uploading)}
                >
                  <FileArchive size={14} aria-hidden="true" />
                  {linksFile ? "Change" : "Choose file"}
                </button>
              </div>
              {linksFile && (
                <div className="mt-2 flex items-center gap-2 rounded-xl bg-brand-50/70 px-2.5 py-1.5 text-[11px] font-semibold text-brand-800 dark:bg-brand-950/30 dark:text-brand-200">
                  <FileArchive size={13} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">
                    {linksFile.name}
                  </span>
                  <button
                    type="button"
                    aria-label="Remove links file"
                    onClick={() => setLinksFile(null)}
                    className="rounded p-0.5 hover:opacity-70"
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            {files.length > 0 && (
              <ul className="mt-3 space-y-1.5">
                {files.map((file) => (
                  <li
                    key={file.name}
                    className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2"
                  >
                    <FileArchive
                      size={15}
                      className="shrink-0 text-brand-600"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate text-xs font-semibold text-content">
                      {file.name}
                    </span>
                    <span className="shrink-0 text-[11px] text-subtle">
                      {(file.size / 1024 / 1024).toFixed(1)} MB
                    </span>
                    {!uploading && (
                      <button
                        type="button"
                        aria-label={`Remove ${file.name}`}
                        onClick={() =>
                          setFiles((previous) =>
                            previous.filter(
                              (candidate) => candidate.name !== file.name,
                            ),
                          )
                        }
                        className="rounded p-1 text-subtle hover:text-content"
                      >
                        <X size={13} aria-hidden="true" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {uploading && (
              <div className="mt-3 rounded-xl border border-brand-200 bg-brand-50/70 px-3 py-2.5 dark:border-brand-900 dark:bg-brand-950/30">
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-brand-800 dark:text-brand-200">
                  <span className="truncate">
                    Uploading {uploading.fileName}
                    {uploadQueue ? ` · ${uploadQueue}` : ""}
                  </span>
                  <span>{uploading.percent}%</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/70 dark:bg-black/30">
                  <div
                    className="h-full rounded-full bg-brand-600 transition-all"
                    style={{ width: `${uploading.percent}%` }}
                  />
                </div>
              </div>
            )}

            {error && (
              <p role="alert" className="alert alert-error mt-3">
                <AlertTriangle size={15} aria-hidden="true" />
                {error}
              </p>
            )}

            {results.length > 0 && (
              <div className="mt-3 space-y-1.5">
                {results.map((result) => (
                  <Link
                    key={result.batchId}
                    href={`/admin/import-studio/${result.batchId}`}
                    className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
                  >
                    <CheckCircle2 size={14} aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">
                      {result.archiveName} · {result.images} image
                      {result.images === 1 ? "" : "s"} mapped
                      {result.ignoredFiles > 0
                        ? ` · ${result.ignoredFiles} ignored`
                        : ""}
                      {result.sourceLinks > 0
                        ? ` · ${result.sourceLinks} DeliveryHobe link${
                            result.sourceLinks === 1 ? "" : "s"
                          } loaded`
                        : ""}
                      {result.explicitMatches > 0
                        ? ` · ${result.explicitMatches} photo${
                            result.explicitMatches === 1 ? "" : "s"
                          } matched by file name`
                        : ""}
                      {result.unresolvedLinks > 0
                        ? ` · ${result.unresolvedLinks} link${
                            result.unresolvedLinks === 1 ? "" : "s"
                          } unreadable`
                        : ""}
                    </span>
                    <ArrowRight size={13} aria-hidden="true" />
                  </Link>
                ))}
              </div>
            )}

            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <label className="flex cursor-pointer items-start gap-2 text-xs text-muted">
                <input
                  type="checkbox"
                  checked={useAi && aiConfigured}
                  onChange={(event) => setUseAi(event.target.checked)}
                  disabled={!aiConfigured}
                  className="mt-0.5 h-4 w-4 rounded border-line text-brand-600"
                />
                <span>
                  <span className="font-bold text-content">
                    Use AI recognition
                  </span>
                  <span className="block">
                    {aiConfigured
                      ? "Names and descriptions are suggested from photos. Prices and stock always stay manual."
                      : "Not configured on this server. Basic import works without it."}
                  </span>
                </span>
              </label>

              <button
                type="button"
                onClick={handleUpload}
                disabled={files.length === 0 || Boolean(uploading)}
                className={adminButton}
              >
                {uploading ? (
                  <Loader2
                    size={15}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Upload size={15} aria-hidden="true" />
                )}
                {uploading
                  ? "Uploading…"
                  : `Upload ${files.length || ""} ZIP${files.length === 1 ? "" : "s"}`}
              </button>
            </div>
          </div>

          <aside className="border-t border-line bg-surface-2/40 p-4 sm:p-5 lg:border-l lg:border-t-0">
            <h3 className="text-sm font-black text-content">
              How the ZIP is read
            </h3>
            <ol className="mt-3 space-y-3 text-xs text-muted">
              <li className="flex gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-600 text-[10px] font-black text-white">
                  1
                </span>
                <span>
                  <strong className="text-content">Archive name</strong> defaults
                  to the root category, e.g.{" "}
                  <code>Fresh Vegetables.zip</code>.
                </span>
              </li>
              <li className="flex gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-600 text-[10px] font-black text-white">
                  2
                </span>
                <span>
                  <strong className="text-content">Nested folders</strong> become
                  subcategories in the same order.
                </span>
              </li>
              <li className="flex gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-600 text-[10px] font-black text-white">
                  3
                </span>
                <span>
                  <strong className="text-content">Each valid image</strong>{" "}
                  creates exactly one draft product; duplicate photos are
                  fingerprinted and skipped.
                </span>
              </li>
              <li className="flex gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-600 text-[10px] font-black text-white">
                  4
                </span>
                <span>
                  <strong className="text-content">Review mapping</strong>, start
                  processing, then set prices/stock in the bulk editor before
                  publishing.
                </span>
              </li>
            </ol>

            <div className="mt-4 rounded-xl border border-line bg-surface p-3">
              <p className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide text-muted">
                <FolderTree size={12} aria-hidden="true" />
                Accepted
              </p>
              <p className="mt-1 text-xs text-muted">
                .jpg, .jpeg, .png, .webp · max 12 MB per image · 40 MP · clean
                filenames make the best product names.
              </p>
              <p className="mt-2 flex items-center gap-1.5 text-[11px] text-subtle">
                <ImageIcon size={12} aria-hidden="true" />
                Mac metadata and non-image files are ignored safely.
              </p>
            </div>
          </aside>
        </div>
      </section>

      <section>
        <div className="mb-2 flex items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-content">Import history</h2>
            <p className="text-xs text-muted">
              Every batch is resumable, kept for audit, and protected against
              duplicate uploads by archive fingerprint.
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-surface-2 px-2.5 py-1 text-[11px] font-bold text-muted">
            {formatNumber(batches.length)} batch
            {batches.length === 1 ? "" : "es"}
          </span>
        </div>

        {batches.length === 0 ? (
          <div className={`${adminCard} px-6 py-14 text-center`}>
            <FileArchive
              size={30}
              className="mx-auto text-subtle"
              aria-hidden="true"
            />
            <p className="mt-3 text-sm font-bold text-content">
              No imports yet
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs text-muted">
              Upload your first photo ZIP above. The studio will map folders to
              categories and create drafts for your review.
            </p>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {batches.map((batch) => (
              <BatchCard key={batch.id} batch={batch} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

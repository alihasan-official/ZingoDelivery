"use client";

import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Globe2,
  History,
  KeyRound,
  Link2,
  Loader2,
  PencilLine,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  deleteWebsiteSource,
  saveWebsiteSource,
  startDeliveryHobeCategoryScan,
  startWebsiteScan,
  startWebsiteSync,
  type WebsiteSourceInput,
} from "@/app/admin/catalogue/website-importer/actions";
import {
  isActiveWebsiteJob,
  type WebsiteImportJobView,
  type WebsiteImportSourceView,
} from "@/lib/website-import/adminTypes";
import {
  adminButton,
  adminButtonDanger,
  adminButtonSecondary,
  adminCard,
  adminInput,
  adminLabel,
} from "@/lib/ui/admin";
import { formatDhakaDateTime, formatNumber } from "@/lib/utils/format";

type CategoryOption = {
  id: string;
  name: string;
  depth: number;
  pathLabel: string;
};

type Feedback = { error: string | null; success: string | null };

const STATUS_STYLES: Record<string, string> = {
  review:
    "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:ring-emerald-900",
  completed:
    "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:ring-emerald-900",
  failed:
    "bg-red-50 text-red-800 ring-red-200 dark:bg-red-950/40 dark:text-red-200 dark:ring-red-900",
  cancelled:
    "bg-surface-2 text-subtle ring-line",
  importing:
    "bg-indigo-50 text-indigo-800 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-200 dark:ring-indigo-900",
  queued:
    "bg-sky-50 text-sky-800 ring-sky-200 dark:bg-sky-950/40 dark:text-sky-200 dark:ring-sky-900",
  discovering:
    "bg-sky-50 text-sky-800 ring-sky-200 dark:bg-sky-950/40 dark:text-sky-200 dark:ring-sky-900",
  extracting:
    "bg-sky-50 text-sky-800 ring-sky-200 dark:bg-sky-950/40 dark:text-sky-200 dark:ring-sky-900",
};

function JobBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wide ring-1 ring-inset ${
        STATUS_STYLES[status] ?? "bg-surface-2 text-muted ring-line"
      }`}
    >
      {status.replaceAll("_", " ")}
    </span>
  );
}

const JOB_TYPE_LABELS: Record<string, string> = {
  scan: "Scan",
  import: "Import",
  sync: "Sync",
};

function SourceForm({
  existing,
  categoryTree,
  credentialsConfigured,
  onClose,
  onSaved,
}: {
  existing: WebsiteImportSourceView | null;
  categoryTree: CategoryOption[];
  credentialsConfigured: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [authType, setAuthType] = useState(existing?.auth_type ?? "none");
  const [downloadImages, setDownloadImages] = useState(
    existing?.download_images ?? true,
  );
  const [autoSync, setAutoSync] = useState(existing?.auto_sync_enabled ?? false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (key: string) => String(form.get(key) ?? "").trim();
    const number = (key: string, fallback: number) => {
      const value = Number(form.get(key));
      return Number.isFinite(value) ? value : fallback;
    };
    const checked = (key: string) => form.get(key) === "on";

    const input: WebsiteSourceInput = {
      id: existing?.id,
      label: text("label"),
      sourceUrl: existing?.source_url ?? text("sourceUrl"),
      discoveryMode: text("discoveryMode") as WebsiteSourceInput["discoveryMode"],
      authType,
      authUsername: text("authUsername"),
      authHeaderName: text("authHeaderName"),
      authSecret: text("authSecret"),
      clearSecret: checked("clearSecret"),
      userAgent: text("userAgent"),
      authorizationConfirmed: checked("authorizationConfirmed"),
      respectRobots: checked("respectRobots"),
      includeOutOfStock: checked("includeOutOfStock"),
      downloadImages: checked("downloadImages"),
      maxImagesPerProduct: number("maxImagesPerProduct", 6),
      maxCategories: number("maxCategories", 100),
      maxProducts: number("maxProducts", 500),
      maxPages: number("maxPages", 1200),
      requestDelayMs: number("requestDelayMs", 300),
      defaultProductStatus: text("defaultProductStatus") === "published" ? "published" : "draft",
      currency: text("currency") || "BDT",
      currencyRate: number("currencyRate", 1),
      priceMarkupPercent: number("priceMarkupPercent", 0),
      defaultCategoryId: text("defaultCategoryId") || null,
      autoSyncEnabled: checked("autoSyncEnabled"),
      syncIntervalHours: number("syncIntervalHours", 24),
      syncCreateNew: checked("syncCreateNew"),
      syncUpdatePrice: checked("syncUpdatePrice"),
      syncUpdateDetails: checked("syncUpdateDetails"),
      syncUpdateImages: checked("syncUpdateImages"),
    };

    startTransition(async () => {
      const result = await saveWebsiteSource(input);
      if (result.error) {
        setError(result.error);
        return;
      }
      setError(null);
      onSaved(
        existing
          ? "Source website settings saved."
          : "Source website added. Start a scan to discover its catalogue.",
      );
    });
  }

  return (
    <form onSubmit={submit} className={`${adminCard} p-4`}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-black text-content">
            {existing ? "Edit source website" : "Add a source website"}
          </h2>
          <p className="mt-1 text-xs text-muted">
            Only add a website you are authorized to import from. The importer
            identifies itself and respects the site&apos;s crawl rules.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close source form"
          className="rounded-lg p-1.5 text-muted hover:bg-surface-2"
        >
          <X size={17} aria-hidden="true" />
        </button>
      </div>

      {error && (
        <p className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <div>
            <label className={adminLabel} htmlFor="website-source-url">
              Source website URL
            </label>
            <input
              id="website-source-url"
              name="sourceUrl"
              type="url"
              required={!existing}
              disabled={Boolean(existing)}
              defaultValue={existing?.source_url ?? ""}
              placeholder="https://supplier.example.com"
              className={adminInput}
            />
            {existing && (
              <p className="mt-1 text-[11px] text-subtle">
                The website identity cannot change after creation. Add a new
                source for a different site.
              </p>
            )}
          </div>

          <div>
            <label className={adminLabel} htmlFor="website-source-label">
              Label (optional)
            </label>
            <input
              id="website-source-label"
              name="label"
              defaultValue={existing?.label ?? ""}
              placeholder="e.g. Chittagong supplier"
              className={adminInput}
            />
          </div>

          <div>
            <label className={adminLabel} htmlFor="website-discovery-mode">
              Discovery mode
            </label>
            <select
              id="website-discovery-mode"
              name="discoveryMode"
              defaultValue={existing?.discovery_mode ?? "auto"}
              className={adminInput}
            >
              <option value="auto">Auto-detect (recommended)</option>
              <option value="shopify">Shopify</option>
              <option value="woocommerce">WooCommerce</option>
              <option value="generic">Generic website crawl</option>
            </select>
          </div>

          <div>
            <label className={adminLabel} htmlFor="website-default-category">
              Fallback destination category
            </label>
            <select
              id="website-default-category"
              name="defaultCategoryId"
              defaultValue={existing?.default_category_id ?? ""}
              className={adminInput}
            >
              <option value="">Auto-create categories from the source</option>
              {categoryTree.map((category) => (
                <option key={category.id} value={category.id}>
                  {"— ".repeat(category.depth)}
                  {category.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={adminLabel} htmlFor="website-currency">
                Source currency
              </label>
              <input
                id="website-currency"
                name="currency"
                defaultValue={existing?.currency ?? "BDT"}
                maxLength={8}
                className={adminInput}
              />
            </div>
            <div>
              <label className={adminLabel} htmlFor="website-currency-rate">
                Rate to BDT
              </label>
              <input
                id="website-currency-rate"
                name="currencyRate"
                type="number"
                min="0.000001"
                step="0.000001"
                defaultValue={existing?.currency_rate ?? 1}
                className={adminInput}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={adminLabel} htmlFor="website-markup">
                Price markup %
              </label>
              <input
                id="website-markup"
                name="priceMarkupPercent"
                type="number"
                min="-99"
                max="1000"
                step="0.01"
                defaultValue={existing?.price_markup_percent ?? 0}
                className={adminInput}
              />
            </div>
            <div>
              <label className={adminLabel} htmlFor="website-default-status">
                Imported product status
              </label>
              <select
                id="website-default-status"
                name="defaultProductStatus"
                defaultValue={existing?.default_product_status ?? "draft"}
                className={adminInput}
              >
                <option value="draft">Draft — safest</option>
                <option value="published">Published if price is above zero</option>
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-line p-3">
            <label className="flex items-start gap-2 text-xs font-semibold text-content">
              <input
                type="checkbox"
                name="authorizationConfirmed"
                defaultChecked={
                  Boolean(existing?.authorization_confirmed_at)
                }
                className="mt-0.5"
              />
              <span>
                I confirm I am authorized to copy this website&apos;s catalogue
                into ZingoDelivery.
                {existing?.authorization_confirmed_at && (
                  <span className="block text-[11px] font-normal text-muted">
                    Confirmed{" "}
                    {formatDhakaDateTime(existing.authorization_confirmed_at)}
                  </span>
                )}
              </span>
            </label>
          </div>
        </div>

        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={adminLabel} htmlFor="website-max-products">
                Max products
              </label>
              <input
                id="website-max-products"
                name="maxProducts"
                type="number"
                min="1"
                max="5000"
                defaultValue={existing?.max_products ?? 500}
                className={adminInput}
              />
            </div>
            <div>
              <label className={adminLabel} htmlFor="website-max-categories">
                Max categories
              </label>
              <input
                id="website-max-categories"
                name="maxCategories"
                type="number"
                min="1"
                max="500"
                defaultValue={existing?.max_categories ?? 100}
                className={adminInput}
              />
            </div>
            <div>
              <label className={adminLabel} htmlFor="website-max-pages">
                Max pages
              </label>
              <input
                id="website-max-pages"
                name="maxPages"
                type="number"
                min="10"
                max="10000"
                defaultValue={existing?.max_pages ?? 1200}
                className={adminInput}
              />
            </div>
            <div>
              <label className={adminLabel} htmlFor="website-max-images">
                Max images / product
              </label>
              <input
                id="website-max-images"
                name="maxImagesPerProduct"
                type="number"
                min="1"
                max="20"
                defaultValue={existing?.max_images_per_product ?? 6}
                className={adminInput}
              />
            </div>
            <div>
              <label className={adminLabel} htmlFor="website-delay">
                Request delay (ms)
              </label>
              <input
                id="website-delay"
                name="requestDelayMs"
                type="number"
                min="0"
                max="5000"
                step="50"
                defaultValue={existing?.request_delay_ms ?? 300}
                className={adminInput}
              />
            </div>
            <div>
              <label className={adminLabel} htmlFor="website-sync-interval">
                Sync interval (hours)
              </label>
              <input
                id="website-sync-interval"
                name="syncIntervalHours"
                type="number"
                min="1"
                max="720"
                defaultValue={existing?.sync_interval_hours ?? 24}
                className={adminInput}
              />
            </div>
          </div>

          <div>
            <label className={adminLabel} htmlFor="website-user-agent">
              Custom user agent (optional)
            </label>
            <input
              id="website-user-agent"
              name="userAgent"
              defaultValue={existing?.user_agent ?? ""}
              placeholder="Leave blank for the importer's identified user agent"
              className={adminInput}
            />
          </div>

          <div className="grid gap-2 text-xs">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                name="respectRobots"
                defaultChecked={existing?.respect_robots ?? true}
              />
              Respect robots.txt crawl rules
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                name="includeOutOfStock"
                defaultChecked={existing?.include_out_of_stock ?? true}
              />
              Include out-of-stock products in the scan
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                name="downloadImages"
                defaultChecked={downloadImages}
                onChange={(event) => setDownloadImages(event.target.checked)}
              />
              Copy product images into ZingoDelivery storage
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                name="autoSyncEnabled"
                defaultChecked={autoSync}
                onChange={(event) => setAutoSync(event.target.checked)}
              />
              Automatically synchronize on a schedule
            </label>
          </div>

          <div className="rounded-xl border border-line bg-surface-2/50 p-3">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-muted">
              Sync behaviour{autoSync ? "" : " (used when auto-sync is enabled)"}
            </p>
            <div
              className={`grid gap-2 text-xs ${autoSync ? "" : "opacity-70"}`}
            >
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  name="syncCreateNew"
                  defaultChecked={existing?.sync_create_new ?? false}
                />
                Create new products found on the source
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  name="syncUpdatePrice"
                  defaultChecked={existing?.sync_update_price ?? true}
                />
                Update prices
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  name="syncUpdateDetails"
                  defaultChecked={existing?.sync_update_details ?? false}
                />
                Update names, descriptions, brands and tags
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  name="syncUpdateImages"
                  defaultChecked={existing?.sync_update_images ?? false}
                />
                Update images
              </label>
            </div>
          </div>

          <div className="rounded-xl border border-line p-3">
            <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-muted">
              <KeyRound size={13} aria-hidden="true" />
              Authorized access (optional)
            </p>
            <select
              value={authType}
              onChange={(event) =>
                setAuthType(event.target.value as WebsiteSourceInput["authType"])
              }
              className={adminInput}
              aria-label="Authorized access method"
            >
              <option value="none">No access credential</option>
              <option value="basic">HTTP Basic username and password</option>
              <option value="bearer">Bearer token</option>
              <option value="header">Custom request header</option>
            </select>

            {authType !== "none" && (
              <div className="mt-3 space-y-3">
                {!credentialsConfigured && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] font-semibold text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100">
                    WEBSITE_IMPORT_SECRET_KEY is not configured, so storing a
                    credential is disabled until the server key is added.
                  </p>
                )}
                {authType === "basic" && (
                  <div>
                    <label className={adminLabel} htmlFor="website-auth-username">
                      Username
                    </label>
                    <input
                      id="website-auth-username"
                      name="authUsername"
                      defaultValue={existing?.auth_username ?? ""}
                      className={adminInput}
                    />
                  </div>
                )}
                {authType === "header" && (
                  <div>
                    <label className={adminLabel} htmlFor="website-auth-header">
                      Header name
                    </label>
                    <input
                      id="website-auth-header"
                      name="authHeaderName"
                      defaultValue={existing?.auth_header_name ?? ""}
                      placeholder="X-Api-Key"
                      className={adminInput}
                    />
                  </div>
                )}
                <div>
                  <label className={adminLabel} htmlFor="website-auth-secret">
                    Credential
                  </label>
                  <input
                    id="website-auth-secret"
                    name="authSecret"
                    type="password"
                    autoComplete="new-password"
                    placeholder={
                      existing?.has_stored_secret
                        ? "Stored securely — leave blank to keep"
                        : "Enter the access credential"
                    }
                    className={adminInput}
                  />
                </div>
                {existing?.has_stored_secret && (
                  <label className="flex items-center gap-2 text-xs">
                    <input type="checkbox" name="clearSecret" />
                    Remove the stored credential
                  </label>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line pt-4">
        <button type="submit" disabled={pending} className={adminButton}>
          {pending ? (
            <Loader2 size={15} className="animate-spin" aria-hidden="true" />
          ) : (
            <CheckCircle2 size={15} aria-hidden="true" />
          )}
          {pending ? "Saving…" : existing ? "Save changes" : "Add source website"}
        </button>
        <button
          type="button"
          onClick={onClose}
          className={adminButtonSecondary}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

/**
 * DeliveryHobe-only quick flow: paste category links (one per line) and
 * the importer fetches every product in those categories. Imported
 * DeliveryHobe products are published immediately with stock shown.
 */
function DeliveryHobeCategoryImport({
  onFeedback,
}: {
  onFeedback: (feedback: Feedback) => void;
}) {
  const router = useRouter();
  const [links, setLinks] = useState("");
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await startDeliveryHobeCategoryScan(links);
      if (result.error || !result.jobId) {
        onFeedback({
          error:
            result.error ??
            (result.unresolvedSlugs.length > 0
              ? `Could not find these on DeliveryHobe: ${result.unresolvedSlugs.join(", ")}`
              : "The category scan could not start."),
          success: null,
        });
        return;
      }
      const skipped =
        result.unresolvedSlugs.length > 0
          ? ` Skipped (not found on DeliveryHobe): ${result.unresolvedSlugs.join(", ")}.`
          : "";
      onFeedback({
        error: null,
        success: `Fetching every product in ${result.categoryNames.join(", ")}…${skipped}`,
      });
      router.push(`/admin/catalogue/website-importer/${result.jobId}`);
    });
  }

  return (
    <form onSubmit={submit} className={`${adminCard} p-4`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300">
            <Link2 size={19} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-black text-content">
              Import DeliveryHobe categories by link
            </p>
            <p className="mt-0.5 text-xs text-muted">
              Paste one DeliveryHobe category link per line. Every product in
              those categories is fetched with its images and details, then
              published on your store with stock shown.
            </p>
          </div>
        </div>
      </div>

      <label className={`${adminLabel} mt-4`} htmlFor="deliveryhobe-category-links">
        DeliveryHobe category links
      </label>
      <textarea
        id="deliveryhobe-category-links"
        value={links}
        onChange={(event) => setLinks(event.target.value)}
        rows={4}
        className={`${adminInput} w-full resize-y`}
        placeholder={
          "https://www.deliveryhobe.com/category/Lighters_O5MAZ\nhttps://www.deliveryhobe.com/category/Tong-and-Smokestore_7ZUT-"
        }
      />
      <p className="mt-1 text-[11px] text-muted">
        Only deliveryhobe.com category links are accepted here — this flow is
        built for DeliveryHobe only.
      </p>

      <div className="mt-4">
        <button type="submit" disabled={pending || !links.trim()} className={adminButton}>
          {pending ? (
            <Loader2 size={15} className="animate-spin" aria-hidden="true" />
          ) : (
            <CheckCircle2 size={15} aria-hidden="true" />
          )}
          {pending ? "Resolving categories…" : "Fetch these categories"}
        </button>
      </div>
    </form>
  );
}

function SourceCard({
  source,
  activeJob,
  onEdit,
  onFeedback,
}: {
  source: WebsiteImportSourceView;
  activeJob: WebsiteImportJobView | null;
  onEdit: () => void;
  onFeedback: (feedback: Feedback) => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);

  async function scan() {
    setBusy("scan");
    const result = await startWebsiteScan(source.id);
    setBusy(null);
    if (result.error || !result.jobId) {
      onFeedback({
        error: result.error ?? "The scan could not start.",
        success: null,
      });
      return;
    }
    onFeedback({ error: null, success: "Scan queued." });
    router.push(`/admin/catalogue/website-importer/${result.jobId}`);
  }

  async function sync() {
    setBusy("sync");
    const result = await startWebsiteSync(source.id);
    setBusy(null);
    if (result.error || !result.jobId) {
      onFeedback({
        error: result.error ?? "The sync could not start.",
        success: null,
      });
      return;
    }
    onFeedback({ error: null, success: "Synchronization queued." });
    router.push(`/admin/catalogue/website-importer/${result.jobId}`);
  }

  async function remove() {
    if (
      !window.confirm(
        `Delete ${source.label || source.source_host} and all of its import history? Imported products stay in your catalogue.`,
      )
    ) {
      return;
    }
    setBusy("delete");
    const result = await deleteWebsiteSource(source.id);
    setBusy(null);
    if (result.error) {
      onFeedback({ error: result.error, success: null });
      return;
    }
    onFeedback({ error: null, success: result.success });
    router.refresh();
  }

  return (
    <div className={`${adminCard} p-4`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300">
            <Globe2 size={19} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-black text-content">
              {source.label || source.source_host}
            </p>
            <a
              href={source.source_url}
              target="_blank"
              rel="noreferrer"
              className="mt-0.5 inline-flex max-w-full items-center gap-1 truncate text-[11px] text-muted hover:text-brand-600"
            >
              {source.source_url}
              <ExternalLink size={11} aria-hidden="true" />
            </a>
            <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] font-bold uppercase tracking-wide">
              <span className="rounded-full bg-surface-2 px-2 py-0.5 text-muted ring-1 ring-inset ring-line">
                {source.discovery_mode}
              </span>
              <span className="rounded-full bg-surface-2 px-2 py-0.5 text-muted ring-1 ring-inset ring-line">
                {source.currency} × {source.currency_rate}
              </span>
              {source.auto_sync_enabled ? (
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:ring-emerald-900">
                  auto-sync every {source.sync_interval_hours}h
                </span>
              ) : (
                <span className="rounded-full bg-surface-2 px-2 py-0.5 text-muted ring-1 ring-inset ring-line">
                  manual sync
                </span>
              )}
              {source.has_stored_secret && (
                <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-muted ring-1 ring-inset ring-line">
                  <ShieldCheck size={10} aria-hidden="true" />
                  access credential
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {activeJob ? (
            <Link
              href={`/admin/catalogue/website-importer/${activeJob.id}`}
              className={adminButton}
            >
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              Open running job
            </Link>
          ) : (
            <button
              type="button"
              onClick={scan}
              disabled={busy !== null}
              className={adminButton}
            >
              {busy === "scan" ? (
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              ) : (
                <Play size={14} aria-hidden="true" />
              )}
              Scan now
            </button>
          )}
          <button
            type="button"
            onClick={sync}
            disabled={busy !== null || Boolean(activeJob)}
            className={adminButtonSecondary}
          >
            {busy === "sync" ? (
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw size={14} aria-hidden="true" />
            )}
            Sync now
          </button>
          <button
            type="button"
            onClick={onEdit}
            className={adminButtonSecondary}
          >
            <PencilLine size={14} aria-hidden="true" />
            Edit
          </button>
          <button
            type="button"
            onClick={remove}
            disabled={busy !== null || Boolean(activeJob)}
            className={adminButtonDanger}
            aria-label="Delete source website"
          >
            {busy === "delete" ? (
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 size={14} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] text-muted sm:grid-cols-4">
        <div>
          <p className="font-bold uppercase tracking-wide text-subtle">Last scan</p>
          <p className="mt-0.5">{formatDhakaDateTime(source.last_scan_at)}</p>
        </div>
        <div>
          <p className="font-bold uppercase tracking-wide text-subtle">Last sync</p>
          <p className="mt-0.5">{formatDhakaDateTime(source.last_sync_at)}</p>
        </div>
        <div>
          <p className="font-bold uppercase tracking-wide text-subtle">Next sync</p>
          <p className="mt-0.5">{formatDhakaDateTime(source.next_sync_at)}</p>
        </div>
        <div>
          <p className="font-bold uppercase tracking-wide text-subtle">Limits</p>
          <p className="mt-0.5">
            {formatNumber(source.max_products)} products ·{" "}
            {formatNumber(source.max_pages)} pages
          </p>
        </div>
      </div>

      {source.last_error && (
        <p className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          {source.last_error}
        </p>
      )}

      {activeJob && (
        <div className="mt-3 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-100">
          <p className="font-bold">
            {JOB_TYPE_LABELS[activeJob.job_type] ?? activeJob.job_type} running ·{" "}
            {activeJob.stage || activeJob.status}
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/60 dark:bg-slate-900/40">
            <div
              className="h-full rounded-full bg-sky-500"
              style={{ width: `${Math.max(2, activeJob.progress)}%` }}
            />
          </div>
        </div>
      )}

      <p className="mt-3 flex items-center gap-1 text-[11px] text-subtle">
        <History size={12} aria-hidden="true" />
        Added {formatDhakaDateTime(source.created_at)}
      </p>
    </div>
  );
}

export default function WebsiteImporter({
  sources,
  jobs,
  categoryTree,
  credentialsConfigured,
}: {
  sources: WebsiteImportSourceView[];
  jobs: WebsiteImportJobView[];
  categoryTree: CategoryOption[];
  credentialsConfigured: boolean;
}) {
  const router = useRouter();
  const [formOpen, setFormOpen] = useState(sources.length === 0);
  const [editing, setEditing] = useState<WebsiteImportSourceView | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [formVersion, setFormVersion] = useState(0);

  const sourcesById = new Map(sources.map((source) => [source.id, source]));
  const activeBySource = new Map<string, WebsiteImportJobView>();
  for (const job of jobs) {
    if (isActiveWebsiteJob(job) && !activeBySource.has(job.source_id)) {
      activeBySource.set(job.source_id, job);
    }
  }

  function openNew() {
    setEditing(null);
    setFeedback(null);
    setFormOpen(true);
    setFormVersion((version) => version + 1);
  }

  function openEdit(source: WebsiteImportSourceView) {
    setEditing(source);
    setFeedback(null);
    setFormOpen(true);
    setFormVersion((version) => version + 1);
  }

  function saved(message: string) {
    setFeedback({ error: null, success: message });
    setFormOpen(false);
    setEditing(null);
    router.refresh();
  }

  return (
    <div className="space-y-5">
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

      {!credentialsConfigured && sources.some((source) => source.auth_type !== "none") && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100">
          <p className="font-bold">Authorized-access credentials cannot be used yet.</p>
          <p className="mt-1">
            Set <code className="font-mono">WEBSITE_IMPORT_SECRET_KEY</code> (at
            least 32 characters) in the server environment, then edit the source
            and re-enter its credential.
          </p>
        </div>
      )}

      <DeliveryHobeCategoryImport onFeedback={setFeedback} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-black uppercase tracking-wide text-muted">
            Source websites
          </h2>
          <p className="text-xs text-muted">
            {sources.length === 0
              ? "Add your first authorized supplier website."
              : `${sources.length} source website${sources.length === 1 ? "" : "s"} configured.`}
          </p>
        </div>
        {!formOpen && (
          <button type="button" onClick={openNew} className={adminButton}>
            <Plus size={15} aria-hidden="true" />
            Add source website
          </button>
        )}
      </div>

      {formOpen && (
        <SourceForm
          key={`${editing?.id ?? "new"}-${formVersion}`}
          existing={editing}
          categoryTree={categoryTree}
          credentialsConfigured={credentialsConfigured}
          onClose={() => {
            setFormOpen(false);
            setEditing(null);
          }}
          onSaved={saved}
        />
      )}

      {sources.length === 0 && !formOpen ? (
        <div className={`${adminCard} p-6 text-center`}>
          <Globe2
            size={26}
            className="mx-auto text-brand-600"
            aria-hidden="true"
          />
          <p className="mt-2 text-sm font-bold text-content">
            No source websites yet
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-muted">
            Add the supplier website you are authorized to import. The importer
            will discover nested categories, products and all product images.
          </p>
          <button type="button" onClick={openNew} className={`${adminButton} mt-4`}>
            <Plus size={15} aria-hidden="true" />
            Add source website
          </button>
        </div>
      ) : (
        <div className="grid gap-3 xl:grid-cols-2">
          {sources.map((source) => (
            <SourceCard
              key={source.id}
              source={source}
              activeJob={activeBySource.get(source.id) ?? null}
              onEdit={() => openEdit(source)}
              onFeedback={setFeedback}
            />
          ))}
        </div>
      )}

      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-sm font-black uppercase tracking-wide text-muted">
            Import history
          </h2>
          <span className="text-xs text-muted">
            {jobs.length === 0 ? "No jobs yet" : `${jobs.length} recent job${jobs.length === 1 ? "" : "s"}`}
          </span>
        </div>

        {jobs.length === 0 ? (
          <div className={`${adminCard} p-5 text-center text-xs text-muted`}>
            Scan results, imports and automatic synchronizations appear here.
          </div>
        ) : (
          <div className={`${adminCard} overflow-hidden`}>
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-xs">
                <thead className="bg-surface-2 text-[10px] font-black uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-3 py-2">Job</th>
                    <th className="px-3 py-2">Source</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Progress</th>
                    <th className="px-3 py-2">Result</th>
                    <th className="px-3 py-2">Started</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {jobs.map((job) => (
                    <tr key={job.id} className="border-t border-line">
                      <td className="px-3 py-2 font-bold text-content">
                        {JOB_TYPE_LABELS[job.job_type] ?? job.job_type}
                        {job.parent_job_id && (
                          <span className="ml-1 text-[10px] font-normal text-subtle">
                            from scan
                          </span>
                        )}
                      </td>
                      <td className="max-w-[160px] truncate px-3 py-2 text-muted">
                        {sourcesById.get(job.source_id)
                          ? sourcesById.get(job.source_id)?.label ||
                            sourcesById.get(job.source_id)?.source_host
                          : "Deleted source"}
                      </td>
                      <td className="px-3 py-2">
                        <JobBadge status={job.status} />
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1.5">
                          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-surface-2">
                            <div
                              className="h-full rounded-full bg-brand-500"
                              style={{ width: `${Math.max(2, job.progress)}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-bold text-muted">
                            {job.progress}%
                          </span>
                        </div>
                      </td>
                      <td className="max-w-[220px] px-3 py-2 text-muted">
                        <span className="line-clamp-2">
                          {job.error ||
                            job.summary ||
                            job.stage ||
                            `${formatNumber(job.products_found)} products`}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-muted">
                        {formatDhakaDateTime(job.created_at)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <Link
                          href={`/admin/catalogue/website-importer/${job.id}`}
                          className="font-bold text-brand-600 hover:underline"
                        >
                          Open
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

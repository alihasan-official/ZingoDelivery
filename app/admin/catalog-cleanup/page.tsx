import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FolderTree,
  Package,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import CatalogCleanupForm from "@/components/admin/catalogue/CatalogCleanupForm";
import PageHeader from "@/components/admin/PageHeader";
import { requireAdmin } from "@/lib/auth/require-admin";
import type { DuplicateProductGroup } from "@/lib/catalog/cleanup";
import { loadCatalogCleanupData } from "@/lib/catalog/cleanupServer";
import { adminButtonSecondary, adminCard } from "@/lib/ui/admin";
import { formatBdt, formatNumber } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Catalog cleanup · Zingo Admin" };

const PREVIEW_DUPLICATE_GROUPS = 12;
const PREVIEW_PRODUCT_MOVES = 15;

function StatCard({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: string;
  hint: string;
  tone?: "default" | "warning" | "success";
}) {
  const toneClass =
    tone === "warning"
      ? "border-amber-200 bg-amber-50/70 dark:border-amber-900/50 dark:bg-amber-950/30"
      : tone === "success"
        ? "border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/50 dark:bg-emerald-950/30"
        : "";

  return (
    <div className={`${adminCard} border p-4 ${toneClass}`}>
      <p className="text-[10px] font-black uppercase tracking-[0.14em] text-subtle">
        {label}
      </p>
      <p className="mt-1 text-2xl font-black tracking-tight text-content">
        {value}
      </p>
      <p className="mt-1 text-xs text-muted">{hint}</p>
    </div>
  );
}

function DuplicateGroupCard({ group }: { group: DuplicateProductGroup }) {
  return (
    <li className="rounded-xl border border-line bg-surface-2/40 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 truncate text-sm font-bold text-content">
          {group.keep.name}
        </p>
        {group.priceMismatch && (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
            price differs
          </span>
        )}
        {group.stockWarning && (
          <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-red-700 dark:bg-red-950/60 dark:text-red-300">
            duplicate has stock
          </span>
        )}
      </div>

      <div className="mt-2 space-y-1 text-xs text-muted">
        <p>
          <span className="font-bold text-emerald-700 dark:text-emerald-400">
            Keep
          </span>{" "}
          {group.keep.categoryName} · {group.keep.status} ·{" "}
          {formatBdt(group.keep.selling_price)} · stock{" "}
          {formatNumber(group.keep.availableStock)} · combined stock{" "}
          {formatNumber(group.combinedStock)} · confidence{" "}
          {Math.round(group.confidence)}%
        </p>
        {group.drops.map((drop) => (
          <p key={drop.id}>
            <span className="font-bold text-red-600 dark:text-red-400">
              Archive
            </span>{" "}
            {drop.categoryName} · {drop.status} ·{" "}
            {formatBdt(drop.selling_price)} · stock{" "}
            {formatNumber(drop.availableStock)}
          </p>
        ))}
        {group.bestImageUrl && (
          <p className="truncate text-[10px] text-subtle">
            Best image: {group.bestImageUrl.slice(0, 80)}…
          </p>
        )}
      </div>
    </li>
  );
}

export default async function AdminCatalogCleanupPage() {
  const { supabase } = await requireAdmin();
  const { plan, error } = await loadCatalogCleanupData(supabase);

  if (!plan) {
    return (
      <div>
        <PageHeader
          eyebrow="Catalog"
          title="Automatic catalog cleanup"
          description="One curated main-category taxonomy, with duplicate categories and products collapsed automatically."
        />
        <div className={`${adminCard} border border-amber-200 bg-amber-50/60 p-5 dark:border-amber-900/50 dark:bg-amber-950/30`}>
          <h2 className="flex items-center gap-2 text-base font-black text-content">
            <AlertTriangle size={18} aria-hidden="true" />
            Database setup required
          </h2>
          <p className="mt-2 max-w-3xl text-sm text-muted">
            Catalog cleanup needs migration{" "}
            <code className="rounded bg-surface-2 px-1 py-0.5 font-mono text-xs">
              051_catalog_taxonomy_cleanup.sql
            </code>
            . Apply the pending Supabase migrations (for example with{" "}
            <code className="rounded bg-surface-2 px-1 py-0.5 font-mono text-xs">
              node scripts/apply-migrations.mjs
            </code>
            ), then reload this page.
          </p>
          {error && (
            <p className="mt-3 rounded-xl border border-amber-300 bg-surface p-3 text-xs text-amber-800 dark:border-amber-800 dark:text-amber-200">
              {error}
            </p>
          )}
        </div>
      </div>
    );
  }

  const { stats } = plan;
  const activeMainCategories = plan.mainCategories.filter(
    (main) => main.categoryCount > 0 || main.productCount > 0,
  );
  const duplicatePreview = plan.duplicateProducts.slice(
    0,
    PREVIEW_DUPLICATE_GROUPS,
  );
  const movePreview = plan.productMoves.slice(0, PREVIEW_PRODUCT_MOVES);
  const alreadyClean =
    stats.categoriesToMerge === 0 &&
    stats.duplicateProductsToArchive === 0 &&
    stats.productsToMove === 0;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Catalog"
        title="Automatic catalog cleanup"
        description="A deterministic main-category taxonomy, plus previewed merges for duplicate categories and archived duplicates for duplicate products. Review the plan, then apply it in one click."
        action={
          <Link href="/admin/categories" className={adminButtonSecondary}>
            <FolderTree size={15} aria-hidden="true" />
            Category management
          </Link>
        }
      />

      {alreadyClean ? (
        <div className={`${adminCard} border border-emerald-200 bg-emerald-50/60 p-5 dark:border-emerald-900/50 dark:bg-emerald-950/30`}>
          <h2 className="flex items-center gap-2 text-base font-black text-content">
            <CheckCircle2 size={18} aria-hidden="true" />
            Catalog is already clean
          </h2>
          <p className="mt-1 text-sm text-muted">
            Every main aisle has one root, no duplicate products were found, and
            no products are misfiled. New imports are matched against the same
            taxonomy, so this page stays green until the data drifts again.
          </p>
        </div>
      ) : (
        <CatalogCleanupForm />
      )}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Categories"
          value={`${formatNumber(stats.categoryCountBefore)} → ${formatNumber(
            stats.categoryCountAfter,
          )}`}
          hint={`${formatNumber(
            stats.categoriesToMerge,
          )} duplicate categories will merge into the main aisles.`}
          tone={stats.categoriesToMerge > 0 ? "warning" : "success"}
        />
        <StatCard
          label="Duplicate products"
          value={formatNumber(stats.duplicateProductsToArchive)}
          hint={`Across ${formatNumber(
            stats.duplicateGroups,
          )} duplicate groups. Archived products are hidden, not deleted.`}
          tone={
            stats.duplicateProductsToArchive > 0 ? "warning" : "success"
          }
        />
        <StatCard
          label="Misfiled products"
          value={formatNumber(stats.productsToMove)}
          hint="Products moved to the aisle their name and current category agree on."
        />
        <StatCard
          label="Main categories"
          value={formatNumber(stats.mainCategoryCount)}
          hint={`${formatNumber(
            stats.adoptedRoots,
          )} existing roots adopted, ${formatNumber(
            stats.newRoots,
          )} to create.`}
        />
      </section>

      <section className={`${adminCard} overflow-hidden`}>
        <div className="border-b border-line p-4">
          <h2 className="flex items-center gap-2 text-base font-black text-content">
            <Sparkles size={17} aria-hidden="true" />
            Proposed main categories
          </h2>
          <p className="mt-1 text-sm text-muted">
            One root per aisle. Existing roots keep their id and slug when they
            are adopted; supplier collections and shop-name roots are folded in.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-surface-2/60 text-[10px] font-black uppercase tracking-wide text-subtle">
              <tr>
                <th className="px-4 py-2">Main category</th>
                <th className="px-4 py-2">Current roots</th>
                <th className="px-4 py-2">Categories merged</th>
                <th className="px-4 py-2">Products</th>
                <th className="px-4 py-2">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {activeMainCategories.map((main) => (
                <tr key={main.key}>
                  <td className="px-4 py-2.5 font-bold text-content">
                    {main.name}
                  </td>
                  <td className="px-4 py-2.5 text-muted">
                    {formatNumber(main.categoryCount)}
                  </td>
                  <td className="px-4 py-2.5 text-muted">
                    {main.needsCreate
                      ? "—"
                      : formatNumber(main.sourceCategoryIds.length)}
                  </td>
                  <td className="px-4 py-2.5 text-muted">
                    {formatNumber(main.productCount)}
                  </td>
                  <td className="px-4 py-2.5">
                    {main.needsCreate ? (
                      <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-brand-700 dark:bg-brand-950/50 dark:text-brand-300">
                        Create root
                      </span>
                    ) : main.sourceCategoryIds.length === 0 ? (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                        Clean
                      </span>
                    ) : (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                        Merge {formatNumber(main.sourceCategoryIds.length)}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {duplicatePreview.length > 0 && (
        <section className={`${adminCard} p-4`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-black text-content">
                <Package size={17} aria-hidden="true" />
                Duplicate products to archive
              </h2>
              <p className="mt-1 max-w-3xl text-sm text-muted">
                Matched on normalized name, unit and brand. The strongest row is
                kept; the rest are set to <strong>discontinued</strong> and
                linked to the keeper, so favourites, gallery images, variants
                and importer links move across.
              </p>
            </div>
            <span className="text-xs font-bold text-muted">
              Showing {formatNumber(duplicatePreview.length)} of{" "}
              {formatNumber(plan.duplicateProducts.length)}
            </span>
          </div>
          <ul className="mt-3 space-y-2">
            {duplicatePreview.map((group) => (
              <DuplicateGroupCard key={group.key} group={group} />
            ))}
          </ul>
        </section>
      )}

      {movePreview.length > 0 && (
        <section className={`${adminCard} p-4`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-black text-content">
                <ArrowRight size={17} aria-hidden="true" />
                Products moving aisle
              </h2>
              <p className="mt-1 max-w-3xl text-sm text-muted">
                Products whose category and name disagree are moved to the main
                aisle they actually belong to.
              </p>
            </div>
            <span className="text-xs font-bold text-muted">
              Showing {formatNumber(movePreview.length)} of{" "}
              {formatNumber(plan.productMoves.length)}
            </span>
          </div>
          <ul className="mt-3 divide-y divide-line text-sm">
            {movePreview.map((move) => (
              <li
                key={`${move.productId}-${move.targetKey}`}
                className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2"
              >
                <span className="min-w-0 flex-1 truncate font-semibold text-content">
                  {move.name}
                </span>
                <span className="text-xs text-muted">
                  {move.fromCategoryName}
                </span>
                <ArrowRight
                  size={13}
                  className="text-subtle"
                  aria-hidden="true"
                />
                <span className="text-xs font-bold text-brand-700 dark:text-brand-300">
                  {move.targetName}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="grid gap-3 md:grid-cols-2">
        <div className={`${adminCard} p-4`}>
          <h2 className="flex items-center gap-2 text-sm font-black text-content">
            <ShieldCheck size={16} aria-hidden="true" />
            Safe by design
          </h2>
          <ul className="mt-2 space-y-1.5 text-xs text-muted">
            <li>Products, stock rows and order history are never deleted.</li>
            <li>
              Duplicate products are archived with{" "}
              <code className="font-mono">discontinued</code> and a link to the
              kept row.
            </li>
            <li>
              Adopted roots keep their id and slug, so category links and
              product images survive.
            </li>
            <li>
              Every run is logged in{" "}
              <code className="font-mono">catalog_cleanup_runs</code>.
            </li>
          </ul>
        </div>
        <div className={`${adminCard} p-4`}>
          <h2 className="flex items-center gap-2 text-sm font-black text-content">
            <FolderTree size={16} aria-hidden="true" />
            Preventing new sprawl
          </h2>
          <p className="mt-2 text-xs text-muted">
            ZIP imports and website imports now fold supplier root names such as
            “Drinks &amp; Beverages” or “Groceries” into the canonical main
            category instead of creating another root. Anything still
            unrecognised lands in <strong>Other</strong> and is reported here
            rather than silently spreading across the catalog.
          </p>
        </div>
      </section>
    </div>
  );
}

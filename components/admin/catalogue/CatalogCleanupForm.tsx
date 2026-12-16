"use client";

import { FolderTree, Package, Sparkles } from "lucide-react";
import { useActionState } from "react";

import {
  runCatalogCleanup,
  type CatalogCleanupActionResult,
} from "@/app/admin/catalog-cleanup/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { adminCard } from "@/lib/ui/admin";

const INITIAL_STATE: CatalogCleanupActionResult = {
  error: null,
  success: null,
};

const FULL_CONFIRM =
  "Run the full catalog cleanup? Duplicate categories are merged into the main aisles, misfiled products are moved, and duplicate products are archived (hidden, not deleted).";

export default function CatalogCleanupForm({
  disabled = false,
}: {
  disabled?: boolean;
}) {
  const [state, formAction] = useActionState(runCatalogCleanup, INITIAL_STATE);

  return (
    <form action={formAction} className={`${adminCard} p-4 sm:p-5`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-black text-content">One-click cleanup</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Applying the plan is idempotent — run it again any time new imports
            add duplicates. Duplicate products are archived, never deleted, so
            order history and inventory rows stay intact.
          </p>
        </div>
      </div>

      <FormFeedback error={state.error} success={state.success} />

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <SubmitButton
          name="mode"
          value="full"
          disabled={disabled}
          pendingLabel="Cleaning catalog…"
          confirmMessage={FULL_CONFIRM}
        >
          <Sparkles size={15} aria-hidden="true" />
          Run full cleanup
        </SubmitButton>

        <SubmitButton
          name="mode"
          value="categories"
          variant="secondary"
          disabled={disabled}
          pendingLabel="Merging categories…"
          confirmMessage="Merge the duplicate categories into the main aisles? Old category links will stop resolving."
        >
          <FolderTree size={15} aria-hidden="true" />
          Categories only
        </SubmitButton>

        <SubmitButton
          name="mode"
          value="products"
          variant="secondary"
          disabled={disabled}
          pendingLabel="Cleaning products…"
        >
          <Package size={15} aria-hidden="true" />
          Products only
        </SubmitButton>
      </div>
    </form>
  );
}

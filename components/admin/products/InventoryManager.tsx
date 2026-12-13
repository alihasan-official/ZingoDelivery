"use client";

import { PackagePlus, Save, Trash2 } from "lucide-react";
import { useActionState, useEffect, useRef, useState } from "react";

import {
  deleteInventorySource,
  saveInventorySource,
} from "@/app/admin/products/inventory-actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";
import {
  adminButtonDanger,
  adminCard,
  adminInput,
  adminLabel,
} from "@/lib/ui/admin";
import { formatBdt } from "@/lib/utils/format";
import type { InventorySourceRow, SupplierRow } from "@/types/database";

type SupplierOption = Pick<SupplierRow, "id" | "name" | "is_active">;

type SourceType = InventorySourceRow["source_type"];

function toSourceType(value: string): SourceType {
  return value === "supplier" ? "supplier" : "own";
}

function sourceLabel(
  sourceType: SourceType,
  supplierId: string | null,
  supplierNames: Map<string, string>,
): string {
  if (sourceType === "own") {
    return "Own warehouse";
  }

  return (supplierId && supplierNames.get(supplierId)) || "Supplier";
}

function MarginLine({
  sellingPrice,
  purchaseCost,
}: {
  sellingPrice: number;
  purchaseCost: number;
}) {
  const margin = sellingPrice - purchaseCost;
  const negative = margin < 0;
  const percent =
    sellingPrice > 0 ? Math.abs((margin / sellingPrice) * 100) : null;

  return (
    <span
      className={`text-xs font-semibold ${negative ? "text-red-600" : "text-emerald-700"}`}
    >
      {negative ? "Loss" : "Margin"} {formatBdt(Math.abs(margin))}
      {percent !== null && (
        <span className="font-medium text-muted">
          {" "}
          ({negative ? "-" : ""}
          {percent.toFixed(0)}%)
        </span>
      )}
    </span>
  );
}

function SupplierSelect({
  suppliers,
  defaultValue,
}: {
  suppliers: SupplierOption[];
  defaultValue: string;
}) {
  return (
    <select
      name="supplier_id"
      defaultValue={defaultValue}
      required
      className={adminInput}
    >
      <option value="">Choose supplier</option>
      {suppliers.map((supplier) => (
        <option key={supplier.id} value={supplier.id}>
          {supplier.name}
          {supplier.is_active ? "" : " (inactive)"}
        </option>
      ))}
    </select>
  );
}

function QuantityFields({
  purchaseCost,
  stockQty,
  reservedQty,
}: {
  purchaseCost: number;
  stockQty: number;
  reservedQty: number;
}) {
  // Reserved qty is system-managed (live orders reserve stock in the
  // order RPCs; the save action also refuses to shrink it). Render it
  // read-only with a hidden input so the form still submits the current
  // value, instead of inviting admins to edit it by hand.
  const reservedField = (
    <div>
      <label className={adminLabel}>Reserved qty (auto)</label>
      <input type="hidden" name="reserved_qty" value={reservedQty} readOnly />
      <p className="rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-sm font-semibold text-muted">
        {reservedQty}
      </p>
      <p className="mt-1 text-[11px] text-muted">
        Held by live orders. Updates automatically — not editable here.
      </p>
    </div>
  );
  return (
    <>
      <div>
        <label className={adminLabel}>Purchase cost (৳)</label>
        <input
          name="purchase_cost"
          type="number"
          required
          min={0}
          max={1_000_000}
          step="0.01"
          defaultValue={purchaseCost}
          className={adminInput}
        />
      </div>
      <div>
        <label className={adminLabel}>Stock qty</label>
        <input
          name="stock_qty"
          type="number"
          required
          min={0}
          max={1_000_000}
          step={1}
          defaultValue={stockQty}
          className={adminInput}
        />
      </div>
      {reservedField}
    </>
  );
}

function SourceEditor({
  productId,
  source,
  sellingPrice,
  lowStockThreshold,
  suppliers,
  supplierNames,
}: {
  productId: string;
  source: InventorySourceRow;
  sellingPrice: number;
  lowStockThreshold: number;
  suppliers: SupplierOption[];
  supplierNames: Map<string, string>;
}) {
  const [state, formAction] = useActionState(
    saveInventorySource,
    emptyFormState,
  );
  const [sourceType, setSourceType] = useState<SourceType>(
    source.source_type,
  );

  const available = source.stock_qty - source.reserved_qty;
  const lowStock = available <= lowStockThreshold;

  return (
    <div className="rounded-2xl border border-line bg-surface-2/60 p-3">
      <form action={formAction}>
        <input type="hidden" name="id" value={source.id} />
        <input type="hidden" name="product_id" value={productId} />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-surface px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-muted ring-1 ring-inset ring-line">
              {sourceLabel(source.source_type, source.supplier_id, supplierNames)}
            </span>
            <MarginLine
              sellingPrice={sellingPrice}
              purchaseCost={Number(source.purchase_cost)}
            />
          </div>

          <p
            className={`text-xs font-semibold ${lowStock ? "text-red-600" : "text-muted"}`}
          >
            {available} available
            {lowStock ? ` · low stock (≤ ${lowStockThreshold})` : ""}
          </p>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className={adminLabel}>Source</label>
            <select
              name="source_type"
              value={sourceType}
              onChange={(event) => setSourceType(toSourceType(event.target.value))}
              className={adminInput}
            >
              <option value="own">Own warehouse</option>
              <option value="supplier">Supplier</option>
            </select>
          </div>

          {sourceType === "supplier" && (
            <div>
              <label className={adminLabel}>Supplier</label>
              <SupplierSelect
                suppliers={suppliers}
                defaultValue={source.supplier_id ?? ""}
              />
            </div>
          )}

          <QuantityFields
            purchaseCost={Number(source.purchase_cost)}
            stockQty={source.stock_qty}
            reservedQty={source.reserved_qty}
          />
        </div>

        <FormFeedback error={state.error} success={state.success} />

        <div className="mt-3 flex justify-end">
          <SubmitButton variant="secondary" pendingLabel="Saving...">
            <Save size={14} aria-hidden="true" />
            Save source
          </SubmitButton>
        </div>
      </form>

      <DeleteSourceForm productId={productId} sourceId={source.id} />
    </div>
  );
}

function DeleteSourceForm({
  productId,
  sourceId,
}: {
  productId: string;
  sourceId: string;
}) {
  const [state, formAction] = useActionState(
    deleteInventorySource,
    emptyFormState,
  );

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (
          !window.confirm(
            "Delete this inventory source? Past orders keep their snapshots.",
          )
        ) {
          event.preventDefault();
        }
      }}
      className="mt-2 flex flex-wrap items-center justify-end gap-2"
    >
      <input type="hidden" name="id" value={sourceId} />
      <input type="hidden" name="product_id" value={productId} />
      {state.error && (
        <p className="text-xs font-medium text-red-600">{state.error}</p>
      )}
      <button type="submit" className={adminButtonDanger}>
        <Trash2 size={14} aria-hidden="true" />
        Delete
      </button>
    </form>
  );
}

function AddSourceForm({
  productId,
  suppliers,
}: {
  productId: string;
  suppliers: SupplierOption[];
}) {
  const [state, formAction] = useActionState(
    saveInventorySource,
    emptyFormState,
  );
  const [sourceType, setSourceType] = useState<SourceType>("own");
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.success) {
      formRef.current?.reset();
      setSourceType("own");
    }
  }, [state]);

  return (
    <form
      ref={formRef}
      action={formAction}
      className="mt-3 rounded-2xl border border-dashed border-line bg-surface p-3"
    >
      <input type="hidden" name="product_id" value={productId} />

      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">
        Add a stock source
      </p>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className={adminLabel}>Source</label>
          <select
            name="source_type"
            value={sourceType}
            onChange={(event) => setSourceType(toSourceType(event.target.value))}
            className={adminInput}
          >
            <option value="own">Own warehouse</option>
            <option value="supplier">Supplier</option>
          </select>
        </div>

        {sourceType === "supplier" && (
          <div>
            <label className={adminLabel}>Supplier</label>
            <SupplierSelect suppliers={suppliers} defaultValue="" />
          </div>
        )}

        <QuantityFields purchaseCost={0} stockQty={0} reservedQty={0} />
      </div>

      <FormFeedback error={state.error} success={state.success} />

      <div className="mt-3 flex justify-end">
        <SubmitButton pendingLabel="Adding...">
          <PackagePlus size={14} aria-hidden="true" />
          Add source
        </SubmitButton>
      </div>
    </form>
  );
}

export default function InventoryManager({
  productId,
  sellingPrice,
  lowStockThreshold,
  sources,
  suppliers,
}: {
  productId: string;
  sellingPrice: number;
  lowStockThreshold: number;
  sources: InventorySourceRow[];
  suppliers: SupplierOption[];
}) {
  const supplierNames = new Map(
    suppliers.map((supplier) => [supplier.id, supplier.name]),
  );
  const totalAvailable = sources.reduce(
    (sum, source) => sum + source.stock_qty - source.reserved_qty,
    0,
  );

  return (
    <section className={`${adminCard} mt-5 p-4 sm:p-5`}>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-content">
            Hybrid inventory
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            Own stock is reserved first; supplier stock fills the rest.
          </p>
        </div>
        <p className="text-sm font-bold text-content">
          {totalAvailable} total available
        </p>
      </div>

      {sources.length === 0 ? (
        <p className="rounded-xl bg-surface-2 px-3 py-4 text-sm text-muted">
          No stock sources yet. Add your own warehouse stock, a supplier
          source, or both.
        </p>
      ) : (
        <div className="space-y-3">
          {sources.map((source) => (
            <SourceEditor
              key={`${source.id}:${source.updated_at}`}
              productId={productId}
              source={source}
              sellingPrice={sellingPrice}
              lowStockThreshold={lowStockThreshold}
              suppliers={suppliers}
              supplierNames={supplierNames}
            />
          ))}
        </div>
      )}

      <AddSourceForm productId={productId} suppliers={suppliers} />
    </section>
  );
}

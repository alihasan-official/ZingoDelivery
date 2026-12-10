import { MapPin, Phone, Pencil, Plus, Power } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import FormFeedback from "@/components/admin/FormFeedback";
import PageHeader from "@/components/admin/PageHeader";
import StatusPill from "@/components/admin/StatusPill";
import SubmitButton from "@/components/admin/SubmitButton";
import SupplierForm from "@/components/admin/suppliers/SupplierForm";
import { requireAdmin } from "@/lib/auth/require-admin";
import { adminButton, adminButtonSecondary, adminCard } from "@/lib/ui/admin";
import { toggleSupplier } from "./actions";

export const metadata: Metadata = { title: "Suppliers · Zingo Admin" };

export default async function AdminSuppliersPage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string; new?: string; saved?: string }>;
}) {
  const { edit, new: isNew, saved } = await searchParams;
  const { supabase } = await requireAdmin();

  const { data: suppliers, error } = await supabase
    .from("suppliers")
    .select("*")
    .order("is_active", { ascending: false })
    .order("name", { ascending: true });

  const rows = suppliers ?? [];
  const editing = edit ? rows.find((supplier) => supplier.id === edit) : null;
  const showForm = Boolean(editing) || isNew === "1";

  return (
    <div>
      <PageHeader
        eyebrow="Sourcing"
        title="Suppliers"
        description="Private sourcing contacts. Customers never see these names or numbers."
        action={
          <Link href="/admin/suppliers?new=1" className={adminButton}>
            <Plus size={16} aria-hidden="true" />
            Add supplier
          </Link>
        }
      />

      {saved === "1" && (
        <FormFeedback success="Supplier saved." error={null} />
      )}

      {error && (
        <FormFeedback
          error="Suppliers could not be loaded. Refresh to retry."
          success={null}
        />
      )}

      {showForm && <SupplierForm supplier={editing ?? null} />}

      {rows.length === 0 ? (
        <div className={`${adminCard} px-6 py-12 text-center`}>
          <p className="text-sm font-semibold text-slate-900">
            No suppliers yet
          </p>
          <p className="mt-1 text-sm text-slate-600">
            Add the shops and wholesalers you source from in Chittagong.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((supplier) => (
            <li key={supplier.id} className={`${adminCard} p-4`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-sm font-bold text-slate-900">
                      {supplier.name}
                    </h2>
                    <StatusPill
                      tone={supplier.is_active ? "emerald" : "slate"}
                    >
                      {supplier.is_active ? "Active" : "Inactive"}
                    </StatusPill>
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                    {supplier.phone && (
                      <span className="inline-flex items-center gap-1">
                        <Phone size={12} aria-hidden="true" />
                        {supplier.phone}
                      </span>
                    )}
                    {supplier.area && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin size={12} aria-hidden="true" />
                        {supplier.area}
                      </span>
                    )}
                  </div>

                  {supplier.notes && (
                    <p className="mt-2 line-clamp-2 max-w-2xl text-xs text-slate-600">
                      {supplier.notes}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/admin/suppliers?edit=${supplier.id}`}
                    className={adminButtonSecondary}
                  >
                    <Pencil size={14} aria-hidden="true" />
                    Edit
                  </Link>

                  <form action={toggleSupplier}>
                    <input type="hidden" name="id" value={supplier.id} />
                    <input
                      type="hidden"
                      name="next_active"
                      value={supplier.is_active ? "false" : "true"}
                    />
                    <SubmitButton
                      variant="secondary"
                      pendingLabel="Updating..."
                    >
                      <Power size={14} aria-hidden="true" />
                      {supplier.is_active ? "Deactivate" : "Activate"}
                    </SubmitButton>
                  </form>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

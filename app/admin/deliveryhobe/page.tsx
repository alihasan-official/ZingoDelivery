import type { Metadata } from "next";

import PageHeader from "@/components/admin/PageHeader";
import { requireAdmin } from "@/lib/auth/require-admin";
import { listDeliveryHobeOrders } from "@/lib/deliveryhobe/admin";
import { adminCard } from "@/lib/ui/admin";
import { formatBdt, formatDhakaDateTime } from "@/lib/utils/format";

export const metadata: Metadata = {
  title: "DeliveryHobe orders · Zingo Admin",
  description:
    "Read-only Phase 6A view of orders in the shared DeliveryHobe platform schema.",
};

export default async function AdminDeliveryHobeOrdersPage() {
  const { supabase } = await requireAdmin();
  const { rows, error } = await listDeliveryHobeOrders(supabase);

  return (
    <div>
      <PageHeader
        eyebrow="DeliveryHobe platform"
        title="DeliveryHobe orders"
        description="Read-only compatibility view backed by the shared dh_orders table and shared domain status labels. The legacy storefront order desk at /admin/orders remains unchanged."
      />

      {error && (
        <div className={`${adminCard} mb-4 p-4 text-sm text-red-700 dark:text-red-300`}>
          Could not load DeliveryHobe orders: {error}
        </div>
      )}

      {!error && rows.length === 0 && (
        <div className={`${adminCard} p-6 text-sm text-muted`}>
          No DeliveryHobe orders have been created yet. Apply migrations
          053–056 to enable this view against the shared schema.
        </div>
      )}

      {rows.length > 0 && (
        <div className={`${adminCard} overflow-x-auto`}>
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead className="border-b border-line text-xs uppercase tracking-wide text-subtle">
              <tr>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Route</th>
                <th className="px-4 py-3">Fee</th>
                <th className="px-4 py-3">COD</th>
                <th className="px-4 py-3">Collectable</th>
                <th className="px-4 py-3">Created</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((order) => (
                <tr key={order.id} className="border-b border-line/60 last:border-0">
                  <td className="px-4 py-3 font-bold text-content">
                    {order.orderCode}
                  </td>
                  <td className="px-4 py-3 text-muted">{order.statusLabel}</td>
                  <td className="max-w-xs px-4 py-3 text-muted">
                    {order.pickupAddressText} → {order.dropoffAddressText}
                  </td>
                  <td className="px-4 py-3 text-content">
                    {formatBdt(order.deliveryFee)}
                  </td>
                  <td className="px-4 py-3 text-content">
                    {formatBdt(order.codAmount)}
                  </td>
                  <td className="px-4 py-3 font-semibold text-content">
                    {formatBdt(order.totalCollectable)}
                  </td>
                  <td className="px-4 py-3 text-muted">
                    {formatDhakaDateTime(order.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

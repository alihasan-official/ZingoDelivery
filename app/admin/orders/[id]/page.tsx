import {
  ArrowLeft,
  Banknote,
  Check,
  Circle,
  ClipboardList,
  MapPin,
  Package,
  Phone,
  ShieldAlert,
  Truck,
  UserRound,
  Wallet,
  XCircle,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import PageHeader from "@/components/admin/PageHeader";
import {
  AssignRiderForm,
  CancelOrderPanel,
  OrderCostsForm,
  OrderWorkflowActions,
  TaskProgressForm,
} from "@/components/admin/orders/OrderWorkflow";
import StatusPill from "@/components/admin/StatusPill";
import OrderStatusPill from "@/components/storefront/OrderStatusPill";
import { requireAdmin } from "@/lib/auth/require-admin";
import { isUuid } from "@/lib/forms/parse";
import { FULFILLMENT_LABEL, FULFILLMENT_STEPS } from "@/lib/orders/fulfillment";
import { DELIVERY_TIMELINE, orderStatusIndex } from "@/lib/orders/status";
import { adminButtonSecondary, adminCard } from "@/lib/ui/admin";
import {
  formatBdt,
  formatDhakaDateTime,
  formatNumber,
} from "@/lib/utils/format";
import type { FulfillmentStatus, OrderStatus } from "@/types/database";

export const metadata: Metadata = { title: "Order detail · Zingo Admin" };

const PAYMENT_LABEL: Record<string, string> = {
  unpaid: "Unpaid · pay on delivery",
  collected_by_rider: "Cash collected by rider",
  deposited: "Cash deposited with admin",
};

const FULFILLMENT_TONE: Record<
  FulfillmentStatus,
  "slate" | "blue" | "amber" | "emerald"
> = {
  pending: "slate",
  sourced: "blue",
  at_hub: "amber",
  packed: "emerald",
};

function WorkflowTimeline({ status }: { status: OrderStatus }) {
  const current = orderStatusIndex(status);

  return (
    <ol className="space-y-2.5">
      {DELIVERY_TIMELINE.map((step, index) => {
        const complete = current >= index;
        const active = current === index;

        return (
          <li key={step} className="flex items-center gap-2.5">
            <span
              className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full ring-1 ring-inset ${
                complete
                  ? "bg-emerald-600 text-white ring-emerald-600"
                  : "bg-surface text-subtle ring-line"
              }`}
            >
              {complete ? (
                <Check size={12} aria-hidden="true" />
              ) : (
                <Circle size={8} fill="currentColor" aria-hidden="true" />
              )}
            </span>
            <span
              className={`text-sm ${
                active
                  ? "font-bold text-content"
                  : complete
                    ? "font-medium text-muted"
                    : "text-subtle"
              }`}
            >
              {step === "pending"
                ? "Placed"
                : step === "ready_for_pickup"
                  ? "Ready for pickup"
                  : step === "out_for_delivery"
                    ? "Out for delivery"
                    : step.charAt(0).toUpperCase() + step.slice(1)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export default async function AdminOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  if (!isUuid(id)) {
    notFound();
  }

  const { supabase } = await requireAdmin();

  const { data: order, error: orderError } = await supabase
    .from("orders")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (orderError) {
    // A load failure is not a missing order: let the error boundary
    // report it instead of showing a misleading 404.
    throw new Error("Order could not be loaded. Refresh to retry.");
  }

  if (!order) {
    notFound();
  }

  const [
    itemsResult,
    tasksResult,
    suppliersResult,
    ridersResult,
    zoneResult,
    riderResult,
    codResult,
  ] = await Promise.all([
    supabase
      .from("order_items")
      .select("*")
      .eq("order_id", order.id)
      .order("id", { ascending: true }),
    supabase
      .from("fulfillment_tasks")
      .select("*")
      .eq("order_id", order.id)
      .order("status", { ascending: true })
      .order("id", { ascending: true }),
    supabase
      .from("suppliers")
      .select("id, name, phone, is_active")
      .order("name", { ascending: true }),
    supabase
      .from("profiles")
      .select("id, full_name, phone")
      .eq("role", "rider")
      .eq("is_active", true)
      .order("full_name", { ascending: true }),
    order.zone_id
      ? supabase
          .from("zones")
          .select("id, name, areas_description")
          .eq("id", order.zone_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    order.rider_id
      ? supabase
          .from("profiles")
          .select("id, full_name, phone, is_active")
          .eq("id", order.rider_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase
      .from("cod_ledger")
      .select("*")
      .eq("order_id", order.id)
      .maybeSingle(),
  ]);

  const items = itemsResult.data ?? [];
  const tasks = tasksResult.data ?? [];
  const suppliers = suppliersResult.data ?? [];
  const riders = ridersResult.data ?? [];
  const zone = zoneResult.data;
  const rider = riderResult.data;
  const cod = codResult.data;

  const supplierById = new Map(suppliers.map((row) => [row.id, row]));
  const itemById = new Map(items.map((item) => [item.id, item]));

  const loadError =
    itemsResult.error ??
    tasksResult.error ??
    suppliersResult.error ??
    ridersResult.error ??
    zoneResult.error ??
    riderResult.error ??
    codResult.error;

  const goodsCost = tasks.reduce(
    (sum, task) =>
      sum + Number(task.unit_purchase_cost) * Number(task.quantity),
    0,
  );
  const grossMargin = Number(order.subtotal) - goodsCost;
  const netMargin =
    grossMargin - Number(order.packaging_cost) - Number(order.rider_cost);

  const deliveryFee =
    Number(order.zone_base_fee) + Number(order.distance_surcharge);
  const allPacked =
    tasks.length > 0 && tasks.every((task) => task.status === "packed");
  const canCancel =
    order.status !== "delivered" && order.status !== "cancelled";
  const isCancelled = order.status === "cancelled";

  const riderOptions = riders.map((entry) => ({
    id: entry.id,
    label:
      entry.full_name?.trim() || entry.phone?.trim() || entry.id.slice(0, 8),
  }));

  const codOutstanding = cod
    ? Number(cod.collected_amount) - Number(cod.deposited_amount)
    : 0;

  let proofUrl: string | null = null;
  if (order.proof_photo_path) {
    const { data: signed } = await supabase.storage
      .from("delivery-proofs")
      .createSignedUrl(order.proof_photo_path, 3600);
    proofUrl = signed?.signedUrl ?? null;
  }

  const { data: review } = await supabase
    .from("order_reviews")
    .select("*")
    .eq("order_id", order.id)
    .maybeSingle();

  return (
    <div>
      <PageHeader
        eyebrow="Order desk"
        title={order.order_number}
        description={`Placed ${formatDhakaDateTime(order.created_at)} · ${order.customer_name}`}
        action={
          <Link href="/admin/orders" className={adminButtonSecondary}>
            <ArrowLeft size={15} aria-hidden="true" />
            All orders
          </Link>
        }
      />

      {loadError && (
        <p
          role="alert"
          className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-200 dark:border-red-900"
        >
          Some order data could not be loaded. Refresh to retry.
        </p>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <OrderStatusPill status={order.status} />
        <StatusPill tone={order.payment_status === "deposited" ? "emerald" : "amber"}>
          {PAYMENT_LABEL[order.payment_status] ?? order.payment_status}
        </StatusPill>
        <StatusPill tone="slate">
          {zone?.name ?? "Zone removed"}
        </StatusPill>
        {rider && (
          <StatusPill tone="blue">
            <Truck size={11} aria-hidden="true" />
            {rider.full_name?.trim() || rider.phone || "Rider assigned"}
          </StatusPill>
        )}
        {rider && !rider.is_active && (
          <StatusPill tone="red">Rider inactive</StatusPill>
        )}
      </div>

      {rider && !rider.is_active && (
        <p
          role="alert"
          className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
        >
          The assigned rider account is inactive and cannot collect or
          deliver. Reassign this order to an active rider before dispatch.
        </p>
      )}

      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <section className={`${adminCard} p-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold uppercase tracking-wide text-muted">
                Workflow
              </h2>
              <OrderStatusPill status={order.status} />
            </div>

            <div className="mt-3">
              <OrderWorkflowActions
                orderId={order.id}
                status={order.status}
                allPacked={allPacked}
                taskCount={tasks.length}
              />
            </div>

            {order.status === "ready_for_pickup" && (
              <div className="mt-4 border-t border-line pt-3">
                <AssignRiderForm
                  orderId={order.id}
                  currentRiderId={order.rider_id}
                  riders={riderOptions}
                />
                <p className="mt-2 text-[11px] text-muted">
                  Riders only see orders assigned to them. The rider confirms
                  pickup in their delivery console, then collects the COD
                  amount on delivery.
                </p>
              </div>
            )}

            {order.status === "out_for_delivery" && rider && (
              <div className="mt-4 rounded-xl bg-sky-50 px-3 py-2 text-xs text-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
                <span className="font-semibold">
                  {rider.full_name?.trim() || rider.phone}
                </span>{" "}
                is carrying this order. The rider app will mark it delivered and
                record the cash collection.
              </div>
            )}
          </section>

          <section className={`${adminCard} p-4`}>
            <h2 className="text-sm font-bold uppercase tracking-wide text-muted">
              Items
            </h2>
            <ul className="mt-3 divide-y divide-line">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 py-2 text-sm"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-content">
                      {item.product_name_snapshot}
                    </p>
                    <p className="text-xs text-muted">
                      {item.quantity} × {formatBdt(Number(item.unit_price))}
                    </p>
                  </div>
                  <span className="shrink-0 font-bold text-content">
                    {formatBdt(Number(item.unit_price) * Number(item.quantity))}
                  </span>
                </li>
              ))}
            </ul>

            <dl className="mt-3 space-y-1.5 border-t border-line pt-3 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-muted">Subtotal</dt>
                <dd className="font-semibold text-content">
                  {formatBdt(Number(order.subtotal))}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-muted">
                  Delivery
                  {Number(order.distance_km) > 0 &&
                    ` · ${formatNumber(Number(order.distance_km))} km (${order.distance_method})`}
                </dt>
                <dd className="font-semibold text-content">
                  {deliveryFee > 0 ? formatBdt(deliveryFee) : "Free"}
                </dd>
              </div>
              <div className="flex items-center justify-between border-t border-line pt-2">
                <dt className="font-bold text-content">Total payable</dt>
                <dd className="text-lg font-black text-content">
                  {formatBdt(Number(order.total_payable))}
                </dd>
              </div>
            </dl>
          </section>

          <section className={`${adminCard} p-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold uppercase tracking-wide text-muted">
                Fulfillment
              </h2>
              <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-muted ring-1 ring-inset ring-line">
                Internal only
              </span>
            </div>

            <p className="mt-1 flex items-start gap-1 text-[11px] text-muted">
              <ShieldAlert
                size={12}
                className="mt-0.5 shrink-0 text-amber-600"
                aria-hidden="true"
              />
              Supplier, sourcing, and purchase-cost data must never reach the
              customer storefront or rider app.
            </p>

            {tasks.length === 0 ? (
              <p className="mt-3 rounded-xl bg-surface-2 px-3 py-3 text-sm text-muted">
                No fulfillment tasks. Orders placed through checkout always
                split into own/supplier tasks automatically.
              </p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {tasks.map((task) => {
                  const item = itemById.get(task.order_item_id);
                  const supplier = task.supplier_id
                    ? supplierById.get(task.supplier_id)
                    : null;
                  const lineCost =
                    Number(task.unit_purchase_cost) * Number(task.quantity);

                  return (
                    <li
                      key={task.id}
                      className="rounded-xl border border-line bg-surface-2/60 p-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-content">
                            {task.quantity} ×{" "}
                            {item?.product_name_snapshot ?? "Order item"}
                          </p>
                          <p className="mt-0.5 text-xs text-muted">
                            {task.source_type === "own"
                              ? "Own stock"
                              : `Supplier: ${supplier?.name ?? "Unknown"}`}
                            {supplier?.phone && task.source_type === "supplier"
                              ? ` · ${supplier.phone}`
                              : ""}
                          </p>
                          <p className="text-[11px] text-muted">
                            Cost {formatBdt(Number(task.unit_purchase_cost))} ×{" "}
                            {task.quantity} = {formatBdt(lineCost)}
                          </p>
                        </div>

                        <div className="flex flex-col items-end gap-1.5">
                          <StatusPill tone={FULFILLMENT_TONE[task.status]}>
                            {FULFILLMENT_LABEL[task.status]}
                          </StatusPill>
                          <TaskProgressForm
                            taskId={task.id}
                            status={task.status}
                          />
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <div className="rounded-xl bg-surface-2 px-3 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
                  Goods cost
                </p>
                <p className="text-sm font-black text-content">
                  {formatBdt(goodsCost)}
                </p>
              </div>
              <div className="rounded-xl bg-surface-2 px-3 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
                  Gross margin
                </p>
                <p className="text-sm font-black text-content">
                  {formatBdt(grossMargin)}
                </p>
              </div>
              <div className="rounded-xl bg-surface-2 px-3 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
                  Net after rider + pack
                </p>
                <p className="text-sm font-black text-content">
                  {formatBdt(netMargin)}
                </p>
              </div>
            </div>

            <div className="mt-3 border-t border-line pt-3">
              <OrderCostsForm
                orderId={order.id}
                packagingCost={Number(order.packaging_cost)}
                riderCost={Number(order.rider_cost)}
              />
            </div>
          </section>

          <section className={`${adminCard} p-4`}>
            <h2 className="text-sm font-bold uppercase tracking-wide text-muted">
              Delivery details
            </h2>
            <div className="mt-3 grid gap-2 text-sm text-muted sm:grid-cols-2">
              <p className="flex items-start gap-2">
                <UserRound
                  size={15}
                  className="mt-0.5 shrink-0 text-brand-600"
                  aria-hidden="true"
                />
                {order.customer_name}
              </p>
              <p className="flex items-start gap-2">
                <Phone
                  size={15}
                  className="mt-0.5 shrink-0 text-brand-600"
                  aria-hidden="true"
                />
                <a
                  href={`tel:${order.customer_phone}`}
                  className="font-semibold text-brand-700 hover:text-brand-800"
                >
                  {order.customer_phone}
                </a>
              </p>
              <p className="flex items-start gap-2 sm:col-span-2">
                <MapPin
                  size={15}
                  className="mt-0.5 shrink-0 text-brand-600"
                  aria-hidden="true"
                />
                {order.delivery_address}
              </p>
              {order.delivery_note && (
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 sm:col-span-2 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-900">
                  Delivery note: {order.delivery_note}
                </p>
              )}
              {proofUrl && (
                <div className="sm:col-span-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={proofUrl}
                    alt="Proof of delivery"
                    className="max-h-64 w-full rounded-xl object-cover"
                  />
                  <p className="mt-1 text-[11px] font-semibold text-muted">
                    Proof of delivery{order.proof_attached_at
                      ? ` · ${formatDhakaDateTime(order.proof_attached_at)}`
                      : ""}
                  </p>
                </div>
              )}
              {review && (
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 sm:col-span-2 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-900">
                  Customer rating: {review.overall_rating}/5 overall
                  {review.rider_rating !== null
                    ? ` · Rider ${review.rider_rating}/5`
                    : ""}
                  {review.comment ? ` — “${review.comment}”` : ""}
                </p>
              )}
              {zone?.areas_description && (
                <p className="text-xs text-muted sm:col-span-2">
                  {zone.areas_description}
                </p>
              )}
            </div>

            {order.delivery_lat !== null && order.delivery_lng !== null && (
              <a
                href={`https://www.openstreetmap.org/directions?to=${order.delivery_lat}%2C${order.delivery_lng}#map=16/${order.delivery_lat}/${order.delivery_lng}`}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-800"
              >
                <MapPin size={13} aria-hidden="true" />
                Open pinned drop-off
              </a>
            )}

            {order.admin_notes && (
              <p className="mt-3 whitespace-pre-line rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                {order.admin_notes}
              </p>
            )}
          </section>

          {canCancel && (
            <section className="rounded-2xl border border-red-200 bg-red-50/60 p-4 dark:border-red-900">
              <h2 className="text-sm font-bold text-red-800">Cancel order</h2>
              <p className="mt-0.5 text-xs text-red-700">
                Admin cancellation releases every reserved stock unit and logs a
                cancellation record. Delivered orders cannot be cancelled.
              </p>
              <div className="mt-3">
                <CancelOrderPanel
                  orderId={order.id}
                  orderNumber={order.order_number}
                />
              </div>
            </section>
          )}
        </div>

        <aside className="space-y-4">
          <section className={`${adminCard} p-4`}>
            <h2 className="text-sm font-bold uppercase tracking-wide text-muted">
              Status timeline
            </h2>

            {isCancelled ? (
              <div className="mt-3 flex items-start gap-2 rounded-xl bg-red-50 px-3 py-3 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-200">
                <XCircle
                  size={17}
                  className="mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                <p>This order was cancelled. Reservations were released.</p>
              </div>
            ) : (
              <div className="mt-3">
                <WorkflowTimeline status={order.status} />
              </div>
            )}

            {order.delivered_at && (
              <p className="mt-3 border-t border-line pt-2 text-xs text-muted">
                Delivered {formatDhakaDateTime(order.delivered_at)}
              </p>
            )}
          </section>

          <section className={`${adminCard} p-4`}>
            <h2 className="flex items-center gap-1.5 text-sm font-bold uppercase tracking-wide text-muted">
              <Wallet size={14} aria-hidden="true" />
              Cash on delivery
            </h2>

            {cod ? (
              <dl className="mt-3 space-y-1.5 text-sm">
                <div className="flex items-center justify-between">
                  <dt className="text-muted">Expected</dt>
                  <dd className="font-semibold text-content">
                    {formatBdt(Number(cod.collected_amount))}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-muted">Deposited</dt>
                  <dd className="font-semibold text-content">
                    {formatBdt(Number(cod.deposited_amount))}
                  </dd>
                </div>
                <div className="flex items-center justify-between border-t border-line pt-1.5">
                  <dt className="font-semibold text-content">Outstanding</dt>
                  <dd className="font-black text-content">
                    {formatBdt(codOutstanding)}
                  </dd>
                </div>
                <div className="pt-1">
                  <StatusPill
                    tone={cod.status === "reconciled" ? "emerald" : "amber"}
                  >
                    {cod.status === "reconciled"
                      ? "Reconciled"
                      : "Awaiting deposit"}
                  </StatusPill>
                </div>
                <Link
                  href="/admin/cod"
                  className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-800"
                >
                  <Banknote size={13} aria-hidden="true" />
                  Open COD desk
                </Link>
              </dl>
            ) : (
              <p className="mt-2 flex items-start gap-1.5 text-xs text-muted">
                <ClipboardList
                  size={13}
                  className="mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                A ledger entry is created when the rider confirms delivery and
                collects cash.
              </p>
            )}
          </section>

          <section className={`${adminCard} p-4`}>
            <h2 className="text-sm font-bold uppercase tracking-wide text-muted">
              Fulfillment progress
            </h2>
            <ol className="mt-3 space-y-2">
              {FULFILLMENT_STEPS.map((step) => {
                const count = tasks.filter(
                  (task) => task.status === step,
                ).length;
                const total = tasks.length;

                return (
                  <li
                    key={step}
                    className="flex items-center justify-between text-sm"
                  >
                    <span className="text-muted">
                      {FULFILLMENT_LABEL[step]}
                    </span>
                    <span className="font-semibold text-content">
                      {count}
                      {total > 0 ? ` / ${total}` : ""}
                    </span>
                  </li>
                );
              })}
            </ol>
            <p className="mt-2 flex items-start gap-1 text-[11px] text-muted">
              <Package size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
              Pack every task before marking the order ready for pickup.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}

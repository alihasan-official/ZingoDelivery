import {
  ArrowLeft,
  LifeBuoy,
  Mail,
  MessageSquareText,
  Phone,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import NewTicketForm from "@/components/support/NewTicketForm";
import { requireUser } from "@/lib/auth/require-user";
import { isUuid } from "@/lib/forms/parse";
import { getSupportContact } from "@/lib/support/contact";
import {
  SUPPORT_STATUS_BADGE,
  SUPPORT_STATUS_LABEL,
} from "@/lib/support/status";
import { formatDhakaDateTime, formatNumber } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Support · ZingoDelivery" };

export default async function SupportPage({
  searchParams,
}: {
  searchParams: Promise<{ order?: string }>;
}) {
  const { order: orderParam } = await searchParams;
  const { supabase, user } = await requireUser();
  const supportContact = getSupportContact();
  const requestedOrderId =
    orderParam && isUuid(orderParam) ? orderParam : null;

  const [ticketsResult, ordersResult, requestedOrderResult] =
    await Promise.all([
      supabase
        .from("support_tickets")
        .select("*", { count: "exact" })
        .eq("customer_id", user.id)
        .order("created_at", { ascending: false })
        .limit(30),
      supabase
        .from("orders")
        .select("id, order_number, status")
        .eq("customer_id", user.id)
        .order("created_at", { ascending: false })
        .limit(20),
      requestedOrderId
        ? supabase
            .from("orders")
            .select("id, order_number, status")
            .eq("id", requestedOrderId)
            .eq("customer_id", user.id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);

  const tickets = ticketsResult.data ?? [];
  const totalTickets = ticketsResult.count ?? tickets.length;
  const latestOrders = ordersResult.data ?? [];
  const requestedOrder = requestedOrderResult.data;
  const orders =
    requestedOrder &&
    !latestOrders.some((order) => order.id === requestedOrder.id)
      ? [requestedOrder, ...latestOrders]
      : latestOrders;
  const preselectedOrder = requestedOrder
    ? requestedOrder.id
    : orderParam && orders.some((order) => order.id === orderParam)
      ? orderParam
      : "";
  const hasContact = Boolean(supportContact.phone || supportContact.email);

  return (
    <main className="min-h-[calc(100dvh-4rem)] bg-canvas pb-16">
      <div className="container-page max-w-3xl py-6 sm:py-8">
        <Link
          href="/profile"
          className="inline-flex min-h-11 items-center gap-1 text-xs font-bold text-muted transition hover:text-brand-700"
        >
          <ArrowLeft size={13} aria-hidden="true" />
          Profile
        </Link>

        <h1 className="title-1 mt-2 flex items-center gap-2 text-content">
          <LifeBuoy size={22} className="text-brand-600" aria-hidden="true" />
          Support
        </h1>
        <p className="mt-1 text-sm text-muted">
          Missing items, wrong order, or a delivery question? Message us here —
          replies also arrive in Notifications.
        </p>

        {hasContact && (
          <div className="mt-3 flex flex-wrap gap-2">
            {supportContact.phone && (
              <a
                href={`tel:${supportContact.phone}`}
                className="btn btn-sm btn-secondary min-h-11"
              >
                <Phone size={14} aria-hidden="true" />
                {supportContact.phone}
              </a>
            )}
            {supportContact.email && (
              <a
                href={`mailto:${supportContact.email}`}
                className="btn btn-sm btn-secondary min-h-11"
              >
                <Mail size={14} aria-hidden="true" />
                {supportContact.email}
              </a>
            )}
          </div>
        )}

        {ticketsResult.error ? (
          <div className="card mt-5 px-5 py-8 text-center">
            <p className="text-sm font-semibold text-content">
              Support is not available yet
            </p>
            <p className="mt-1 text-sm text-muted">
              It will appear here once the latest database update is applied.
            </p>
          </div>
        ) : (
          <>
            {tickets.length > 0 && totalTickets > tickets.length && (
              <p className="mt-4 text-xs text-subtle">
                Showing your latest {formatNumber(tickets.length)} of{" "}
                {formatNumber(totalTickets)} tickets.
              </p>
            )}
            {tickets.length > 0 && (
              <ul className="mt-5 space-y-2.5">
                {tickets.map((ticket) => (
                  <li key={ticket.id}>
                    <Link
                      href={`/support/${ticket.id}`}
                      className="card card-hover flex items-center gap-3 p-4"
                    >
                      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300">
                        <MessageSquareText size={18} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-content">
                          {ticket.subject}
                        </span>
                        <span className="block text-[11px] text-subtle">
                          {formatDhakaDateTime(ticket.created_at)}
                        </span>
                      </span>
                      <span
                        className={`badge shrink-0 border ${SUPPORT_STATUS_BADGE[ticket.status]}`}
                      >
                        {SUPPORT_STATUS_LABEL[ticket.status]}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}

            <section className="card mt-5 p-4 sm:p-5">
              <h2 className="text-base font-black text-content">New ticket</h2>
              <NewTicketForm orders={orders} preselectedOrder={preselectedOrder} />
            </section>
          </>
        )}
      </div>
    </main>
  );
}

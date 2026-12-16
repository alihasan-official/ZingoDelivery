import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { addSupportMessage } from "@/app/support/actions";
import ReplyForm from "@/components/support/SupportForms";
import { requireUser } from "@/lib/auth/require-user";
import { isUuid } from "@/lib/forms/parse";
import {
  SUPPORT_STATUS_BADGE,
  SUPPORT_STATUS_LABEL,
} from "@/lib/support/status";
import { formatDhakaDateTime } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Support ticket · ZingoDelivery" };

export default async function SupportTicketPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  if (!isUuid(id)) {
    notFound();
  }

  const { supabase, user } = await requireUser();

  const { data: ticket } = await supabase
    .from("support_tickets")
    .select("*")
    .eq("id", id)
    .eq("customer_id", user.id)
    .maybeSingle();

  if (!ticket) {
    notFound();
  }

  const [messagesResult, orderResult] = await Promise.all([
    supabase
      .from("support_messages")
      .select("*")
      .eq("ticket_id", ticket.id)
      .eq("is_internal", false)
      .order("created_at", { ascending: true }),
    ticket.order_id
      ? supabase
          .from("orders")
          .select("order_number")
          .eq("id", ticket.order_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  const messages = messagesResult.data ?? [];

  return (
    <main className="min-h-[calc(100dvh-4rem)] bg-canvas pb-16">
      <div className="container-page max-w-3xl py-6 sm:py-8">
        <Link
          href="/support"
          className="inline-flex min-h-11 items-center gap-1 text-xs font-bold text-muted transition hover:text-brand-700"
        >
          <ArrowLeft size={13} aria-hidden="true" />
          All tickets
        </Link>

        <div className="mt-3 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="title-1 text-content">{ticket.subject}</h1>
            <p className="mt-1 text-xs text-subtle">
              Opened {formatDhakaDateTime(ticket.created_at)}
              {orderResult.data?.order_number
                ? ` · ${orderResult.data.order_number}`
                : ""}
            </p>
          </div>
          <span
            className={`badge shrink-0 border ${SUPPORT_STATUS_BADGE[ticket.status]}`}
          >
            {SUPPORT_STATUS_LABEL[ticket.status]}
          </span>
        </div>

        <ul className="mt-5 space-y-2.5">
          {messages.map((message) => {
            const mine = message.sender_id === user.id;
            const isStaff =
              message.sender_role === "admin" ||
              message.sender_role === "support";

            return (
              <li
                key={message.id}
                className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 ${
                  mine
                    ? "ml-auto bg-content text-canvas"
                    : isStaff
                      ? "border border-line bg-surface text-content shadow-sm"
                      : "border border-line bg-surface-2 text-content"
                }`}
              >
                <p className="text-[10px] font-bold uppercase tracking-wide opacity-70">
                  {isStaff ? "Zingo support" : mine ? "You" : "Customer"}
                </p>
                <p className="mt-0.5 whitespace-pre-wrap text-sm leading-relaxed">
                  {message.body}
                </p>
                <p className="mt-1 text-[10px] opacity-60">
                  {formatDhakaDateTime(message.created_at)}
                </p>
              </li>
            );
          })}
        </ul>

        <section className="card mt-5 p-4 sm:p-5">
          <h2 className="text-sm font-black text-content">Reply</h2>
          <p className="text-xs text-muted">
            We usually reply within a few hours during the day.
          </p>
          <ReplyForm
            action={addSupportMessage}
            ticketId={ticket.id}
            pendingLabel="Sending…"
            submitLabel="Send reply"
          />
        </section>
      </div>
    </main>
  );
}

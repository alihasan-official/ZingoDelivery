import { Bell, BellRing, CheckCheck, MessageSquareText, Package } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { markAllNotificationsRead, markNotificationRead } from "@/app/notifications/actions";
import { requireUser } from "@/lib/auth/require-user";
import { formatDhakaDateTime, formatNumber } from "@/lib/utils/format";
import type { NotificationRow } from "@/types/database";

export const metadata: Metadata = { title: "Notifications · ZingoDelivery" };

function hrefFor(notification: NotificationRow, isAdmin: boolean): string | null {
  if (notification.order_id) {
    return isAdmin
      ? `/admin/orders/${notification.order_id}`
      : `/orders/${notification.order_id}`;
  }

  if (notification.ticket_id) {
    return isAdmin
      ? `/admin/support/${notification.ticket_id}`
      : `/support/${notification.ticket_id}`;
  }

  return null;
}

export default async function NotificationsPage() {
  const { supabase, user, profile } = await requireUser();
  const isAdmin = profile?.role === "admin";

  const [listResult, unreadResult] = await Promise.all([
    supabase
      .from("notifications")
      .select("*", { count: "exact" })
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("is_read", false),
  ]);

  const { data, error } = listResult;
  const notifications = data ?? [];
  const unread = unreadResult.error
    ? notifications.filter((item) => !item.is_read).length
    : (unreadResult.count ?? 0);
  const totalCount = listResult.count ?? notifications.length;
  const isTruncated = totalCount > notifications.length;

  return (
    <main className="min-h-[calc(100dvh-4rem)] bg-canvas pb-16">
      <div className="container-page max-w-3xl py-6 sm:py-8">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow flex items-center gap-1.5">
              <Bell size={13} aria-hidden="true" />
              Notifications
            </p>
            <h1 className="title-1 mt-1 text-content">Updates</h1>
            <p className="mt-1 text-sm text-muted">
              {unread > 0
                ? `${formatNumber(unread)} unread`
                : "You are all caught up"}
            </p>
          </div>

          {unread > 0 && (
            <form action={markAllNotificationsRead}>
              <button
                type="submit"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-content px-3.5 py-2 text-sm font-bold text-canvas shadow-sm transition hover:bg-content/90"
              >
                <CheckCheck size={15} aria-hidden="true" />
                Mark all read
              </button>
            </form>
          )}
        </div>

        {!error && isTruncated && (
          <p className="mb-3 text-xs text-subtle">
            Showing your latest {formatNumber(notifications.length)} of{" "}
            {formatNumber(totalCount)} notifications.
          </p>
        )}

        {error ? (
          <div className="card px-5 py-10 text-center">
            <BellRing size={28} className="mx-auto text-subtle" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-content">
              Notifications are not available yet
            </p>
            <p className="mt-1 text-sm text-muted">
              Order updates will appear here once the latest database update is
              applied.
            </p>
          </div>
        ) : notifications.length === 0 ? (
          <div className="card px-5 py-10 text-center">
            <Bell size={28} className="mx-auto text-subtle" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-content">
              No notifications yet
            </p>
            <p className="mt-1 text-sm text-muted">
              Order updates and support replies will show up here.
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {notifications.map((notification) => {
              const href = hrefFor(notification, isAdmin);
              const Icon =
                notification.type === "order_status" ? Package : MessageSquareText;

              return (
                <li
                  key={notification.id}
                  className={`card flex items-start gap-3 p-3.5 sm:p-4 ${
                    notification.is_read ? "" : "border-brand-300 bg-brand-50/50"
                  }`}
                >
                  <span
                    className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
                      notification.is_read
                        ? "bg-surface-2 text-muted"
                        : "bg-gradient-to-br from-brand-500 to-brand-700 text-white"
                    }`}
                    aria-hidden="true"
                  >
                    <Icon size={18} />
                  </span>

                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-sm font-bold text-content">
                      <span className="truncate">{notification.title}</span>
                      {!notification.is_read && (
                        <span
                          className="h-2 w-2 shrink-0 rounded-full bg-brand-600"
                          aria-label="Unread"
                        />
                      )}
                    </p>
                    {notification.body && (
                      <p className="mt-0.5 text-sm text-muted">{notification.body}</p>
                    )}
                    <p className="mt-1 text-[11px] text-subtle">
                      {formatDhakaDateTime(notification.created_at)}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-col items-end">
                    {href && (
                      <Link
                        href={href}
                        className="inline-flex min-h-11 items-center px-2 text-xs font-bold text-brand-700 transition hover:text-brand-800 dark:text-brand-300"
                      >
                        View
                      </Link>
                    )}
                    {!notification.is_read && (
                      <form action={markNotificationRead}>
                        <input
                          type="hidden"
                          name="notification_id"
                          value={notification.id}
                        />
                        <button
                          type="submit"
                          className="inline-flex min-h-11 items-center px-2 text-[11px] font-semibold text-subtle transition hover:text-content"
                        >
                          Mark read
                        </button>
                      </form>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </main>
  );
}

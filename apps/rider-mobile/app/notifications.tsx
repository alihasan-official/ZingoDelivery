import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import {
  ZingoButton,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { EmptyState, Icon, ScreenScroll, SectionTitle } from "@/components/ui";
import { timeAgo } from "@/lib/format";
import { useRider } from "@/rider/RiderProvider";
import type { RiderNotificationRow } from "@/rider/types";

function iconForNotification(type: string): "cash-outline" | "cube-outline" | "alert-circle-outline" | "notifications-outline" {
  if (type.includes("payout") || type.includes("cod") || type.includes("payment")) {
    return "cash-outline";
  }
  if (type.includes("issue") || type.includes("alert") || type.includes("cancel")) {
    return "alert-circle-outline";
  }
  if (type.includes("order") || type.includes("delivery") || type.includes("trip")) {
    return "cube-outline";
  }
  return "notifications-outline";
}

export default function NotificationsScreen() {
  const {
    notifications,
    unreadCount,
    reloadNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    refreshing,
    refresh,
    showToast,
  } = useRider();
  const { colors, spacing } = useZingoTheme();
  const router = useRouter();
  const [localRefreshing, setLocalRefreshing] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);

  useEffect(() => {
    void reloadNotifications();
  }, [reloadNotifications]);

  async function handleRefresh() {
    setLocalRefreshing(true);
    await Promise.all([reloadNotifications(), refresh(true)]);
    setLocalRefreshing(false);
  }

  async function handleMarkAll() {
    if (markingAll || unreadCount === 0) {
      return;
    }
    setMarkingAll(true);
    await markAllNotificationsRead();
    setMarkingAll(false);
  }

  async function openNotification(notification: RiderNotificationRow) {
    if (!notification.is_read) {
      void markNotificationRead(notification.id);
    }
    if (notification.order_id) {
      router.push({
        pathname: "/orders/[id]",
        params: { id: notification.order_id },
      });
    } else {
      showToast("info", notification.body || notification.title);
    }
  }

  return (
    <ScreenScroll
      refreshing={refreshing || localRefreshing}
      onRefresh={() => void handleRefresh()}
    >
      <SectionTitle
        title="Notifications"
        subtitle={
          unreadCount > 0
            ? `${unreadCount} unread ${unreadCount === 1 ? "message" : "messages"}`
            : "You are all caught up"
        }
        action={
          unreadCount > 0 ? (
            <ZingoButton
              title={markingAll ? "Marking…" : "Mark all read"}
              variant="ghost"
              size="sm"
              loading={markingAll}
              disabled={markingAll}
              onPress={() => void handleMarkAll()}
            />
          ) : undefined
        }
      />

      {notifications.length === 0 ? (
        <EmptyState
          icon="notifications-outline"
          title="No notifications yet"
          body="Delivery assignments, payout updates and messages from the Zingo admin team will appear here."
        />
      ) : (
        <View style={{ gap: 8 }}>
          {notifications.map((notification) => (
            <Pressable
              key={notification.id}
              accessibilityRole="button"
              accessibilityLabel={`${notification.title}. ${
                notification.is_read ? "Read" : "Unread"
              }`}
              onPress={() => void openNotification(notification)}
              style={{
                flexDirection: "row",
                alignItems: "flex-start",
                gap: 10,
                backgroundColor: notification.is_read
                  ? colors.surface
                  : colors.brand50,
                borderWidth: 1,
                borderColor: notification.is_read
                  ? colors.line
                  : colors.brand200,
                borderRadius: 16,
                padding: spacing.md,
              }}
            >
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: notification.is_read
                    ? colors.surface2
                    : colors.brand100,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon
                  name={iconForNotification(notification.type)}
                  size={18}
                  color={colors.brand700}
                />
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <ZingoText
                    variant="body"
                    style={{
                      flex: 1,
                      fontWeight: notification.is_read ? "700" : "900",
                    }}
                  >
                    {notification.title}
                  </ZingoText>
                  {!notification.is_read ? (
                    <View
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 4,
                        backgroundColor: colors.brand600,
                      }}
                    />
                  ) : null}
                </View>
                {notification.body ? (
                  <ZingoText variant="bodySmall" tone="muted">
                    {notification.body}
                  </ZingoText>
                ) : null}
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    marginTop: 2,
                  }}
                >
                  <ZingoText variant="caption" tone="subtle">
                    {timeAgo(notification.created_at)}
                  </ZingoText>
                  {notification.order_id ? (
                    <>
                      <ZingoText variant="caption" tone="subtle">
                        ·
                      </ZingoText>
                      <ZingoText variant="caption" tone="brand">
                        View order
                      </ZingoText>
                    </>
                  ) : null}
                </View>
              </View>
            </Pressable>
          ))}
        </View>
      )}
    </ScreenScroll>
  );
}

import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import {
  ZingoButton,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { EmptyState, Icon, ListSkeleton, ScreenScroll } from "@/components/ui";
import { timeAgo } from "@/lib/format";
import { useRider } from "@/rider/RiderProvider";
import type { RiderNotificationRow } from "@/rider/types";

function iconForNotification(
  type: string,
): "cash-outline" | "cube-outline" | "alert-circle-outline" | "notifications-outline" {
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
  const { colors } = useZingoTheme();
  const router = useRouter();
  const [localRefreshing, setLocalRefreshing] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [loadingLocal, setLoadingLocal] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadInbox = useCallback(async () => {
    const result = await reloadNotifications();
    setLoadError(result.ok ? null : result.message);
    setLoadingLocal(false);
  }, [reloadNotifications]);

  useEffect(() => {
    void loadInbox();
  }, [loadInbox]);

  async function handleRefresh() {
    setLocalRefreshing(true);
    await Promise.all([loadInbox(), refresh(true)]);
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
      contentStyle={{ gap: 10, paddingBottom: 32 }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          minHeight: 44,
        }}
      >
        <View style={{ flex: 1, gap: 1 }}>
          <ZingoText variant="body" style={{ fontWeight: "800", fontSize: 14 }}>
            {unreadCount > 0
              ? `${unreadCount} unread ${
                  unreadCount === 1 ? "message" : "messages"
                }`
              : "You are all caught up"}
          </ZingoText>
          <ZingoText variant="caption" tone="muted">
            Delivery updates, payout notices and admin messages
          </ZingoText>
        </View>
        {unreadCount > 0 ? (
          <ZingoButton
            title={markingAll ? "Marking…" : "Mark all read"}
            variant="ghost"
            size="sm"
            loading={markingAll}
            disabled={markingAll}
            onPress={() => void handleMarkAll()}
          />
        ) : null}
      </View>

      {loadingLocal && notifications.length === 0 ? (
        <ListSkeleton count={3} />
      ) : loadError && notifications.length === 0 ? (
        <EmptyState
          icon="cloud-offline-outline"
          title="Could not load notifications"
          body={loadError}
          action={
            <ZingoButton
              title="Try again"
              variant="secondary"
              onPress={() => {
                setLoadingLocal(true);
                void loadInbox();
              }}
            />
          }
        />
      ) : notifications.length === 0 ? (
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
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "flex-start",
                gap: 10,
                backgroundColor: pressed
                  ? colors.surface2
                  : notification.is_read
                    ? colors.surface
                    : colors.brand50,
                borderWidth: 1,
                borderColor: notification.is_read
                  ? colors.line
                  : colors.brand200,
                borderRadius: 14,
                padding: 10,
                minHeight: 56,
              })}
            >
              <View
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 11,
                  backgroundColor: notification.is_read
                    ? colors.surface2
                    : colors.brand50,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon
                  name={iconForNotification(notification.type)}
                  size={17}
                  color={colors.brand700}
                />
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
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
                    numberOfLines={2}
                    style={{
                      flex: 1,
                      fontWeight: notification.is_read ? "700" : "900",
                      fontSize: 13.5,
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
                    marginTop: 1,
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

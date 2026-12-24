import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";

import {
  ZingoButton,
  ZingoCard,
  ZingoFlex,
  ZingoGroupedList,
  ZingoListRow,
  ZingoNotice,
  ZingoScrollScreen,
  ZingoSectionHeader,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { useAuth } from "@/auth/AuthProvider";
import {
  ListIcon,
  ScreenTitle,
  StatusBadge,
} from "@/components/customer-ui";
import { useCustomer } from "@/customer/CustomerProvider";
import { loadOrders } from "@/customer/api";
import type { DhOrderRow } from "@/customer/types";
import { errorMessage } from "@/lib/errors";
import {
  firstName,
  formatBdt,
  greetingForNow,
  isActiveStatus,
  statusLabel,
  statusTone,
} from "@/lib/format";

function StatBox({ label, value }: { label: string; value: string }) {
  return (
    <ZingoCard
      style={{
        flex: 1,
        paddingVertical: 14,
        paddingHorizontal: 12,
        gap: 2,
        borderRadius: 18,
      }}
    >
      <ZingoText variant="title2">{value}</ZingoText>
      <ZingoText variant="caption" tone="muted" numberOfLines={1}>
        {label}
      </ZingoText>
    </ZingoCard>
  );
}

export default function HomeScreen() {
  const { session } = useAuth();
  const {
    profile,
    addresses,
    refreshing,
    refresh,
    error: profileError,
  } = useCustomer();
  const router = useRouter();
  const { colors, spacing } = useZingoTheme();
  const [orders, setOrders] = useState<DhOrderRow[]>([]);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [pullRefreshing, setPullRefreshing] = useState(false);

  const userId = session?.user.id ?? null;

  const load = useCallback(async () => {
    if (!userId) {
      setOrders([]);
      setLoadingOrders(false);
      return;
    }
    try {
      const rows = await loadOrders(userId, 50);
      setOrders(rows);
      setOrdersError(null);
    } catch (caught) {
      setOrdersError(
        errorMessage(caught, "Couldn't load your recent deliveries."),
      );
    } finally {
      setLoadingOrders(false);
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const onRefresh = useCallback(async () => {
    setPullRefreshing(true);
    try {
      await Promise.all([refresh(), load()]);
    } finally {
      setPullRefreshing(false);
    }
  }, [load, refresh]);

  const metadataName =
    typeof session?.user.user_metadata?.full_name === "string"
      ? session.user.user_metadata.full_name
      : null;
  const displayName =
    profile?.full_name?.trim() ||
    metadataName ||
    firstName(session?.user.email?.split("@")[0] ?? null, "there");
  const activeOrders = orders.filter((order) => isActiveStatus(order.status));
  const activeOrder = activeOrders[0] ?? null;
  const deliveredCount = orders.filter(
    (order) => order.status === "delivered",
  ).length;
  const recentOrders = orders.slice(0, 4);
  const suspended = profile?.status === "suspended";

  return (
    <ZingoScrollScreen
      refreshing={pullRefreshing || refreshing}
      onRefresh={() => void onRefresh()}
    >
      <ScreenTitle
        eyebrow={greetingForNow()}
        title={displayName}
        subtitle="What can we deliver for you today?"
      />

      {profileError ? <ZingoNotice>{profileError}</ZingoNotice> : null}
      {suspended ? (
        <ZingoNotice>
          Your account is suspended. Contact support to reactivate deliveries.
        </ZingoNotice>
      ) : null}
      {ordersError ? <ZingoNotice>{ordersError}</ZingoNotice> : null}

      {activeOrder ? (
        <ZingoCard
          style={{
            backgroundColor: colors.brandForest,
            borderColor: colors.brandForest,
            borderRadius: 24,
            padding: 20,
            gap: 10,
          }}
        >
          <ZingoFlex
            direction="row"
            spacing={8}
            alignItems="center"
            justifyContent="space-between"
          >
            <ZingoText
              variant="eyebrow"
              style={{ color: colors.brandAccent }}
            >
              Active delivery · {activeOrder.order_code}
            </ZingoText>
            <View
              style={{
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: colors.brandAccent,
              }}
            />
          </ZingoFlex>
          <ZingoText variant="title2" tone="onDark">
            {statusLabel(activeOrder.status)}
          </ZingoText>
          <View style={{ gap: 6 }}>
            <ZingoFlex
              direction="row"
              spacing={8}
              alignItems="flex-start"
            >
              <View
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: colors.brandAccent,
                  marginTop: 5,
                }}
              />
              <ZingoText
                variant="bodySmall"
                tone="onDark"
                style={{ flex: 1 }}
                numberOfLines={2}
              >
                {activeOrder.pickup_address_text}
              </ZingoText>
            </ZingoFlex>
            <ZingoFlex
              direction="row"
              spacing={8}
              alignItems="flex-start"
            >
              <View
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 2,
                  backgroundColor: colors.white,
                  marginTop: 5,
                }}
              />
              <ZingoText
                variant="bodySmall"
                tone="onDark"
                style={{ flex: 1 }}
                numberOfLines={2}
              >
                {activeOrder.dropoff_address_text}
              </ZingoText>
            </ZingoFlex>
          </View>
          <ZingoText variant="caption" tone="onDarkMuted">
            Fee {formatBdt(Number(activeOrder.delivery_fee))} · Cash on delivery{" "}
            {formatBdt(Number(activeOrder.cod_amount))}
          </ZingoText>
          <ZingoButton
            title="Track delivery"
            variant="secondary"
            size="sm"
            onPress={() =>
              router.push({
                pathname: "/orders/[id]",
                params: { id: activeOrder.id },
              })
            }
            style={{ marginTop: 4 }}
          />
        </ZingoCard>
      ) : (
        <ZingoCard style={{ gap: 10, padding: 20, borderRadius: 24 }}>
          <View
            style={{
              width: 48,
              height: 48,
              borderRadius: 16,
              backgroundColor: colors.brand50,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <ZingoText
              variant="title1"
              style={{ color: colors.brand700, fontSize: 24 }}
            >
              +
            </ZingoText>
          </View>
          <ZingoText variant="title2">Send a package</ZingoText>
          <ZingoText variant="bodySmall" tone="muted">
            Pick pickup and drop-off from your saved addresses. A rider near you
            accepts the delivery and you pay cash on arrival.
          </ZingoText>
          <ZingoButton
            title="New delivery"
            disabled={suspended}
            onPress={() => router.push("/new-delivery")}
            style={{ marginTop: 4 }}
          />
          {addresses.length < 2 ? (
            <ZingoText variant="caption" tone="subtle">
              You'll need at least two saved addresses (pickup and drop-off).
            </ZingoText>
          ) : null}
        </ZingoCard>
      )}

      <ZingoFlex direction="row" spacing={spacing.sm}>
        <StatBox label="Active" value={String(activeOrders.length)} />
        <StatBox label="Delivered" value={String(deliveredCount)} />
        <StatBox label="Saved places" value={String(addresses.length)} />
      </ZingoFlex>

      <ZingoSectionHeader title="Quick actions" />
      <ZingoGroupedList>
        <ZingoListRow
          title="Send a package"
          subtitle="Get a fee estimate and book a rider"
          leading={<ListIcon icon="cube-outline" />}
          onPress={() => router.push("/new-delivery")}
          disabled={suspended}
        />
        <ZingoListRow
          title="Saved addresses"
          subtitle="Home, office and pickup points"
          leading={<ListIcon icon="location-outline" />}
          onPress={() => router.push("/(tabs)/addresses")}
        />
        <ZingoListRow
          title="Help & complaints"
          subtitle="Report a delivery problem"
          leading={<ListIcon icon="help-buoy-outline" tint="orange" />}
          onPress={() => router.push("/support")}
          showSeparator={false}
        />
      </ZingoGroupedList>

      <ZingoSectionHeader
        title="Recent deliveries"
        action={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="View all orders"
            onPress={() => router.push("/(tabs)/orders")}
            hitSlop={8}
          >
            <ZingoText
              variant="bodySmall"
              style={{ color: colors.brand700, fontWeight: "600" }}
            >
              See all
            </ZingoText>
          </Pressable>
        }
      />
      {loadingOrders && orders.length === 0 ? (
        <ZingoCard>
          <ZingoText variant="bodySmall" tone="muted">
            Loading your deliveries…
          </ZingoText>
        </ZingoCard>
      ) : recentOrders.length === 0 ? (
        <ZingoCard style={{ gap: 6 }}>
          <ZingoText variant="cardTitle">No deliveries yet</ZingoText>
          <ZingoText variant="bodySmall" tone="muted">
            Book your first delivery and track every step here.
          </ZingoText>
        </ZingoCard>
      ) : (
        <ZingoGroupedList>
          {recentOrders.map((order, index) => (
            <ZingoListRow
              key={order.id}
              title={order.order_code}
              subtitle={`${order.pickup_address_text} → ${order.dropoff_address_text}`}
              leading={<ListIcon icon="cube-outline" />}
              trailing={
                <StatusBadge
                  label={statusLabel(order.status)}
                  tone={statusTone(order.status)}
                />
              }
              onPress={() =>
                router.push({
                  pathname: "/orders/[id]",
                  params: { id: order.id },
                })
              }
              showSeparator={index < recentOrders.length - 1}
              accessibilityLabel={`${order.order_code}, ${statusLabel(order.status)}`}
            />
          ))}
        </ZingoGroupedList>
      )}
    </ZingoScrollScreen>
  );
}

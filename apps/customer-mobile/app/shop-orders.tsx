import Ionicons from "@expo/vector-icons/Ionicons";
import {
  Redirect,
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import {
  ZingoButton,
  ZingoEmptyState,
  ZingoFlex,
  ZingoNotice,
  ZingoScreen,
  ZingoScrollScreen,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { useAuth } from "@/auth/AuthProvider";
import {
  ListSkeleton,
  ScreenTitle,
  StatusBadge,
} from "@/components/customer-ui";
import { errorMessage } from "@/lib/errors";
import { formatBdt, formatDateTime } from "@/lib/format";
import { loadShopOrders } from "@/shop/api";
import {
  shopOrderStatusLabel,
  shopOrderStatusTone,
  shopPaymentStatusLabel,
} from "@/shop/status";
import type { ShopOrder } from "@/shop/types";

function OrderCard({ order }: { order: ShopOrder }) {
  const { colors } = useZingoTheme();
  const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
  return (
    <ZingoFlex
      direction="column"
      spacing={10}
      style={{
        backgroundColor: colors.surface,
        borderRadius: 18,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.line,
        padding: 14,
      }}
    >
      <ZingoFlex
        direction="row"
        spacing={10}
        alignItems="flex-start"
        justifyContent="space-between"
      >
        <ZingoFlex direction="column" spacing={2} style={{ flex: 1, minWidth: 0 }}>
          <ZingoText variant="body" style={{ fontWeight: "700" }}>
            {order.order_number}
          </ZingoText>
          <ZingoText variant="caption" tone="subtle">
            {formatDateTime(order.created_at)}
          </ZingoText>
        </ZingoFlex>
        <StatusBadge
          label={shopOrderStatusLabel(order.status)}
          tone={shopOrderStatusTone(order.status)}
        />
      </ZingoFlex>

      {order.items.length > 0 ? (
        <ZingoFlex direction="column" spacing={4}>
          {order.items.map((item) => (
            <ZingoFlex
              key={item.id}
              direction="row"
              spacing={10}
              alignItems="flex-start"
              justifyContent="space-between"
            >
              <ZingoText
                variant="bodySmall"
                tone="muted"
                style={{ flex: 1, minWidth: 0 }}
              >
                {item.quantity} × {item.product_name_snapshot}
              </ZingoText>
              <ZingoText variant="bodySmall" tone="muted">
                {formatBdt(item.unit_price * item.quantity)}
              </ZingoText>
            </ZingoFlex>
          ))}
        </ZingoFlex>
      ) : null}

      <View
        style={{
          height: StyleSheet.hairlineWidth,
          backgroundColor: colors.separator,
        }}
      />

      <ZingoFlex direction="row" justifyContent="space-between" alignItems="center">
        <ZingoText variant="caption" tone="muted">
          {itemCount} {itemCount === 1 ? "item" : "items"} ·{" "}
          {shopPaymentStatusLabel(order.payment_status)}
        </ZingoText>
        <ZingoText variant="body" style={{ fontWeight: "700" }}>
          {formatBdt(order.total_payable)}
        </ZingoText>
      </ZingoFlex>

      {order.delivery_address ? (
        <ZingoFlex direction="row" spacing={6} alignItems="flex-start">
          <Ionicons
            name="location-outline"
            size={15}
            color={colors.muted}
            style={{ marginTop: 1 }}
          />
          <ZingoText
            variant="caption"
            tone="muted"
            style={{ flex: 1, minWidth: 0 }}
          >
            {order.delivery_address}
          </ZingoText>
        </ZingoFlex>
      ) : null}
    </ZingoFlex>
  );
}

export default function ShopOrdersScreen() {
  const router = useRouter();
  const { colors } = useZingoTheme();
  const { session } = useAuth();
  const params = useLocalSearchParams<{
    placed?: string | string[];
    total?: string | string[];
  }>();
  const placed = Array.isArray(params.placed)
    ? (params.placed[0] ?? "")
    : (params.placed ?? "");
  const placedTotal = Array.isArray(params.total)
    ? (params.total[0] ?? "")
    : (params.total ?? "");
  const userId = session?.user.id ?? null;

  const [orders, setOrders] = useState<ShopOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const requestSeq = useRef(0);

  useEffect(() => {
    setBannerDismissed(false);
  }, [placed]);

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!userId) {
        setOrders([]);
        setLoading(false);
        return;
      }
      const seq = ++requestSeq.current;
      if (mode === "refresh") {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const rows = await loadShopOrders(userId);
        if (seq !== requestSeq.current) {
          return;
        }
        setOrders(rows);
      } catch (caught) {
        if (seq !== requestSeq.current) {
          return;
        }
        setError(errorMessage(caught, "Couldn't load your shop orders."));
      } finally {
        if (seq === requestSeq.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [userId],
  );

  useFocusEffect(
    useCallback(() => {
      void load("initial");
    }, [load]),
  );

  if (!session) {
    return <Redirect href="/sign-in" />;
  }

  const placedAmount = Number(placedTotal);
  const placedTotalLabel =
    Number.isFinite(placedAmount) && placedAmount > 0
      ? formatBdt(placedAmount)
      : null;

  return (
    <ZingoScreen>
      <ZingoScrollScreen
        contentContainerStyle={{ paddingTop: 12, paddingBottom: 28, gap: 12 }}
        refreshing={refreshing}
        onRefresh={() => void load("refresh")}
      >
        <ScreenTitle
          eyebrow="Shop"
          title="My shop orders"
          subtitle="Groceries and essentials ordered with cash on delivery."
          right={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Continue shopping"
              onPress={() => router.replace("/(tabs)/shop")}
              style={({ pressed }) => ({
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 999,
                backgroundColor: colors.brand50,
                opacity: pressed ? 0.75 : 1,
              })}
            >
              <ZingoText
                variant="caption"
                tone="brand"
                style={{ fontWeight: "700" }}
              >
                Shop more
              </ZingoText>
            </Pressable>
          }
        />

        {placed && !bannerDismissed && !error ? (
          <ZingoNotice tone="success">
            {`Order ${placed} placed${
              placedTotalLabel ? ` · ${placedTotalLabel} cash on delivery` : ""
            }. We'll update its status here as it moves.`}
          </ZingoNotice>
        ) : null}

        {loading && orders.length === 0 ? (
          <ListSkeleton count={3} />
        ) : error && orders.length === 0 ? (
          <ZingoNotice>{error}</ZingoNotice>
        ) : orders.length === 0 ? (
          <ZingoEmptyState
            title="No shop orders yet"
            body="Once you check out from the Shop tab, your grocery orders will show up here with live status."
            icon={
              <Ionicons name="bag-handle-outline" size={26} color={colors.brand700} />
            }
            action={
              <ZingoButton
                title="Browse shop"
                onPress={() => router.replace("/(tabs)/shop")}
              />
            }
          />
        ) : (
          <>
            {error ? <ZingoNotice>{error}</ZingoNotice> : null}
            {orders.map((order) => (
              <OrderCard key={order.id} order={order} />
            ))}
          </>
        )}
      </ZingoScrollScreen>
    </ZingoScreen>
  );
}

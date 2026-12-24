import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Pressable, View } from "react-native";

import {
  ZingoButton,
  ZingoCard,
  ZingoEmptyState,
  ZingoFlex,
  ZingoNotice,
  ZingoScrollScreen,
  ZingoSegmentedControl,
  ZingoSectionHeader,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { useAuth } from "@/auth/AuthProvider";
import {
  IonIcon,
  ListIcon,
  ListSkeleton,
  ScreenTitle,
  StatusBadge,
} from "@/components/customer-ui";
import { loadOrders } from "@/customer/api";
import type { DhOrderRow } from "@/customer/types";
import { errorMessage } from "@/lib/errors";
import {
  formatBdt,
  formatDateTime,
  isActiveStatus,
  statusLabel,
  statusTone,
} from "@/lib/format";

type OrderFilter = "all" | "active" | "completed";

function OrderCard({
  order,
  onOpen,
}: {
  order: DhOrderRow;
  onOpen: () => void;
}) {
  const { colors } = useZingoTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${order.order_code}, ${statusLabel(order.status)}`}
      onPress={onOpen}
      style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
    >
      <ZingoCard style={{ gap: 12, padding: 16, borderRadius: 20 }}>
        <ZingoFlex
          direction="row"
          spacing={10}
          alignItems="center"
          justifyContent="space-between"
        >
          <ZingoFlex direction="row" spacing={10} alignItems="center">
            <ListIcon icon="cube-outline" />
            <View style={{ gap: 1 }}>
              <ZingoText
                variant="body"
                style={{ fontWeight: "600", fontSize: 16 }}
              >
                {order.order_code}
              </ZingoText>
              <ZingoText variant="caption" tone="subtle">
                {formatDateTime(order.created_at)}
              </ZingoText>
            </View>
          </ZingoFlex>
          <StatusBadge
            label={statusLabel(order.status)}
            tone={statusTone(order.status)}
          />
        </ZingoFlex>

        <View style={{ gap: 8 }}>
          <ZingoFlex
            direction="row"
            spacing={10}
            alignItems="flex-start"
          >
            <View
              style={{
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: colors.brandAccent,
                marginTop: 6,
              }}
            />
            <ZingoText
              variant="bodySmall"
              numberOfLines={2}
              style={{ flex: 1, color: colors.content }}
            >
              {order.pickup_address_text}
            </ZingoText>
          </ZingoFlex>
          <ZingoFlex
            direction="row"
            spacing={10}
            alignItems="flex-start"
          >
            <View
              style={{
                width: 8,
                height: 8,
                borderRadius: 2,
                backgroundColor: colors.brand700,
                marginTop: 6,
              }}
            />
            <ZingoText
              variant="bodySmall"
              numberOfLines={2}
              style={{ flex: 1, color: colors.content }}
            >
              {order.dropoff_address_text}
            </ZingoText>
          </ZingoFlex>
        </View>

        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingTop: 12,
            borderTopWidth: 0.5,
            borderTopColor: colors.separator,
          }}
        >
          <View style={{ gap: 2 }}>
            <ZingoText variant="caption" tone="muted">
              Delivery fee {formatBdt(Number(order.delivery_fee))} · COD{" "}
              {formatBdt(Number(order.cod_amount))}
            </ZingoText>
            <ZingoText variant="bodySmall" style={{ fontWeight: "600" }}>
              Collectable {formatBdt(Number(order.total_collectable))}
            </ZingoText>
          </View>
          <IonIcon name="chevron-forward" size={18} color={colors.placeholder} />
        </View>
      </ZingoCard>
    </Pressable>
  );
}

export default function OrdersScreen() {
  const { session } = useAuth();
  const router = useRouter();
  const [orders, setOrders] = useState<DhOrderRow[]>([]);
  const [filter, setFilter] = useState<OrderFilter>("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const userId = session?.user.id ?? null;

  const load = useCallback(async () => {
    if (!userId) {
      setOrders([]);
      setLoading(false);
      return;
    }
    try {
      const rows = await loadOrders(userId, 100);
      setOrders(rows);
      setError(null);
    } catch (caught) {
      setError(errorMessage(caught, "Couldn't load your deliveries."));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
  }, [load]);

  const counts = useMemo(
    () => ({
      all: orders.length,
      active: orders.filter((order) => isActiveStatus(order.status)).length,
      completed: orders.filter(
        (order) => !isActiveStatus(order.status),
      ).length,
    }),
    [orders],
  );

  const filtered = useMemo(() => {
    if (filter === "active") {
      return orders.filter((order) => isActiveStatus(order.status));
    }
    if (filter === "completed") {
      return orders.filter((order) => !isActiveStatus(order.status));
    }
    return orders;
  }, [filter, orders]);

  return (
    <ZingoScrollScreen
      refreshing={refreshing}
      onRefresh={() => void onRefresh()}
    >
      <ScreenTitle
        title="Deliveries"
        subtitle="Track active deliveries and review past orders."
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="New delivery"
            onPress={() => router.push("/new-delivery")}
            style={({ pressed }) => ({
              width: 42,
              height: 42,
              borderRadius: 21,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: pressed ? "#046C4E" : "#047857",
            })}
          >
            <IonIcon name="add" size={24} color="#FFFFFF" />
          </Pressable>
        }
      />

      <ZingoSectionHeader title="Orders" />

      <ZingoSegmentedControl<OrderFilter>
        value={filter}
        onChange={setFilter}
        options={[
          { value: "all", label: "All", count: counts.all },
          { value: "active", label: "Active", count: counts.active },
          { value: "completed", label: "Completed", count: counts.completed },
        ]}
      />

      {error ? <ZingoNotice>{error}</ZingoNotice> : null}

      {loading && orders.length === 0 ? (
        <ListSkeleton count={3} />
      ) : null}

      {!loading && !error && filtered.length === 0 ? (
        <ZingoEmptyState
          title={
            filter === "active"
              ? "No active deliveries"
              : filter === "completed"
                ? "No past deliveries"
                : "No deliveries yet"
          }
          body={
            filter === "completed"
              ? "Delivered and cancelled orders will be listed here."
              : "Book a delivery from your saved addresses and follow it in real time."
          }
          icon={<IonIcon name="cube-outline" size={26} color="#047857" />}
          action={
            filter !== "completed" ? (
              <ZingoButton
                title="New delivery"
                onPress={() => router.push("/new-delivery")}
              />
            ) : undefined
          }
        />
      ) : null}

      <ZingoFlex direction="column" spacing={12} alignItems="stretch">
        {filtered.map((order) => (
          <OrderCard
            key={order.id}
            order={order}
            onOpen={() =>
              router.push({
                pathname: "/orders/[id]",
                params: { id: order.id },
              })
            }
          />
        ))}
      </ZingoFlex>
    </ZingoScrollScreen>
  );
}

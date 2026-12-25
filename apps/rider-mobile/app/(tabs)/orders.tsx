import {
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from "expo-router";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Alert,
  FlatList,
  RefreshControl,
  View,
  type ListRenderItemInfo,
} from "react-native";

import {
  ZingoBadge,
  ZingoButton,
  ZingoNotice,
  ZingoFlex,
  ZingoText,
  useIsTablet,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { ActiveOrderCard } from "@/components/ActiveOrderCard";
import { ActiveTripCard } from "@/components/ActiveTripCard";
import { HistoryRowCard } from "@/components/HistoryRowCard";
import { OrderCard } from "@/components/OrderCard";
import { TripCard } from "@/components/TripCard";
import {
  ChipTabs,
  EmptyState,
  Icon,
  ListSkeleton,
  PillButton,
  ScreenHeader,
  SegmentedControl,
  Sheet,
  TextAction,
} from "@/components/ui";
import { useAuth } from "@/auth/AuthProvider";
import { formatBdt } from "@/lib/format";
import { claimOrder, claimTrip, loadRiderOrderHistory } from "@/rider/api";
import { useRider } from "@/rider/RiderProvider";
import type {
  OrderWithDistance,
  RiderActiveOrder,
  RiderHistoryRow,
  RiderTrip,
  TripWithDistance,
} from "@/rider/types";

type OrdersTab = "available" | "accepted" | "active" | "completed" | "cancelled";
type PoolTab = "orders" | "trips";
type SortKey = "nearest" | "payout" | "pickup";

type OrdersRow =
  | { key: string; kind: "poolOrder"; order: OrderWithDistance }
  | { key: string; kind: "tripOffer"; trip: TripWithDistance }
  | { key: string; kind: "activeOrder"; order: RiderActiveOrder }
  | { key: string; kind: "activeTrip"; trip: RiderTrip }
  | { key: string; kind: "history"; row: RiderHistoryRow };

const HISTORY_FRESH_MS = 60_000;
const SORT_LABELS: Record<SortKey, string> = {
  nearest: "Nearest",
  payout: "Payout",
  pickup: "Pickup",
};

function parseTab(value: string | undefined): OrdersTab {
  if (
    value === "accepted" ||
    value === "active" ||
    value === "completed" ||
    value === "cancelled"
  ) {
    return value;
  }
  return "available";
}

function sortOrders(
  orders: OrderWithDistance[],
  sort: SortKey,
): OrderWithDistance[] {
  const copy = [...orders];
  if (sort === "payout") {
    return copy.sort((a, b) => b.rider_cost - a.rider_cost);
  }
  if (sort === "pickup") {
    return copy.sort(
      (a, b) =>
        (a.pickup_distance_km ?? Number.POSITIVE_INFINITY) -
        (b.pickup_distance_km ?? Number.POSITIVE_INFINITY),
    );
  }
  return copy.sort(
    (a, b) =>
      (a.nearest_distance_km ?? Number.POSITIVE_INFINITY) -
      (b.nearest_distance_km ?? Number.POSITIVE_INFINITY),
  );
}

function keyExtractor(item: OrdersRow): string {
  return item.key;
}

function ListSeparator() {
  return <View style={{ height: 10 }} />;
}

const PoolOrderRow = memo(function PoolOrderRow({
  order,
  fresh,
  claiming,
  claimDisabled,
  onOpen,
  onClaim,
}: {
  order: OrderWithDistance;
  fresh: boolean;
  claiming: boolean;
  claimDisabled: boolean;
  onOpen: (orderId: string) => void;
  onClaim: (order: OrderWithDistance) => void;
}) {
  return (
    <OrderCard
      order={order}
      fresh={fresh}
      claiming={claiming}
      claimDisabled={claimDisabled}
      onOpen={() => onOpen(order.id)}
      onClaim={() => onClaim(order)}
    />
  );
});

const TripOfferRow = memo(function TripOfferRow({
  trip,
  fresh,
  claiming,
  claimDisabled,
  onClaim,
}: {
  trip: TripWithDistance;
  fresh: boolean;
  claiming: boolean;
  claimDisabled: boolean;
  onClaim: (trip: TripWithDistance) => void;
}) {
  return (
    <TripCard
      trip={trip}
      fresh={fresh}
      claiming={claiming}
      claimDisabled={claimDisabled}
      onClaim={() => onClaim(trip)}
    />
  );
});

const ActiveOrderRow = memo(function ActiveOrderRow({
  order,
  onOpen,
}: {
  order: RiderActiveOrder;
  onOpen: (orderId: string) => void;
}) {
  return <ActiveOrderCard order={order} onOpen={() => onOpen(order.id)} />;
});

const ActiveTripRow = memo(function ActiveTripRow({
  trip,
  onOpenTrip,
}: {
  trip: RiderTrip;
  onOpenTrip: () => void;
}) {
  return <ActiveTripCard trip={trip} onOpen={onOpenTrip} />;
});

const HistoryRow = memo(function HistoryRow({
  row,
  onOpen,
}: {
  row: RiderHistoryRow;
  onOpen: (orderId: string) => void;
}) {
  return <HistoryRowCard row={row} onPress={() => onOpen(row.id)} />;
});

export default function OrdersScreen() {
  const {
    profile,
    prefs,
    pool,
    rawPoolCount,
    openTrips,
    activeTrip,
    mine,
    freshIds,
    loading,
    refreshing,
    refresh,
    error,
    location,
    refreshLocation,
    setDuty,
    dutyBusy,
    showToast,
    deliveryVersion,
  } = useRider();
  const { session } = useAuth();
  const { colors } = useZingoTheme();
  const isTablet = useIsTablet();
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const tabParam = typeof params.tab === "string" ? params.tab : undefined;
  const riderId = session?.user.id ?? null;

  const [tab, setTab] = useState<OrdersTab>(() => parseTab(tabParam));
  const [poolTab, setPoolTab] = useState<PoolTab>("orders");
  const [sort, setSort] = useState<SortKey>("nearest");
  const [claimingKey, setClaimingKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [history, setHistory] = useState<RiderHistoryRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [pullRefreshing, setPullRefreshing] = useState(false);

  const historyLoadedAtRef = useRef(0);
  const historyLoadedVersionRef = useRef<number | null>(null);
  const historyRequestSeqRef = useRef(0);

  useEffect(() => {
    if (tabParam) {
      setTab(parseTab(tabParam));
    }
  }, [tabParam]);

  useEffect(() => {
    historyLoadedAtRef.current = 0;
    historyLoadedVersionRef.current = null;
    historyRequestSeqRef.current += 1;
    setHistory([]);
    setHistoryError(null);
    setHistoryLoading(false);
  }, [riderId]);

  const loadHistory = useCallback(
    async (force = false) => {
      if (!riderId) {
        setHistoryLoading(false);
        return;
      }
      const loadedAt = historyLoadedAtRef.current;
      const isFresh =
        loadedAt > 0 &&
        Date.now() - loadedAt < HISTORY_FRESH_MS &&
        historyLoadedVersionRef.current === deliveryVersion;
      if (!force && isFresh) {
        return;
      }
      const requestSeq = historyRequestSeqRef.current + 1;
      historyRequestSeqRef.current = requestSeq;
      setHistoryLoading(true);
      const result = await loadRiderOrderHistory(riderId, 100);
      if (requestSeq !== historyRequestSeqRef.current) {
        return;
      }
      setHistoryLoading(false);
      if (result.error) {
        setHistoryError(result.error);
        return;
      }
      historyLoadedAtRef.current = Date.now();
      historyLoadedVersionRef.current = deliveryVersion;
      setHistoryError(null);
      setHistory(result.data);
    },
    [riderId, deliveryVersion],
  );

  // History is loaded lazily when a history tab is opened, stays fresh for a
  // short window, and reloads early when deliveries change (deliveryVersion).
  useFocusEffect(
    useCallback(() => {
      if (tab === "completed" || tab === "cancelled") {
        void loadHistory();
      }
    }, [tab, loadHistory]),
  );

  const online = profile?.is_available === true;
  const anyClaimInFlight = claimingKey !== null;
  const singleActive = useMemo(() => {
    const tripOrderIds = new Set(
      (activeTrip?.orders ?? []).map((order) => order.id),
    );
    return mine.active.filter((order) => !tripOrderIds.has(order.id));
  }, [activeTrip, mine.active]);
  const acceptedOrders = useMemo(
    () =>
      singleActive.filter(
        (order) =>
          order.status === "pending" ||
          order.status === "confirmed" ||
          order.status === "preparing",
      ),
    [singleActive],
  );
  const activeOrders = useMemo(
    () =>
      singleActive.filter(
        (order) =>
          order.status === "ready_for_pickup" ||
          order.status === "out_for_delivery",
      ),
    [singleActive],
  );
  const delivered = useMemo(
    () => history.filter((row) => row.status === "delivered"),
    [history],
  );
  const cancelled = useMemo(
    () => history.filter((row) => row.status === "cancelled"),
    [history],
  );
  const sortedPool = useMemo(() => sortOrders(pool, sort), [pool, sort]);
  const waitingForLocation =
    online && !location.coords && !prefs.showAllWhenNoLocation;
  const noLocationWithAll =
    online && !location.coords && prefs.showAllWhenNoLocation;
  const activeWorkCount = activeOrders.length + (activeTrip ? 1 : 0);
  const historyLoaded = historyLoadedAtRef.current > 0;

  const tabOptions = useMemo<
    ReadonlyArray<{ value: OrdersTab; label: string; count?: number }>
  >(
    () => [
      {
        value: "available",
        label: "Available",
        count: pool.length + openTrips.length,
      },
      { value: "accepted", label: "Accepted", count: acceptedOrders.length },
      { value: "active", label: "Active", count: activeWorkCount },
      {
        value: "completed",
        label: "Completed",
        ...(historyLoaded ? { count: delivered.length } : {}),
      },
      {
        value: "cancelled",
        label: "Cancelled",
        ...(historyLoaded ? { count: cancelled.length } : {}),
      },
    ],
    [
      pool.length,
      openTrips.length,
      acceptedOrders.length,
      activeWorkCount,
      historyLoaded,
      delivered.length,
      cancelled.length,
    ],
  );

  const rows = useMemo<OrdersRow[]>(() => {
    if (tab === "available") {
      if (!online) {
        return [];
      }
      if (poolTab === "orders") {
        return sortedPool.map((order) => ({
          key: `order:${order.id}`,
          kind: "poolOrder",
          order,
        }));
      }
      return openTrips.map((trip) => ({
        key: `trip:${trip.id}`,
        kind: "tripOffer",
        trip,
      }));
    }
    if (tab === "accepted") {
      return acceptedOrders.map((order) => ({
        key: `active:${order.id}`,
        kind: "activeOrder",
        order,
      }));
    }
    if (tab === "active") {
      const list: OrdersRow[] = [];
      if (activeTrip) {
        list.push({
          key: `active-trip:${activeTrip.id}`,
          kind: "activeTrip",
          trip: activeTrip,
        });
      }
      for (const order of activeOrders) {
        list.push({
          key: `active:${order.id}`,
          kind: "activeOrder",
          order,
        });
      }
      return list;
    }
    const historyRows = tab === "completed" ? delivered : cancelled;
    return historyRows.map((row) => ({
      key: `history:${row.id}`,
      kind: "history",
      row,
    }));
  }, [
    tab,
    online,
    poolTab,
    sortedPool,
    openTrips,
    acceptedOrders,
    activeOrders,
    activeTrip,
    delivered,
    cancelled,
  ]);

  const handleOpenOrder = useCallback(
    (orderId: string) => {
      router.push({ pathname: "/orders/[id]", params: { id: orderId } });
    },
    [router],
  );

  const openTrip = useCallback(() => {
    router.push("/trip");
  }, [router]);

  const doClaimOrder = useCallback(
    async (order: OrderWithDistance) => {
      if (anyClaimInFlight) {
        return;
      }
      setClaimingKey(`order:${order.id}`);
      setActionError(null);
      const result = await claimOrder(order.id);
      setClaimingKey(null);
      if (!result.ok) {
        setActionError(result.message);
        showToast("error", result.message);
        void refresh(true);
        return;
      }
      showToast("success", result.message);
      void refresh(true);
      router.push({ pathname: "/orders/[id]", params: { id: order.id } });
    },
    [anyClaimInFlight, refresh, router, showToast],
  );

  const confirmClaimOrder = useCallback(
    (order: OrderWithDistance) => {
      if (anyClaimInFlight) {
        return;
      }
      Alert.alert(
        `Claim ${order.order_number}?`,
        `You earn ${formatBdt(order.rider_cost)}. Collect ${formatBdt(
          order.total_payable,
        )} cash from the customer. The order is reserved for you once claimed.`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Claim order", onPress: () => void doClaimOrder(order) },
        ],
      );
    },
    [anyClaimInFlight, doClaimOrder],
  );

  const doClaimTrip = useCallback(
    async (trip: TripWithDistance) => {
      if (anyClaimInFlight) {
        return;
      }
      setClaimingKey(`trip:${trip.id}`);
      setActionError(null);
      const result = await claimTrip(trip.id);
      setClaimingKey(null);
      if (!result.ok) {
        setActionError(result.message);
        showToast("error", result.message);
        void refresh(true);
        return;
      }
      showToast("success", result.message);
      void refresh(true);
      router.push("/trip");
    },
    [anyClaimInFlight, refresh, router, showToast],
  );

  const confirmClaimTrip = useCallback(
    (trip: TripWithDistance) => {
      if (anyClaimInFlight) {
        return;
      }
      Alert.alert(
        "Claim this trip?",
        `${trip.order_count} orders · ${trip.estimated_distance_km.toFixed(
          1,
        )} km route · ${formatBdt(trip.total_payout)} payout. Collect ${formatBdt(
          trip.total_cod,
        )} cash in total.`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Claim trip", onPress: () => void doClaimTrip(trip) },
        ],
      );
    },
    [anyClaimInFlight, doClaimTrip],
  );

  const handleGoOnline = useCallback(async () => {
    const result = await setDuty(true);
    showToast(result.ok ? "success" : "error", result.message);
  }, [setDuty, showToast]);

  const handleFindLocation = useCallback(async () => {
    const coords = await refreshLocation();
    if (coords) {
      showToast("success", "Location found. Showing nearby orders.");
    } else {
      showToast(
        "info",
        "Still waiting for a GPS fix. Move to an open area or enable location access.",
      );
    }
  }, [refreshLocation, showToast]);

  const handleRefresh = useCallback(async () => {
    setPullRefreshing(true);
    try {
      await Promise.all([refresh(), loadHistory(true)]);
    } finally {
      setPullRefreshing(false);
    }
  }, [refresh, loadHistory]);

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<OrdersRow>) => {
      switch (item.kind) {
        case "poolOrder":
          return (
            <PoolOrderRow
              order={item.order}
              fresh={freshIds.has(item.order.id)}
              claiming={claimingKey === `order:${item.order.id}`}
              claimDisabled={anyClaimInFlight}
              onOpen={handleOpenOrder}
              onClaim={confirmClaimOrder}
            />
          );
        case "tripOffer":
          return (
            <TripOfferRow
              trip={item.trip}
              fresh={freshIds.has(item.trip.id)}
              claiming={claimingKey === `trip:${item.trip.id}`}
              claimDisabled={anyClaimInFlight}
              onClaim={confirmClaimTrip}
            />
          );
        case "activeOrder":
          return <ActiveOrderRow order={item.order} onOpen={handleOpenOrder} />;
        case "activeTrip":
          return <ActiveTripRow trip={item.trip} onOpenTrip={openTrip} />;
        case "history":
          return <HistoryRow row={item.row} onOpen={handleOpenOrder} />;
      }
    },
    [
      freshIds,
      claimingKey,
      anyClaimInFlight,
      handleOpenOrder,
      confirmClaimOrder,
      confirmClaimTrip,
      openTrip,
    ],
  );

  const listHeader = (
    <ZingoFlex direction="column" spacing={10}>
      {error ? <ZingoNotice tone="danger">{error}</ZingoNotice> : null}
      {actionError ? (
        <ZingoNotice tone="danger">{actionError}</ZingoNotice>
      ) : null}
      {(tab === "completed" || tab === "cancelled") &&
      historyError &&
      history.length > 0 ? (
        <ZingoNotice tone="danger">{historyError}</ZingoNotice>
      ) : null}
      {tab === "active" && !online ? (
        <ZingoNotice tone="info">
          You are offline, but your active deliveries keep sharing GPS and stay
          visible here until completed.
        </ZingoNotice>
      ) : null}

      {tab === "available" && online ? (
        <>
          {location.status === "denied" ? (
            <ZingoNotice tone="danger">
              {location.error ??
                "Location permission is off. Allow location access so nearby website orders can appear."}
            </ZingoNotice>
          ) : location.error ? (
            <ZingoNotice tone="info">{location.error}</ZingoNotice>
          ) : noLocationWithAll ? (
            <ZingoNotice tone="info">
              Location is unavailable, so every open order is shown instead of
              nearby ones.
            </ZingoNotice>
          ) : null}
          <ZingoFlex
            direction="row"
            spacing={8}
            alignItems="center"
            style={{
              borderRadius: 12,
              borderWidth: 1,
              borderColor: colors.line,
              backgroundColor: colors.surface,
              paddingHorizontal: 10,
              paddingVertical: 4,
              minHeight: 44,
            }}
          >
            <Icon
              name={location.coords ? "navigate" : "navigate-outline"}
              size={15}
              color={location.coords ? colors.brand700 : colors.muted}
            />
            <ZingoText
              variant="caption"
              tone="muted"
              numberOfLines={1}
              style={{ flex: 1 }}
            >
              {location.coords
                ? `Searching ${prefs.radiusKm} km around you`
                : location.status === "denied"
                  ? "Location permission off"
                  : location.status === "requesting"
                    ? "Finding your GPS position…"
                    : "Waiting for GPS"}
            </ZingoText>
            {!location.coords ? (
              <TextAction
                label={
                  location.status === "requesting" ? "Locating…" : "Find GPS"
                }
                onPress={() => void handleFindLocation()}
              />
            ) : null}
            <TextAction
              label="Map"
              accessibilityLabel="Open the map tab"
              onPress={() => router.push("/(tabs)/map")}
            />
          </ZingoFlex>

          <ZingoFlex direction="row" spacing={8} alignItems="center">
            <View style={{ flex: 1 }}>
              <SegmentedControl<PoolTab>
                options={[
                  { value: "orders", label: "Orders", count: pool.length },
                  { value: "trips", label: "Trips", count: openTrips.length },
                ]}
                value={poolTab}
                onChange={setPoolTab}
              />
            </View>
            {poolTab === "orders" ? (
              <PillButton
                label={SORT_LABELS[sort]}
                icon="options-outline"
                onPress={() => setFilterOpen(true)}
                accessibilityLabel={`Filter and sort nearby orders. Currently sorted by ${SORT_LABELS[sort]}.`}
              />
            ) : null}
          </ZingoFlex>
        </>
      ) : null}
    </ZingoFlex>
  );

  const renderEmpty = () => {
    if (tab === "available") {
      if (!online) {
        return (
          <EmptyState
            icon="moon-outline"
            title={
              profile?.is_available === false
                ? "You are offline"
                : "Duty status unavailable"
            }
            body="Available orders only appear while you are online. Go online to start receiving nearby website orders."
            action={
              <ZingoButton
                title={dutyBusy ? "Going online…" : "Go online"}
                loading={dutyBusy}
                disabled={dutyBusy}
                onPress={() => void handleGoOnline()}
              />
            }
          />
        );
      }
      if (waitingForLocation) {
        return (
          <EmptyState
            icon="locate-outline"
            title="Location needed for nearby orders"
            body="Zingo Rider shows orders placed near your current position. Find your GPS location to load the live pool."
            action={
              <ZingoButton
                title="Use my current location"
                loading={location.status === "requesting"}
                onPress={() => void handleFindLocation()}
              />
            }
          />
        );
      }
      if (poolTab === "orders") {
        if (loading && pool.length === 0) {
          return <ListSkeleton count={2} />;
        }
        return (
          <EmptyState
            icon="bicycle-outline"
            title={
              rawPoolCount > 0
                ? "No orders inside your radius"
                : "No nearby orders right now"
            }
            body={
              rawPoolCount > 0
                ? `${rawPoolCount} open ${
                    rawPoolCount === 1 ? "order is" : "orders are"
                  } outside ${prefs.radiusKm} km. Widen your search radius or move closer to the pickup area.`
                : "New Zingo website orders placed near you will appear here automatically and alert you while you are online."
            }
            action={
              <ZingoFlex direction="column" spacing={8}>
                {rawPoolCount > 0 && prefs.radiusKm < 12 ? (
                  <ZingoButton
                    title="Widen search radius"
                    variant="secondary"
                    onPress={() => router.push("/(tabs)/map")}
                  />
                ) : null}
                <ZingoButton
                  title="Refresh orders"
                  variant="ghost"
                  onPress={() => void handleRefresh()}
                />
              </ZingoFlex>
            }
          />
        );
      }
      return (
        <EmptyState
          icon="git-network-outline"
          title="No open trips nearby"
          body="Multi-order delivery trips are grouped by the Zingo dispatch team. Open trips near you will show here when available."
        />
      );
    }

    if (tab === "accepted") {
      if (loading && mine.active.length === 0) {
        return <ListSkeleton count={2} />;
      }
      return (
        <EmptyState
          icon="briefcase-outline"
          title="No accepted orders"
          body="Orders you claim while the store is still preparing appear here. They move to Active once pickup is ready or after you start collecting."
          action={
            <ZingoButton
              title="Browse available orders"
              variant="secondary"
              onPress={() => setTab("available")}
            />
          }
        />
      );
    }

    if (tab === "active") {
      if (loading && mine.active.length === 0 && !activeTrip) {
        return <ListSkeleton count={2} />;
      }
      return (
        <EmptyState
          icon="navigate-outline"
          title="No active deliveries"
          body="Orders ready for pickup, purchase-completed orders and deliveries on the way to the customer appear here with the guided next step."
          action={
            <ZingoButton
              title="Browse available orders"
              variant="secondary"
              onPress={() => setTab("available")}
            />
          }
        />
      );
    }

    const kind = tab === "completed" ? "delivered" : "cancelled";
    const rowsForKind = kind === "delivered" ? delivered : cancelled;
    if (historyError && history.length === 0) {
      return (
        <EmptyState
          icon="cloud-offline-outline"
          title="Could not load history"
          body={historyError}
          action={
            <ZingoButton
              title="Try again"
              variant="secondary"
              onPress={() => void loadHistory(true)}
            />
          }
        />
      );
    }
    if ((historyLoading || !historyLoaded) && rowsForKind.length === 0) {
      return <ListSkeleton count={2} />;
    }
    if (rowsForKind.length === 0) {
      return kind === "delivered" ? (
        <EmptyState
          icon="receipt-outline"
          title="No completed deliveries yet"
          body="Delivered orders and rider earnings appear here after you complete a delivery."
          action={
            <ZingoButton
              title="View active deliveries"
              variant="secondary"
              onPress={() => setTab("active")}
            />
          }
        />
      ) : (
        <EmptyState
          icon="close-circle-outline"
          title="No cancelled orders"
          body="Cancelled deliveries linked to your rider account are listed here for reference."
        />
      );
    }
    return null;
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScreenHeader
        eyebrow="Delivery work"
        title="Orders"
        subtitle={
          online
            ? `${pool.length} nearby · ${openTrips.length} ${
                openTrips.length === 1 ? "trip" : "trips"
              } · within ${prefs.radiusKm} km`
            : "Go online to unlock the delivery pool"
        }
        right={
          <ZingoBadge tone={online ? "success" : "neutral"}>
            {online ? "Online" : "Offline"}
          </ZingoBadge>
        }
      />

      <View style={{ paddingHorizontal: isTablet ? 24 : 14, paddingBottom: 6 }}>
        <ChipTabs<OrdersTab>
          options={tabOptions}
          value={tab}
          onChange={setTab}
        />
      </View>

      <FlatList
        key={tab}
        style={{ flex: 1 }}
        data={rows}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        initialNumToRender={6}
        maxToRenderPerBatch={6}
        windowSize={7}
        removeClippedSubviews
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: isTablet ? 24 : 14,
          paddingTop: 8,
          paddingBottom: 24,
        }}
        ItemSeparatorComponent={ListSeparator}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={<View style={{ marginTop: 6 }}>{renderEmpty()}</View>}
        refreshControl={
          <RefreshControl
            refreshing={refreshing || pullRefreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={colors.brand700}
            colors={[colors.brand700]}
            progressBackgroundColor={colors.surface}
          />
        }
      />

      <Sheet
        visible={filterOpen}
        title="Filter & sort"
        onClose={() => setFilterOpen(false)}
      >
        <ZingoText variant="eyebrow" tone="muted">
          POOL TYPE
        </ZingoText>
        <SegmentedControl<PoolTab>
          options={[
            { value: "orders", label: "Orders", count: pool.length },
            { value: "trips", label: "Trips", count: openTrips.length },
          ]}
          value={poolTab}
          onChange={setPoolTab}
        />
        {poolTab === "orders" ? (
          <>
            <ZingoText variant="eyebrow" tone="muted">
              SORT BY
            </ZingoText>
            <SegmentedControl<SortKey>
              options={[
                { value: "nearest", label: "Nearest" },
                { value: "payout", label: "Payout" },
                { value: "pickup", label: "Pickup" },
              ]}
              value={sort}
              onChange={setSort}
            />
          </>
        ) : null}
        <ZingoButton title="Done" onPress={() => setFilterOpen(false)} />
      </Sheet>
    </View>
  );
}

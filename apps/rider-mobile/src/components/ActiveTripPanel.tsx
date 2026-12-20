import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  ZingoBadge,
  ZingoButton,
  ZingoInput,
  ZingoNotice,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { HoldToConfirmButton } from "@/components/HoldToConfirmButton";
import {
  EmptyState,
  Icon,
  ListSkeleton,
  PillButton,
  ScreenScroll,
  StickyFooter,
} from "@/components/ui";
import { uuidV4 } from "@/lib/base64";
import {
  formatBdt,
  formatKm,
  formatTime,
  tripStopStatusLabel,
  tripStopStatusTone,
} from "@/lib/format";
import {
  completeTripStop,
  recordTripStopException,
} from "@/rider/api";
import { mapsDirectionsUrl, mapsSearchUrl, telUrl } from "@/rider/geo";
import { useRider } from "@/rider/RiderProvider";
import type {
  RiderTripStop,
  TripStopExceptionType,
} from "@/rider/types";

const EXCEPTIONS: ReadonlyArray<{
  value: TripStopExceptionType;
  label: string;
}> = [
  { value: "wrong_pin", label: "Wrong pin / address" },
  { value: "customer_unavailable", label: "Customer unavailable" },
  { value: "supplier_closed", label: "Supplier closed" },
  { value: "failed", label: "Could not complete stop" },
];

function stopDirectionsUrl(stop: RiderTripStop): string {
  if (stop.lat !== null && stop.lng !== null) {
    return mapsDirectionsUrl(stop.lat, stop.lng);
  }
  return mapsSearchUrl(
    [stop.label, stop.address, stop.area].filter(Boolean).join(", "),
  );
}

/** Sequenced trip stop checklist for the rider's active delivery trip. */
export function ActiveTripPanel() {
  const { activeTrip, loading, refresh, refreshing, error, showToast } =
    useRider();
  const { colors } = useZingoTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [busyStopId, setBusyStopId] = useState<string | null>(null);
  const [exceptionStopId, setExceptionStopId] = useState<string | null>(null);
  const [exceptionType, setExceptionType] =
    useState<TripStopExceptionType | null>(null);
  const [exceptionDetail, setExceptionDetail] = useState("");
  const [exceptionBusy, setExceptionBusy] = useState(false);
  const [exceptionError, setExceptionError] = useState<string | null>(null);
  const completionKeysRef = useRef<Map<string, string>>(new Map());

  const trip = activeTrip;
  const nextStop = trip?.stops.find((stop) => stop.is_next) ?? null;
  const nextOpen =
    nextStop !== null &&
    (nextStop.status === "pending" || nextStop.status === "arrived");
  const completedCount =
    trip?.stops.filter((stop) => stop.status === "completed").length ?? 0;

  async function handleComplete(stop: RiderTripStop) {
    if (busyStopId) {
      return;
    }
    setBusyStopId(stop.id);
    const key = `${stop.id}:${stop.status}`;
    let completionKey = completionKeysRef.current.get(key);
    if (!completionKey) {
      completionKey = uuidV4();
      completionKeysRef.current.set(key, completionKey);
    }
    const result = await completeTripStop(stop.id, completionKey);
    setBusyStopId(null);
    if (!result.ok) {
      showToast("error", result.message);
      return;
    }
    completionKeysRef.current.delete(key);
    setExceptionStopId(null);
    setExceptionType(null);
    setExceptionDetail("");
    void Haptics.notificationAsync(
      Haptics.NotificationFeedbackType.Success,
    ).catch(() => undefined);
    showToast("success", result.message);
    await refresh(true);
  }

  async function handleException(stop: RiderTripStop) {
    if (exceptionBusy) {
      return;
    }
    if (!exceptionType) {
      setExceptionError("Choose what went wrong at this stop.");
      return;
    }
    setExceptionBusy(true);
    setExceptionError(null);
    const result = await recordTripStopException(
      stop.id,
      exceptionType,
      exceptionDetail.trim() || null,
    );
    setExceptionBusy(false);
    if (!result.ok) {
      setExceptionError(result.message);
      return;
    }
    setExceptionStopId(null);
    setExceptionType(null);
    setExceptionDetail("");
    showToast("success", result.message);
    await refresh(true);
  }

  function openDirections(stop: RiderTripStop) {
    void Linking.openURL(stopDirectionsUrl(stop)).catch(() => {
      showToast("error", "No maps app could open that stop.");
    });
  }

  function callStop(stop: RiderTripStop) {
    if (!stop.phone) {
      return;
    }
    void Linking.openURL(telUrl(stop.phone)).catch(() => {
      showToast("error", "Calling is not available on this device.");
    });
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScreenScroll
        refreshing={refreshing}
        onRefresh={() => void refresh()}
        contentStyle={{
          gap: 10,
          paddingBottom: nextOpen
            ? 112 + insets.bottom
            : 24 + insets.bottom,
        }}
      >
        {error ? <ZingoNotice tone="danger">{error}</ZingoNotice> : null}

        {loading && !trip ? (
          <ListSkeleton count={2} />
        ) : !trip ? (
          <EmptyState
            icon="git-network-outline"
            title="No active trip"
            body="When you claim a multi-order delivery trip it appears here with the sequenced pickup and drop-off stops."
            action={
              <PillButton
                label="Browse available trips"
                icon="receipt-outline"
                tone="brand"
                onPress={() => router.replace("/(tabs)/orders")}
              />
            }
          />
        ) : (
          <>
            <View
              style={{
                backgroundColor: colors.brand900,
                borderRadius: 16,
                padding: 12,
                gap: 8,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 7,
                    flexShrink: 1,
                  }}
                >
                  <Icon
                    name="git-network-outline"
                    size={18}
                    color={colors.white}
                  />
                  <ZingoText variant="cardTitle" tone="onDark">
                    Active delivery trip
                  </ZingoText>
                </View>
                <ZingoBadge tone="warning">{trip.zone_name}</ZingoBadge>
              </View>

              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 14 }}>
                <View style={{ gap: 1 }}>
                  <ZingoText variant="caption" tone="onDarkMuted">
                    Payout
                  </ZingoText>
                  <ZingoText variant="cardTitle" tone="onDark">
                    {formatBdt(trip.total_payout)}
                  </ZingoText>
                </View>
                <View style={{ gap: 1 }}>
                  <ZingoText variant="caption" tone="onDarkMuted">
                    COD remaining
                  </ZingoText>
                  <ZingoText variant="cardTitle" tone="onDark">
                    {formatBdt(trip.total_cod_remaining)}
                  </ZingoText>
                </View>
                <View style={{ gap: 1 }}>
                  <ZingoText variant="caption" tone="onDarkMuted">
                    Stops done
                  </ZingoText>
                  <ZingoText variant="cardTitle" tone="onDark">
                    {completedCount}/{trip.stops.length}
                  </ZingoText>
                </View>
              </View>
            </View>

            {trip.stops.map((stop, index) => {
              const isNext = stop.is_next;
              const open = stop.status === "pending" || stop.status === "arrived";
              const completed = stop.status === "completed";
              const failed = stop.status === "failed";
              return (
                <View
                  key={stop.id}
                  style={{
                    backgroundColor: colors.surface,
                    borderRadius: 16,
                    borderWidth: isNext ? 1.5 : 1,
                    borderColor: isNext ? colors.brand600 : colors.line,
                    padding: 12,
                    gap: 8,
                  }}
                >
                  <View
                    style={{
                      flexDirection: "row",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 6,
                    }}
                  >
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8,
                        flexShrink: 1,
                      }}
                    >
                      <View
                        style={{
                          width: 26,
                          height: 26,
                          borderRadius: 13,
                          backgroundColor: isNext
                            ? colors.brand700
                            : completed
                              ? colors.brand50
                              : colors.surface2,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        {completed ? (
                          <Icon
                            name="checkmark"
                            size={15}
                            color={colors.brand700}
                          />
                        ) : (
                          <ZingoText
                            variant="label"
                            style={{
                              color: isNext ? colors.white : colors.muted,
                            }}
                          >
                            {index + 1}
                          </ZingoText>
                        )}
                      </View>
                      <ZingoText
                        variant="eyebrow"
                        tone={isNext ? "brand" : "muted"}
                        numberOfLines={1}
                      >
                        {stop.kind === "pickup" ? "PICKUP" : "DROP-OFF"}
                      </ZingoText>
                    </View>
                    <View
                      style={{
                        flexDirection: "row",
                        flexWrap: "wrap",
                        gap: 5,
                        justifyContent: "flex-end",
                      }}
                    >
                      {isNext ? (
                        <ZingoBadge tone="brand">Next stop</ZingoBadge>
                      ) : null}
                      <ZingoBadge tone={tripStopStatusTone(stop.status)}>
                        {tripStopStatusLabel(stop.status)}
                      </ZingoBadge>
                    </View>
                  </View>

                  <View style={{ gap: 2 }}>
                    <ZingoText variant="cardTitle">{stop.label}</ZingoText>
                    {stop.address || stop.area ? (
                      <ZingoText variant="bodySmall" tone="muted">
                        {[stop.address, stop.area].filter(Boolean).join(", ")}
                      </ZingoText>
                    ) : null}
                    <ZingoText variant="caption" tone="subtle">
                      {stop.sequence > 0 ? `Stop ${stop.sequence} · ` : ""}
                      {stop.distance_from_prev_km > 0
                        ? `${formatKm(stop.distance_from_prev_km)} from previous · `
                        : ""}
                      {stop.eta_minutes !== null
                        ? `~${stop.eta_minutes} min`
                        : "ETA pending"}
                    </ZingoText>
                  </View>

                  {stop.cod_amount !== null && stop.cod_amount > 0 ? (
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        borderRadius: 10,
                        backgroundColor: "#FFFBEB",
                        borderWidth: 1,
                        borderColor: "#FDE68A",
                        paddingHorizontal: 10,
                        paddingVertical: 8,
                      }}
                    >
                      <ZingoText variant="label" style={{ color: "#92400E" }}>
                        Cash to collect
                      </ZingoText>
                      <ZingoText
                        variant="cardTitle"
                        style={{ color: "#92400E" }}
                      >
                        {formatBdt(stop.cod_amount)}
                      </ZingoText>
                    </View>
                  ) : null}

                  {stop.orders.length > 0 ? (
                    <View style={{ gap: 5 }}>
                      {stop.orders.map((order) => (
                        <Pressable
                          key={`${stop.id}:${order.order_id}`}
                          accessibilityRole="button"
                          accessibilityLabel={`Open order ${order.order_number}`}
                          onPress={() =>
                            router.push({
                              pathname: "/orders/[id]",
                              params: { id: order.order_id },
                            })
                          }
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 7,
                            borderRadius: 10,
                            backgroundColor: colors.surface2,
                            paddingHorizontal: 10,
                            paddingVertical: 7,
                          }}
                        >
                          <Icon
                            name="cube-outline"
                            size={14}
                            color={colors.brand700}
                          />
                          <View style={{ flex: 1, gap: 1 }}>
                            <ZingoText variant="label" tone="brand">
                              {order.order_number}
                            </ZingoText>
                            <ZingoText
                              variant="caption"
                              tone="muted"
                              numberOfLines={1}
                            >
                              {order.items
                                .map(
                                  (item) => `${item.name} ×${item.quantity}`,
                                )
                                .join(", ") || "Items listed in order"}
                            </ZingoText>
                          </View>
                          <Icon
                            name="chevron-forward"
                            size={15}
                            color={colors.subtle}
                          />
                        </Pressable>
                      ))}
                    </View>
                  ) : null}

                  {stop.completed_at ? (
                    <ZingoText variant="caption" tone="subtle">
                      Completed at {formatTime(stop.completed_at)}
                    </ZingoText>
                  ) : null}

                  {stop.locked_reason && !completed && !failed ? (
                    <ZingoNotice tone="info">{stop.locked_reason}</ZingoNotice>
                  ) : null}

                  {isNext && open ? (
                    <View style={{ gap: 8 }}>
                      <View style={{ flexDirection: "row", gap: 8 }}>
                        <View style={{ flex: 1 }}>
                          <PillButton
                            label="Navigate"
                            icon="navigate-outline"
                            tone="brand"
                            onPress={() => openDirections(stop)}
                          />
                        </View>
                        {stop.phone ? (
                          <View style={{ flex: 1 }}>
                            <PillButton
                              label="Call"
                              icon="call-outline"
                              onPress={() => callStop(stop)}
                            />
                          </View>
                        ) : null}
                      </View>

                      {exceptionStopId === stop.id ? (
                        <View
                          style={{
                            gap: 8,
                            borderRadius: 14,
                            borderWidth: 1,
                            borderColor: "#FDE68A",
                            backgroundColor: "#FFFBEB",
                            padding: 12,
                          }}
                        >
                          <ZingoText
                            variant="body"
                            style={{ fontWeight: "800", color: "#92400E" }}
                          >
                            What went wrong at this stop?
                          </ZingoText>
                          <View
                            style={{
                              flexDirection: "row",
                              flexWrap: "wrap",
                              gap: 8,
                            }}
                          >
                            {EXCEPTIONS.map((option) => {
                              const selected = exceptionType === option.value;
                              return (
                                <Pressable
                                  key={option.value}
                                  accessibilityRole="button"
                                  accessibilityState={{ selected }}
                                  onPress={() => {
                                    setExceptionType(option.value);
                                    setExceptionError(null);
                                  }}
                                  style={{
                                    minHeight: 38,
                                    paddingHorizontal: 11,
                                    borderRadius: 999,
                                    justifyContent: "center",
                                    borderWidth: 1,
                                    borderColor: selected
                                      ? "#B45309"
                                      : "#FDE68A",
                                    backgroundColor: selected
                                      ? "#B45309"
                                      : colors.surface,
                                  }}
                                >
                                  <ZingoText
                                    variant="label"
                                    style={{
                                      color: selected
                                        ? colors.white
                                        : "#92400E",
                                    }}
                                  >
                                    {option.label}
                                  </ZingoText>
                                </Pressable>
                              );
                            })}
                          </View>
                          <ZingoInput
                            label="Details (optional)"
                            value={exceptionDetail}
                            onChangeText={setExceptionDetail}
                            placeholder="Tell the admin team what happened"
                            maxLength={300}
                            multiline
                            numberOfLines={3}
                            style={{ minHeight: 82, textAlignVertical: "top" }}
                          />
                          {exceptionError ? (
                            <ZingoNotice tone="danger">
                              {exceptionError}
                            </ZingoNotice>
                          ) : null}
                          <View style={{ flexDirection: "row", gap: 8 }}>
                            <View style={{ flex: 1 }}>
                              <ZingoButton
                                title={
                                  exceptionBusy ? "Sending…" : "Send issue"
                                }
                                loading={exceptionBusy}
                                disabled={exceptionBusy}
                                onPress={() => void handleException(stop)}
                              />
                            </View>
                            <View style={{ flex: 1 }}>
                              <ZingoButton
                                title="Cancel"
                                variant="ghost"
                                disabled={exceptionBusy}
                                onPress={() => {
                                  setExceptionStopId(null);
                                  setExceptionError(null);
                                }}
                              />
                            </View>
                          </View>
                        </View>
                      ) : (
                        <PillButton
                          label="Report an issue at this stop"
                          icon="alert-circle-outline"
                          onPress={() => {
                            setExceptionStopId(stop.id);
                            setExceptionType(null);
                            setExceptionDetail("");
                            setExceptionError(null);
                          }}
                        />
                      )}
                    </View>
                  ) : null}
                </View>
              );
            })}

            {nextStop === null ? (
              <ZingoNotice tone="info">
                All trip stops are resolved. Your trip will close automatically
                once the final stop is synced.
              </ZingoNotice>
            ) : null}

            <PillButton
              label="View route on map"
              icon="map-outline"
              tone="brand"
              onPress={() => router.push("/(tabs)/map")}
            />

            <ZingoText variant="caption" tone="subtle">
              Complete each stop in sequence. Hold to confirm pickup or delivery
              so a pocket tap cannot mark a stop by accident.
            </ZingoText>
          </>
        )}
      </ScreenScroll>

      {trip && nextStop && nextOpen ? (
        <StickyFooter>
          <HoldToConfirmButton
            title={
              nextStop.kind === "pickup"
                ? "Hold to confirm pickup"
                : "Hold to confirm delivery"
            }
            hint={
              nextStop.kind === "pickup"
                ? "Hold until the bar fills once every item at this stop is collected."
                : "Hold until the bar fills once the order is handed over and cash is collected."
            }
            busy={busyStopId === nextStop.id}
            disabled={busyStopId !== null}
            onConfirm={() => void handleComplete(nextStop)}
          />
        </StickyFooter>
      ) : null}
    </View>
  );
}

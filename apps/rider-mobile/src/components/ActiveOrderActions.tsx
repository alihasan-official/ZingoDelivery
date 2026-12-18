import * as Haptics from "expo-haptics";
import { useState } from "react";
import { Linking, Pressable, View } from "react-native";

import {
  ZingoNotice,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { HoldToConfirmButton } from "@/components/HoldToConfirmButton";
import { ProofUploader } from "@/components/ProofUploader";
import { Icon, PillButton } from "@/components/ui";
import { formatBdt } from "@/lib/format";
import {
  completeDelivery,
  markOrderPickedUp,
  setPickupStopCompleted,
} from "@/rider/api";
import { mapsDirectionsUrl, mapsSearchUrl, telUrl } from "@/rider/geo";
import { useRider } from "@/rider/RiderProvider";
import type { RiderActiveOrder } from "@/rider/types";

/**
 * Pickup checklist and delivery completion flow for a single active order.
 * Trip orders are intentionally excluded: they move through trip stops.
 */
export function ActiveOrderActions({ order }: { order: RiderActiveOrder }) {
  const { refresh, showToast } = useRider();
  const { colors, spacing } = useZingoTheme();

  const [busyStopKey, setBusyStopKey] = useState<string | null>(null);
  const [busyPickup, setBusyPickup] = useState(false);
  const [busyDelivery, setBusyDelivery] = useState(false);
  const [pickupError, setPickupError] = useState<string | null>(null);
  const [deliveryError, setDeliveryError] = useState<string | null>(null);
  const [cashConfirmed, setCashConfirmed] = useState(false);

  const stops = order.pickup_stops;
  const hasStopKeys = stops.some((stop) => stop.stop_key);
  const completedStops = stops.filter((stop) => stop.completed).length;
  const allTicked =
    !hasStopKeys ||
    stops.length === 0 ||
    stops.every((stop) => stop.completed);
  const pickupDone = order.status === "out_for_delivery";
  const pickupReady = order.status === "ready_for_pickup";
  const codDue = order.total_payable > 0;

  async function toggleStop(stopKey: string, nextCompleted: boolean) {
    if (busyStopKey || busyPickup) {
      return;
    }
    setBusyStopKey(stopKey);
    setPickupError(null);
    const result = await setPickupStopCompleted(
      order.id,
      stopKey,
      nextCompleted,
    );
    setBusyStopKey(null);
    if (!result.ok) {
      setPickupError(result.message);
      return;
    }
    await refresh(true);
  }

  async function confirmPickup() {
    if (busyPickup) {
      return;
    }
    if (!allTicked) {
      setPickupError(
        "Tick every pickup stop as collected first, then hold to confirm pickup.",
      );
      return;
    }
    setBusyPickup(true);
    setPickupError(null);
    const result = await markOrderPickedUp(order.id);
    setBusyPickup(false);
    if (!result.ok) {
      setPickupError(result.message);
      return;
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
      () => undefined,
    );
    showToast("success", result.message);
    await refresh(true);
  }

  async function confirmDelivery() {
    if (busyDelivery) {
      return;
    }
    if (codDue && !cashConfirmed) {
      setDeliveryError(
        `Confirm you have collected ${formatBdt(order.total_payable)} cash before completing the delivery.`,
      );
      return;
    }
    setBusyDelivery(true);
    setDeliveryError(null);
    const result = await completeDelivery(order.id, order.total_payable);
    setBusyDelivery(false);
    if (!result.ok) {
      setDeliveryError(result.message);
      return;
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
      () => undefined,
    );
    showToast("success", result.message);
    await refresh(true);
  }

  function openUrl(url: string, failure: string) {
    void Linking.openURL(url).catch(() => showToast("error", failure));
  }

  function directionsForStop(stop: (typeof stops)[number]): string {
    if (stop.lat !== null && stop.lng !== null) {
      return mapsDirectionsUrl(stop.lat, stop.lng);
    }
    return mapsSearchUrl([stop.label, stop.area].filter(Boolean).join(", "));
  }

  function customerDirections(): string {
    if (order.delivery_lat !== null && order.delivery_lng !== null) {
      return mapsDirectionsUrl(order.delivery_lat, order.delivery_lng);
    }
    return mapsSearchUrl(order.delivery_address);
  }

  if (!pickupDone) {
    return (
      <View style={{ gap: spacing.md }}>
        <View
          style={{
            backgroundColor: colors.surface,
            borderRadius: 18,
            borderWidth: 1,
            borderColor: colors.line,
            padding: spacing.md,
            gap: 10,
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
            <ZingoText variant="cardTitle">Pickup checklist</ZingoText>
            <ZingoText variant="label" tone="brand">
              {hasStopKeys
                ? `${completedStops}/${stops.length} collected`
                : `${stops.length} ${stops.length === 1 ? "stop" : "stops"}`}
            </ZingoText>
          </View>

          {stops.length === 0 ? (
            <ZingoNotice tone="info">
              No separate supplier stops are listed for this order. Collect it
              from the Zingo origin, then confirm pickup.
            </ZingoNotice>
          ) : null}

          {stops.map((stop, index) => {
            const stopKey = stop.stop_key;
            const busy = busyStopKey === stopKey;
            return (
              <View
                key={stopKey ?? `${stop.kind}:${stop.label}:${index}`}
                style={{
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: stop.completed ? colors.brand200 : colors.line,
                  backgroundColor: stop.completed
                    ? colors.brand50
                    : colors.surface2,
                  padding: 11,
                  gap: 8,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 9 }}>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{
                      checked: stop.completed,
                      disabled: !stopKey || busy,
                    }}
                    accessibilityLabel={`Mark ${stop.label} as collected`}
                    disabled={!stopKey || busy}
                    onPress={() => {
                      if (stopKey) {
                        void toggleStop(stopKey, !stop.completed);
                      }
                    }}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 9,
                      borderWidth: 1.5,
                      borderColor: stop.completed
                        ? colors.brand700
                        : colors.line,
                      backgroundColor: stop.completed
                        ? colors.brand700
                        : colors.surface,
                      alignItems: "center",
                      justifyContent: "center",
                      marginTop: 1,
                    }}
                  >
                    {stop.completed ? (
                      <Icon name="checkmark" size={17} color={colors.white} />
                    ) : null}
                  </Pressable>
                  <View style={{ flex: 1, gap: 2 }}>
                    <ZingoText variant="body" style={{ fontWeight: "800" }}>
                      {stop.label}
                    </ZingoText>
                    <ZingoText variant="caption" tone="muted">
                      {stop.kind === "origin" ? "Zingo origin" : "Supplier pickup"}
                      {stop.area ? ` · ${stop.area}` : ""}
                    </ZingoText>
                    {stop.items.length > 0 ? (
                      <ZingoText variant="caption" tone="subtle">
                        {stop.items
                          .map((item) => `${item.name} ×${item.quantity}`)
                          .join(", ")}
                      </ZingoText>
                    ) : null}
                    {!stopKey ? (
                      <ZingoText variant="caption" tone="subtle">
                        Tick becomes available after the next sync.
                      </ZingoText>
                    ) : null}
                  </View>
                </View>

                <View style={{ flexDirection: "row", gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <PillButton
                      label="Navigate"
                      icon="navigate-outline"
                      tone="brand"
                      onPress={() =>
                        openUrl(
                          directionsForStop(stop),
                          "No maps app could open that pickup stop.",
                        )
                      }
                    />
                  </View>
                  {stop.phone ? (
                    <View style={{ flex: 1 }}>
                      <PillButton
                        label="Call"
                        icon="call-outline"
                        onPress={() =>
                          openUrl(
                            telUrl(stop.phone as string),
                            "Calling is not available on this device.",
                          )
                        }
                      />
                    </View>
                  ) : null}
                </View>
              </View>
            );
          })}

          {!pickupReady ? (
            <ZingoNotice tone="info">
              The store is still preparing this order (
              {order.status === "confirmed"
                ? "confirmed"
                : order.status === "preparing"
                  ? "preparing"
                  : order.status.replace(/_/g, " ")}
              ). You can tick collected pickup stops now; pickup confirmation
              unlocks when the order is ready for pickup.
            </ZingoNotice>
          ) : null}

          {pickupError ? (
            <ZingoNotice tone="danger">{pickupError}</ZingoNotice>
          ) : null}

          <HoldToConfirmButton
            title="Hold to confirm pickup"
            hint={
              !pickupReady
                ? "Waiting for the order to be marked ready for pickup."
                : hasStopKeys && !allTicked
                  ? "Tick every pickup stop as collected to unlock confirmation."
                  : "Hold until the bar fills once you have every item for this order."
            }
            busy={busyPickup}
            disabled={
              busyPickup ||
              busyStopKey !== null ||
              !pickupReady ||
              (hasStopKeys && !allTicked)
            }
            onConfirm={() => void confirmPickup()}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={{ gap: spacing.md }}>
      <View
        style={{
          backgroundColor: "#FFFBEB",
          borderRadius: 18,
          borderWidth: 1,
          borderColor: "#FDE68A",
          padding: spacing.md,
          gap: 8,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
          <Icon name="cash-outline" size={18} color="#B45309" />
          <ZingoText variant="eyebrow" style={{ color: "#92400E" }}>
            CASH ON DELIVERY
          </ZingoText>
        </View>
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-end",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <View style={{ gap: 2, flex: 1 }}>
            <ZingoText variant="title1" style={{ color: "#92400E" }}>
              {formatBdt(order.total_payable)}
            </ZingoText>
            <ZingoText variant="caption" style={{ color: "#B45309" }}>
              {codDue
                ? "Collect this exact amount from the customer before completing delivery. It is added to your COD ledger."
                : "This order has nothing to collect. Complete the handover below."}
            </ZingoText>
          </View>
          <View style={{ alignItems: "flex-end", gap: 2 }}>
            <ZingoText variant="caption" style={{ color: "#B45309" }}>
              Your earning
            </ZingoText>
            <ZingoText variant="cardTitle" style={{ color: colors.brand800 }}>
              {formatBdt(order.rider_cost)}
            </ZingoText>
          </View>
        </View>

        {codDue ? (
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: cashConfirmed }}
            onPress={() => {
              setCashConfirmed((value) => !value);
              setDeliveryError(null);
            }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: cashConfirmed ? colors.brand600 : "#FDE68A",
              backgroundColor: cashConfirmed ? colors.brand50 : colors.surface,
              paddingHorizontal: 11,
              paddingVertical: 9,
            }}
          >
            <View
              style={{
                width: 24,
                height: 24,
                borderRadius: 8,
                borderWidth: 1.5,
                borderColor: cashConfirmed ? colors.brand700 : "#B45309",
                backgroundColor: cashConfirmed ? colors.brand700 : colors.surface,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {cashConfirmed ? (
                <Icon name="checkmark" size={15} color={colors.white} />
              ) : null}
            </View>
            <ZingoText
              variant="bodySmall"
              style={{ flex: 1, fontWeight: "700", color: "#92400E" }}
            >
              I have collected {formatBdt(order.total_payable)} cash from the
              customer
            </ZingoText>
          </Pressable>
        ) : null}
      </View>

      <View
        style={{
          backgroundColor: colors.surface,
          borderRadius: 18,
          borderWidth: 1,
          borderColor: colors.line,
          padding: spacing.md,
          gap: 10,
        }}
      >
        <ZingoText variant="cardTitle">Drop-off contact</ZingoText>
        <ZingoText variant="bodySmall" tone="muted">
          {order.customer_name || "Customer"}
          {order.customer_phone ? ` · ${order.customer_phone}` : ""}
        </ZingoText>
        <ZingoText variant="bodySmall">{order.delivery_address}</ZingoText>
        {order.delivery_note ? (
          <ZingoText variant="caption" tone="muted">
            Note: {order.delivery_note}
          </ZingoText>
        ) : null}
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <PillButton
              label="Navigate"
              icon="navigate-outline"
              tone="brand"
              onPress={() =>
                openUrl(
                  customerDirections(),
                  "No maps app could open the drop-off address.",
                )
              }
            />
          </View>
          {order.customer_phone ? (
            <View style={{ flex: 1 }}>
              <PillButton
                label="Call customer"
                icon="call-outline"
                onPress={() =>
                  openUrl(
                    telUrl(order.customer_phone),
                    "Calling is not available on this device.",
                  )
                }
              />
            </View>
          ) : null}
        </View>
      </View>

      <ProofUploader
        orderId={order.id}
        onUploaded={(uploaded) => {
          if (uploaded) {
            showToast("success", "Proof photo attached to this delivery.");
          }
        }}
      />

      {deliveryError ? (
        <ZingoNotice tone="danger">{deliveryError}</ZingoNotice>
      ) : null}

      <HoldToConfirmButton
        title="Hold to complete delivery"
        hint={
          codDue && !cashConfirmed
            ? `Tick the cash confirmation above to unlock delivery completion.`
            : `Complete the handover first. ${
                order.delivery_lat !== null && order.delivery_lng !== null
                  ? "Drop-off pin is saved for your route."
                  : ""
              }`
        }
        busy={busyDelivery}
        disabled={busyDelivery || (codDue && !cashConfirmed)}
        onConfirm={() => void confirmDelivery()}
      />
    </View>
  );
}

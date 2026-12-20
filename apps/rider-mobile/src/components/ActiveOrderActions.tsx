import * as Haptics from "expo-haptics";
import { useEffect, useState } from "react";
import { Linking, Pressable, View } from "react-native";

import {
  ZingoNotice,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { HoldToConfirmButton } from "@/components/HoldToConfirmButton";
import { Icon, PillButton, ProgressBar } from "@/components/ui";
import { formatBdt } from "@/lib/format";
import {
  completeDelivery,
  markOrderPickedUp,
  setOrderItemPickedUp,
} from "@/rider/api";
import { mapsDirectionsUrl, mapsSearchUrl, telUrl } from "@/rider/geo";
import { useRider } from "@/rider/RiderProvider";
import type { RiderActiveOrder } from "@/rider/types";

export type ActiveOrderFlow = {
  busyItemId: string | null;
  busyPickup: boolean;
  busyDelivery: boolean;
  pickupError: string | null;
  deliveryError: string | null;
  cashConfirmed: boolean;
  setCashConfirmed: (next: boolean) => void;
  pickedItemCount: number;
  allItemsPicked: boolean;
  pickupDone: boolean;
  pickupReady: boolean;
  codDue: boolean;
  toggleItem: (itemId: string) => Promise<void>;
  confirmPickup: () => Promise<void>;
  confirmDelivery: () => Promise<void>;
};

/**
 * Pickup checklist and delivery completion state for a single active order.
 * Duplicate taps are ignored while a request is in flight. Trip orders are
 * intentionally excluded: they move through trip stops.
 */
export function useActiveOrderFlow(order: RiderActiveOrder): ActiveOrderFlow {
  const { refresh, showToast } = useRider();

  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [busyPickup, setBusyPickup] = useState(false);
  const [busyDelivery, setBusyDelivery] = useState(false);
  const [pickupError, setPickupError] = useState<string | null>(null);
  const [deliveryError, setDeliveryError] = useState<string | null>(null);
  const [cashConfirmed, setCashConfirmedState] = useState(false);

  useEffect(() => {
    setBusyItemId(null);
    setBusyPickup(false);
    setBusyDelivery(false);
    setPickupError(null);
    setDeliveryError(null);
    setCashConfirmedState(false);
  }, [order.id]);

  const pickedItemCount = order.items.filter(
    (item) => item.item_status === "purchased",
  ).length;
  const allItemsPicked =
    order.items.length > 0 &&
    order.items.every((item) => item.item_status === "purchased");
  const pickupDone = order.status === "out_for_delivery";
  const pickupReady = order.status === "ready_for_pickup";
  const codDue = order.total_payable > 0;

  function setCashConfirmed(next: boolean) {
    setCashConfirmedState(next);
    setDeliveryError(null);
  }

  async function toggleItem(itemId: string) {
    if (!itemId || busyItemId || busyPickup || busyDelivery) {
      return;
    }
    setBusyItemId(itemId);
    setPickupError(null);
    const result = await setOrderItemPickedUp(order.id, itemId);
    setBusyItemId(null);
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
    if (!allItemsPicked) {
      setPickupError(
        "Tick every item as collected first, then hold to confirm pickup.",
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

  return {
    busyItemId,
    busyPickup,
    busyDelivery,
    pickupError,
    deliveryError,
    cashConfirmed,
    setCashConfirmed,
    pickedItemCount,
    allItemsPicked,
    pickupDone,
    pickupReady,
    codDue,
    toggleItem,
    confirmPickup,
    confirmDelivery,
  };
}

function openUrl(url: string, failure: string, onError: (message: string) => void) {
  void Linking.openURL(url).catch(() => onError(failure));
}

/** Tick each item as it is collected at the pickup stop. */
export function PickupChecklist({
  order,
  flow,
}: {
  order: RiderActiveOrder;
  flow: ActiveOrderFlow;
}) {
  const { colors } = useZingoTheme();
  const { showToast } = useRider();
  const total = order.items.length;

  return (
    <View style={{ gap: 8 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <ZingoText variant="label" tone="muted">
          {flow.pickedItemCount}/{total} collected
        </ZingoText>
        {flow.pickupDone ? (
          <ZingoText variant="caption" style={{ color: colors.brand700 }}>
            Pickup confirmed
          </ZingoText>
        ) : null}
      </View>

      {total > 0 ? (
        <ProgressBar value={flow.pickedItemCount} max={total} />
      ) : null}

      {order.items.map((item, index) => {
        const isPicked = item.item_status === "purchased";
        const busy = flow.busyItemId === item.id;
        const locked = flow.pickupDone || busy || !item.id;
        return (
          <Pressable
            key={item.id || `item-${index}`}
            accessibilityRole="checkbox"
            accessibilityState={{
              checked: isPicked,
              disabled: locked,
            }}
            accessibilityLabel={`Mark ${item.name} as collected`}
            disabled={locked}
            onPress={() => void flow.toggleItem(item.id)}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 9,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: isPicked ? colors.brand200 : colors.line,
              backgroundColor: isPicked
                ? colors.brand50
                : pressed
                  ? colors.surface2
                  : colors.surface,
              paddingHorizontal: 10,
              paddingVertical: 8,
              minHeight: 48,
            })}
          >
            <View
              style={{
                width: 26,
                height: 26,
                borderRadius: 8,
                borderWidth: 1.5,
                borderColor: isPicked ? colors.brand700 : colors.line,
                backgroundColor: isPicked ? colors.brand700 : colors.surface,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {isPicked ? (
                <Icon name="checkmark" size={16} color={colors.white} />
              ) : null}
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <ZingoText
                variant="body"
                numberOfLines={2}
                style={{ fontWeight: "700", fontSize: 13.5 }}
              >
                {item.name}
              </ZingoText>
              <ZingoText variant="caption" tone="muted">
                Qty {item.quantity} ·{" "}
                {isPicked ? "Collected" : "Pending collection"}
              </ZingoText>
            </View>
          </Pressable>
        );
      })}

      {total === 0 ? (
        <ZingoNotice tone="info">No items are listed for this order.</ZingoNotice>
      ) : null}

      {!flow.pickupReady && !flow.pickupDone ? (
        <ZingoNotice tone="info">
          The order is still ({order.status.replace(/_/g, " ")}). You can tick
          items as collected now; pickup confirmation unlocks when the order is
          ready for pickup and every item is collected.
        </ZingoNotice>
      ) : null}

      {flow.allItemsPicked && !flow.pickupDone ? (
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <PillButton
              label="Navigate to customer"
              icon="navigate-outline"
              tone="brand"
              onPress={() =>
                openUrl(
                  order.delivery_lat !== null && order.delivery_lng !== null
                    ? mapsDirectionsUrl(order.delivery_lat, order.delivery_lng)
                    : mapsSearchUrl(order.delivery_address),
                  "No maps app could open the customer location.",
                  (message) => showToast("error", message),
                )
              }
            />
          </View>
          {order.customer_phone ? (
            <View style={{ flex: 1 }}>
              <PillButton
                label="Call customer"
                icon="call-outline"
                tone="brand"
                onPress={() =>
                  openUrl(
                    telUrl(order.customer_phone),
                    "Calling is not available on this device.",
                    (message) => showToast("error", message),
                  )
                }
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** COD cash reminder and collection confirmation shown before handover. */
export function DeliveryCashCard({
  order,
  flow,
}: {
  order: RiderActiveOrder;
  flow: ActiveOrderFlow;
}) {
  const { colors } = useZingoTheme();
  const amber = "#B45309";
  const darkAmber = "#92400E";

  return (
    <View
      style={{
        backgroundColor: "#FFFBEB",
        borderRadius: 16,
        borderWidth: 1,
        borderColor: "#FDE68A",
        padding: 12,
        gap: 8,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Icon name="cash-outline" size={17} color={amber} />
        <ZingoText variant="eyebrow" style={{ color: darkAmber }}>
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
        <View style={{ gap: 2, flex: 1, minWidth: 0 }}>
          <ZingoText variant="title1" style={{ color: darkAmber }}>
            {formatBdt(order.total_payable)}
          </ZingoText>
          <ZingoText variant="caption" style={{ color: amber }}>
            {flow.codDue
              ? "Collect this exact amount before completing delivery. It is added to your COD ledger."
              : "Nothing to collect. Complete the handover below."}
          </ZingoText>
        </View>
        <View style={{ alignItems: "flex-end", gap: 2 }}>
          <ZingoText variant="caption" style={{ color: amber }}>
            Your earning
          </ZingoText>
          <ZingoText variant="cardTitle" style={{ color: colors.brand800 }}>
            {formatBdt(order.rider_cost)}
          </ZingoText>
        </View>
      </View>

      {flow.codDue ? (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: flow.cashConfirmed }}
          onPress={() => flow.setCashConfirmed(!flow.cashConfirmed)}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 9,
            minHeight: 48,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: flow.cashConfirmed ? colors.brand600 : "#FDE68A",
            backgroundColor: flow.cashConfirmed ? colors.brand50 : colors.surface,
            paddingHorizontal: 10,
            paddingVertical: 8,
          }}
        >
          <View
            style={{
              width: 24,
              height: 24,
              borderRadius: 8,
              borderWidth: 1.5,
              borderColor: flow.cashConfirmed ? colors.brand700 : amber,
              backgroundColor: flow.cashConfirmed
                ? colors.brand700
                : colors.surface,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {flow.cashConfirmed ? (
              <Icon name="checkmark" size={15} color={colors.white} />
            ) : null}
          </View>
          <ZingoText
            variant="bodySmall"
            style={{ flex: 1, fontWeight: "700", color: darkAmber }}
          >
            I have collected {formatBdt(order.total_payable)} cash from the
            customer
          </ZingoText>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Customer contact, drop-off address and delivery note for an active order. */
export function DeliveryContactCard({
  order,
  showActions = true,
}: {
  order: RiderActiveOrder;
  showActions?: boolean;
}) {
  const { colors } = useZingoTheme();
  const { showToast } = useRider();
  const directions =
    order.delivery_lat !== null && order.delivery_lng !== null
      ? mapsDirectionsUrl(order.delivery_lat, order.delivery_lng)
      : mapsSearchUrl(order.delivery_address);

  return (
    <View style={{ gap: 7 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Icon name="person-outline" size={15} color={colors.muted} />
        <ZingoText variant="bodySmall" style={{ fontWeight: "800", flex: 1 }}>
          {order.customer_name || "Customer"}
          {order.customer_phone ? ` · ${order.customer_phone}` : ""}
        </ZingoText>
      </View>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}>
        <Icon name="location-outline" size={15} color={colors.muted} />
        <ZingoText variant="bodySmall" style={{ flex: 1 }}>
          {order.delivery_address}
        </ZingoText>
      </View>
      {order.delivery_note ? (
        <View
          style={{
            borderRadius: 12,
            backgroundColor: colors.warningBackground,
            borderWidth: 1,
            borderColor: colors.warningBorder,
            paddingHorizontal: 10,
            paddingVertical: 8,
            gap: 2,
          }}
        >
          <ZingoText
            variant="caption"
            style={{ color: colors.warningForeground, fontWeight: "800" }}
          >
            Customer instructions
          </ZingoText>
          <ZingoText variant="bodySmall" style={{ color: colors.warningForeground }}>
            {order.delivery_note}
          </ZingoText>
        </View>
      ) : null}
      {showActions ? (
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <PillButton
              label="Navigate"
              icon="navigate-outline"
              tone="brand"
              onPress={() =>
                openUrl(
                  directions,
                  "No maps app could open the drop-off address.",
                  (message) => showToast("error", message),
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
                    (message) => showToast("error", message),
                  )
                }
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** Hold-to-confirm primary action for the sticky order footer. */
export function ActiveOrderConfirmAction({
  flow,
  order,
}: {
  flow: ActiveOrderFlow;
  order: RiderActiveOrder;
}) {
  const error = flow.pickupDone ? flow.deliveryError : flow.pickupError;

  if (flow.pickupDone) {
    return (
      <View style={{ gap: 6 }}>
        {error ? <ZingoNotice tone="danger">{error}</ZingoNotice> : null}
        {flow.codDue && !flow.cashConfirmed ? (
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: false }}
            accessibilityLabel={`Confirm you collected ${formatBdt(order.total_payable)} cash from the customer`}
            onPress={() => flow.setCashConfirmed(true)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              minHeight: 44,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: "#FDE68A",
              backgroundColor: "#FFFBEB",
              paddingHorizontal: 10,
              paddingVertical: 6,
            }}
          >
            <View
              style={{
                width: 22,
                height: 22,
                borderRadius: 7,
                borderWidth: 1.5,
                borderColor: "#B45309",
                backgroundColor: "#FFFFFF",
                alignItems: "center",
                justifyContent: "center",
              }}
            />
            <ZingoText
              variant="caption"
              style={{ flex: 1, color: "#92400E", fontWeight: "800" }}
            >
              Tap to confirm you collected {formatBdt(order.total_payable)} cash
              from the customer
            </ZingoText>
          </Pressable>
        ) : null}
        <HoldToConfirmButton
          title="Hold to complete delivery"
          hint={
            flow.codDue && !flow.cashConfirmed
              ? "Confirm the cash collected above to unlock delivery completion."
              : "Complete the handover first, then hold until the bar fills."
          }
          busy={flow.busyDelivery}
          disabled={
            flow.busyDelivery ||
            flow.busyItemId !== null ||
            (flow.codDue && !flow.cashConfirmed)
          }
          onConfirm={() => void flow.confirmDelivery()}
        />
      </View>
    );
  }

  return (
    <View style={{ gap: 6 }}>
      {error ? <ZingoNotice tone="danger">{error}</ZingoNotice> : null}
      <HoldToConfirmButton
        title="Hold to confirm pickup"
        hint={
          !flow.pickupReady
            ? "Waiting for the order to be marked ready for pickup."
            : flow.allItemsPicked
              ? "Hold until the bar fills once you have every item for this order."
              : "Tick every item as collected to unlock confirmation."
        }
        busy={flow.busyPickup}
        disabled={
          flow.busyPickup ||
          flow.busyItemId !== null ||
          !flow.pickupReady ||
          !flow.allItemsPicked
        }
        onConfirm={() => void flow.confirmPickup()}
      />
    </View>
  );
}

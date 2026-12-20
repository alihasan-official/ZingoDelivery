import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  ZingoBadge,
  ZingoButton,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { OrderCard } from "@/components/OrderCard";
import { Icon } from "@/components/ui";
import { claimOrder } from "@/rider/api";
import { useRider } from "@/rider/RiderProvider";
import type { OrderWithDistance } from "@/rider/types";

const OFFER_SECONDS = 45;

/**
 * Full-screen nearby order offer with a 45 second response window, matching
 * the Zingo web rider console's NewRequestSheet behaviour. Each offer mounts
 * a fresh sheet via `key` so the countdown and button state reset cleanly.
 */
export function NewOfferSheet() {
  const {
    offerOrder,
    offers,
    completeOffer,
    dismissOffer,
    refresh,
    showToast,
  } = useRider();

  if (!offerOrder) {
    return null;
  }

  return (
    <OfferModal
      key={offerOrder.id}
      offer={offerOrder}
      queuePosition={1}
      queueLength={offers.length}
      onAccepted={(orderId) => {
        completeOffer(orderId);
        showToast("success", "Order claimed. Check the pickup stops to begin.");
        void refresh(true);
      }}
      onFailed={(orderId, message) => {
        completeOffer(orderId);
        showToast("error", message);
        void refresh(true);
      }}
      onDeclined={(orderId) => {
        dismissOffer(orderId);
        showToast(
          "info",
          "Offer hidden. The order stays in Available if still open.",
        );
      }}
    />
  );
}

function OfferModal({
  offer,
  queuePosition,
  queueLength,
  onAccepted,
  onFailed,
  onDeclined,
}: {
  offer: OrderWithDistance;
  queuePosition: number;
  queueLength: number;
  onAccepted: (orderId: string) => void;
  onFailed: (orderId: string, message: string) => void;
  onDeclined: (orderId: string) => void;
}) {
  const { colors } = useZingoTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [secondsLeft, setSecondsLeft] = useState(OFFER_SECONDS);
  const [claiming, setClaiming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resolved, setResolved] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsLeft((value) => Math.max(0, value - 1));
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (secondsLeft > 0 || resolved) {
      return;
    }
    setResolved(true);
    onDeclined(offer.id);
  }, [secondsLeft, resolved, offer.id, onDeclined]);

  async function handleAccept() {
    if (claiming || resolved) {
      return;
    }
    setClaiming(true);
    setError(null);
    const result = await claimOrder(offer.id);
    setClaiming(false);
    setResolved(true);
    if (!result.ok) {
      // The order may have been claimed by another rider or the rider may
      // have hit a COD/active-order limit; surface it and move on.
      setError(result.message);
      void Haptics.notificationAsync(
        Haptics.NotificationFeedbackType.Error,
      ).catch(() => undefined);
      onFailed(offer.id, result.message);
      return;
    }
    void Haptics.notificationAsync(
      Haptics.NotificationFeedbackType.Success,
    ).catch(() => undefined);
    onAccepted(offer.id);
    router.push({ pathname: "/orders/[id]", params: { id: offer.id } });
  }

  function handleDecline() {
    if (claiming || resolved) {
      return;
    }
    setResolved(true);
    onDeclined(offer.id);
  }

  const ratio = Math.max(0, Math.min(1, secondsLeft / OFFER_SECONDS));
  const widthPercent = `${Math.round(ratio * 100)}%` as `${number}%`;

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={handleDecline}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: "rgba(8, 19, 14, 0.62)",
          justifyContent: "flex-end",
        }}
      >
        <View
          style={{
            backgroundColor: colors.canvas,
            borderTopLeftRadius: 22,
            borderTopRightRadius: 22,
            paddingHorizontal: 14,
            paddingTop: 12,
            paddingBottom: Math.max(insets.bottom, 12),
            gap: 10,
            maxHeight: "94%",
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                flex: 1,
              }}
            >
              <View
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 17,
                  backgroundColor: "#FFFBEB",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="notifications" size={17} color="#B45309" />
              </View>
              <View style={{ gap: 1, flex: 1 }}>
                <ZingoText variant="cardTitle" style={{ fontSize: 15 }}>
                  New nearby delivery
                </ZingoText>
                <ZingoText variant="caption" tone="muted" numberOfLines={2}>
                  {queueLength > 1
                    ? `Offer ${queuePosition} of ${queueLength} · place is held while you decide`
                    : "A Zingo website order is placed near you"}
                </ZingoText>
              </View>
            </View>
            <ZingoBadge tone={secondsLeft <= 10 ? "danger" : "warning"}>
              {secondsLeft}s
            </ZingoBadge>
          </View>

          <View
            style={{
              height: 6,
              borderRadius: 999,
              backgroundColor: colors.surface2,
              overflow: "hidden",
            }}
          >
            <View
              style={{
                width: widthPercent,
                height: "100%",
                borderRadius: 999,
                backgroundColor:
                  secondsLeft <= 10 ? colors.danger : colors.brand600,
              }}
            />
          </View>

          <ScrollView
            style={{ flexShrink: 1 }}
            contentContainerStyle={{ paddingBottom: 2 }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <OrderCard order={offer} fresh showClaim={false} />
          </ScrollView>

          {error ? (
            <ZingoText variant="caption" tone="danger">
              {error}
            </ZingoText>
          ) : null}

          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <ZingoButton
                title="Decline"
                variant="secondary"
                disabled={claiming || resolved}
                onPress={handleDecline}
              />
            </View>
            <View style={{ flex: 1.4 }}>
              <ZingoButton
                title={claiming ? "Claiming…" : "Accept & claim"}
                loading={claiming}
                disabled={claiming || resolved || secondsLeft <= 0}
                onPress={() => void handleAccept()}
              />
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss alert"
            onPress={handleDecline}
            style={{ alignItems: "center", paddingVertical: 2 }}
          >
            <ZingoText variant="caption" tone="muted">
              Declining keeps the order in Available for other riders.
            </ZingoText>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

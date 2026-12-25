import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Modal, Pressable, View } from "react-native";

import {
  ZingoBadge,
  ZingoButton,
  ZingoFlex,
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
  const { colors, spacing } = useZingoTheme();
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
        <ZingoFlex
          direction="column"
          spacing={spacing.md}
          style={{
            backgroundColor: colors.canvas,
            borderTopLeftRadius: 26,
            borderTopRightRadius: 26,
            padding: spacing.lg,
            paddingBottom: spacing["2xl"],
            maxHeight: "92%",
          }}
        >
          <ZingoFlex
            direction="row"
            spacing={10}
            alignItems="center"
            justifyContent="space-between"
          >
            <ZingoFlex
              direction="row"
              spacing={8}
              alignItems="center"
              style={{ flex: 1 }}
            >
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: "#FFFBEB",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="notifications" size={18} color="#B45309" />
              </View>
              <ZingoFlex direction="column" spacing={1} style={{ flex: 1 }}>
                <ZingoText variant="cardTitle">New nearby delivery</ZingoText>
                <ZingoText variant="caption" tone="muted">
                  {queueLength > 1
                    ? `Offer ${queuePosition} of ${queueLength} · place is held while you decide`
                    : "A Zingo website order is placed near you"}
                </ZingoText>
              </ZingoFlex>
            </ZingoFlex>
            <ZingoBadge tone={secondsLeft <= 10 ? "danger" : "warning"}>
              {secondsLeft}s
            </ZingoBadge>
          </ZingoFlex>

          <View
            style={{
              height: 8,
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

          <OrderCard order={offer} fresh showClaim={false} />

          {error ? (
            <ZingoText variant="caption" tone="danger">
              {error}
            </ZingoText>
          ) : null}

          <ZingoFlex direction="row" spacing={spacing.sm}>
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
          </ZingoFlex>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss alert"
            onPress={handleDecline}
            style={{ alignItems: "center", paddingVertical: 4 }}
          >
            <ZingoText variant="caption" tone="muted">
              Declining keeps the order in Available for other riders.
            </ZingoText>
          </Pressable>
        </ZingoFlex>
      </View>
    </Modal>
  );
}

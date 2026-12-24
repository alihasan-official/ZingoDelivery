import { memo } from "react";
import { View } from "react-native";

import {
  ZingoBadge,
  ZingoButton,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { Icon, ProgressBar } from "@/components/ui";
import { formatBdt } from "@/lib/format";
import type { RiderTrip } from "@/rider/types";

/** Active trip summary card shown on the Orders Active tab. */
export const ActiveTripCard = memo(function ActiveTripCard({
  trip,
  onOpen,
}: {
  trip: RiderTrip;
  onOpen: () => void;
}) {
  const { colors } = useZingoTheme();
  const nextStop = trip.stops.find((stop) => stop.is_next) ?? null;
  const completedCount = trip.stops.filter(
    (stop) => stop.status === "completed",
  ).length;

  return (
    <View
      style={{
        backgroundColor: colors.brand900,
        borderRadius: 16,
        padding: 12,
        gap: 9,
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
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Icon name="git-network-outline" size={16} color={colors.white} />
          <ZingoText variant="cardTitle" tone="onDark">
            Active trip · {trip.stops.length} stops
          </ZingoText>
        </View>
        <ZingoBadge tone="warning">{trip.zone_name}</ZingoBadge>
      </View>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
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
      </View>

      <View style={{ gap: 4 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <ZingoText variant="caption" tone="onDarkMuted">
            Stops completed
          </ZingoText>
          <ZingoText variant="caption" tone="onDark">
            {completedCount}/{trip.stops.length}
          </ZingoText>
        </View>
        <ProgressBar value={completedCount} max={trip.stops.length} />
      </View>

      {nextStop ? (
        <View
          style={{
            borderRadius: 12,
            backgroundColor: "rgba(255,255,255,0.08)",
            paddingHorizontal: 10,
            paddingVertical: 8,
            gap: 2,
          }}
        >
          <ZingoText variant="eyebrow" tone="onDarkMuted">
            NEXT STOP {nextStop.sequence}
          </ZingoText>
          <ZingoText variant="bodySmall" tone="onDark" numberOfLines={1}>
            {nextStop.label}
          </ZingoText>
          {nextStop.address || nextStop.area ? (
            <ZingoText variant="caption" tone="onDarkMuted" numberOfLines={1}>
              {[nextStop.address, nextStop.area].filter(Boolean).join(", ")}
            </ZingoText>
          ) : null}
        </View>
      ) : (
        <ZingoText variant="caption" tone="onDarkMuted">
          All trip stops are resolved. Open the trip to sync the final status.
        </ZingoText>
      )}

      <ZingoButton
        title="Continue trip"
        variant="secondary"
        size="sm"
        accessibilityLabel="Open active trip stop list"
        onPress={onOpen}
      />
    </View>
  );
});

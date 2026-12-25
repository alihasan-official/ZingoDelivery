import { memo } from "react";
import {
  ZingoBadge,
  ZingoButton,
  ZingoFlex,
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
    <ZingoFlex
      direction="column"
      spacing={9}
      style={{
        backgroundColor: colors.brand900,
        borderRadius: 16,
        padding: 12,
      }}
    >
      <ZingoFlex
        direction="row"
        spacing={8}
        alignItems="center"
        justifyContent="space-between"
      >
        <ZingoFlex direction="row" spacing={6} alignItems="center">
          <Icon name="git-network-outline" size={16} color={colors.white} />
          <ZingoText variant="cardTitle" tone="onDark">
            Active trip · {trip.stops.length} stops
          </ZingoText>
        </ZingoFlex>
        <ZingoBadge tone="warning">{trip.zone_name}</ZingoBadge>
      </ZingoFlex>

      <ZingoFlex direction="row" spacing={12} style={{ flexWrap: "wrap" }}>
        <ZingoFlex direction="column" spacing={1}>
          <ZingoText variant="caption" tone="onDarkMuted">
            Payout
          </ZingoText>
          <ZingoText variant="cardTitle" tone="onDark">
            {formatBdt(trip.total_payout)}
          </ZingoText>
        </ZingoFlex>
        <ZingoFlex direction="column" spacing={1}>
          <ZingoText variant="caption" tone="onDarkMuted">
            COD remaining
          </ZingoText>
          <ZingoText variant="cardTitle" tone="onDark">
            {formatBdt(trip.total_cod_remaining)}
          </ZingoText>
        </ZingoFlex>
      </ZingoFlex>

      <ZingoFlex direction="column" spacing={4}>
        <ZingoFlex
          direction="row"
          spacing={8}
          alignItems="center"
          justifyContent="space-between"
        >
          <ZingoText variant="caption" tone="onDarkMuted">
            Stops completed
          </ZingoText>
          <ZingoText variant="caption" tone="onDark">
            {completedCount}/{trip.stops.length}
          </ZingoText>
        </ZingoFlex>
        <ProgressBar value={completedCount} max={trip.stops.length} />
      </ZingoFlex>

      {nextStop ? (
        <ZingoFlex
          direction="column"
          spacing={2}
          style={{
            borderRadius: 12,
            backgroundColor: "rgba(255,255,255,0.08)",
            paddingHorizontal: 10,
            paddingVertical: 8,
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
        </ZingoFlex>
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
    </ZingoFlex>
  );
});

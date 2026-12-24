import { useRouter } from "expo-router";
import { View } from "react-native";

import {
  ZingoNotice,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { ActiveTripPanel } from "@/components/ActiveTripPanel";
import {
  EmptyState,
  ListSkeleton,
  PillButton,
  ScreenScroll,
} from "@/components/ui";
import { useRider } from "@/rider/RiderProvider";

export default function ActiveTripScreen() {
  const { activeTrip, loading, refreshing, refresh, error } = useRider();
  const { colors } = useZingoTheme();
  const router = useRouter();

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScreenScroll
        refreshing={refreshing}
        onRefresh={() => void refresh()}
        contentStyle={{ gap: 10 }}
      >
        {error ? <ZingoNotice tone="danger">{error}</ZingoNotice> : null}

        {loading && !activeTrip ? (
          <ListSkeleton count={2} />
        ) : activeTrip ? (
          <>
            <ActiveTripPanel />
            <PillButton
              label="View route on map"
              icon="map-outline"
              tone="brand"
              onPress={() => router.push("/(tabs)/map")}
            />
          </>
        ) : (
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
        )}

        <ZingoText variant="caption" tone="subtle">
          Complete each stop in sequence. Hold to confirm pickup or delivery so
          a pocket tap cannot mark a stop by accident.
        </ZingoText>
      </ScreenScroll>
    </View>
  );
}

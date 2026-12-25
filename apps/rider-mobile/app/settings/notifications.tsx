import { View } from "react-native";

import { ZingoFlex, ZingoText, useZingoTheme } from "@zingo/design-system/react-native";

import { RadiusPicker } from "@/components/RadiusPicker";
import { Card, ScreenScroll, ToggleRow } from "@/components/ui";
import { useRider } from "@/rider/RiderProvider";

export default function NotificationSettingsScreen() {
  const { prefs, updatePrefs } = useRider();
  const { colors } = useZingoTheme();

  return (
    <ScreenScroll contentStyle={{ gap: 10, paddingBottom: 32 }}>
      <Card style={{ gap: 0, paddingVertical: 4 }}>
        <ToggleRow
          label="Order alerts"
          description="Show the offer sheet, notification and vibration when a new nearby website order appears."
          value={prefs.alertsEnabled}
          onValueChange={(value) => updatePrefs({ alertsEnabled: value })}
        />
        <View style={{ height: 1, backgroundColor: colors.line }} />
        <ToggleRow
          label="Alert sound"
          description="Play the alert sound when a new nearby order arrives."
          value={prefs.soundEnabled}
          disabled={!prefs.alertsEnabled}
          onValueChange={(value) => updatePrefs({ soundEnabled: value })}
        />
        <View style={{ height: 1, backgroundColor: colors.line }} />
        <ToggleRow
          label="Vibration"
          description="Vibrate the phone when a new nearby order arrives."
          value={prefs.vibrationEnabled}
          disabled={!prefs.alertsEnabled}
          onValueChange={(value) => updatePrefs({ vibrationEnabled: value })}
        />
        <View style={{ height: 1, backgroundColor: colors.line }} />
        <ToggleRow
          label="Show all orders without GPS"
          description="Fallback when location is unavailable: show every open order instead of nearby ones."
          value={prefs.showAllWhenNoLocation}
          onValueChange={(value) =>
            updatePrefs({ showAllWhenNoLocation: value })
          }
        />
      </Card>

      <Card style={{ gap: 10 }}>
        <ZingoFlex direction="column" spacing={1}>
          <ZingoText variant="cardTitle">Search radius</ZingoText>
          <ZingoText variant="caption" tone="muted">
            A website order is offered when its nearest pickup stop or drop-off
            point is within {prefs.radiusKm} km of your GPS position.
          </ZingoText>
        </ZingoFlex>
        <RadiusPicker />
      </Card>

      <ZingoText variant="caption" tone="subtle" style={{ paddingHorizontal: 2 }}>
        Alerts are delivered only while you are on duty. You can switch duty
        status from Home, Orders or the Map.
      </ZingoText>
    </ScreenScroll>
  );
}

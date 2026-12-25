import { Pressable } from "react-native";

import { ZingoFlex, ZingoText, useZingoTheme } from "@zingo/design-system/react-native";

import { RIDER_DEFAULTS } from "@/config";
import { useRider } from "@/rider/RiderProvider";

export function RadiusPicker() {
  const { colors } = useZingoTheme();
  const { prefs, updatePrefs } = useRider();
  return (
    <ZingoFlex direction="row" spacing={8} style={{ flexWrap: "wrap" }}>
      {RIDER_DEFAULTS.radiusOptions.map((radius) => {
        const active = Math.abs(prefs.radiusKm - radius) < 0.01;
        return (
          <Pressable
            key={radius}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`Search within ${radius} kilometres`}
            onPress={() => updatePrefs({ radiusKm: radius })}
            style={{
              minHeight: 48,
              minWidth: 48,
              paddingHorizontal: 14,
              borderRadius: 999,
              alignItems: "center",
              justifyContent: "center",
              borderWidth: 1,
              borderColor: active ? colors.brand700 : colors.line,
              backgroundColor: active ? colors.brand700 : colors.surface,
            }}
          >
            <ZingoText
              variant="label"
              style={{
                color: active ? colors.white : colors.muted,
                fontWeight: "800",
              }}
            >
              {radius} km
            </ZingoText>
          </Pressable>
        );
      })}
    </ZingoFlex>
  );
}

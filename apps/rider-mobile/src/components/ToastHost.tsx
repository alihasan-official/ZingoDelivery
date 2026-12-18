import { useSafeAreaInsets } from "react-native-safe-area-context";
import { View } from "react-native";

import { ZingoText, useZingoTheme } from "@zingo/design-system/react-native";

import { Icon } from "@/components/ui";
import { useRider } from "@/rider/RiderProvider";

/** Floating, auto-dismissing feedback banner rendered above every screen. */
export function ToastHost() {
  const { toast } = useRider();
  const { colors } = useZingoTheme();
  const insets = useSafeAreaInsets();

  if (!toast) {
    return null;
  }

  const palette =
    toast.tone === "success"
      ? {
          backgroundColor: colors.successBackground,
          borderColor: colors.successBorder,
          foreground: colors.successForeground,
          icon: "checkmark-circle-outline" as const,
        }
      : toast.tone === "error"
        ? {
            backgroundColor: colors.dangerBackground,
            borderColor: colors.dangerBorder,
            foreground: colors.danger,
            icon: "alert-circle-outline" as const,
          }
        : {
            backgroundColor: colors.brand50,
            borderColor: colors.brand200,
            foreground: colors.brand800,
            icon: "information-circle-outline" as const,
          };

  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: insets.top + 8,
        left: 14,
        right: 14,
        zIndex: 2000,
        elevation: 16,
      }}
    >
      <View
        accessibilityRole="alert"
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: palette.borderColor,
          backgroundColor: palette.backgroundColor,
          paddingHorizontal: 14,
          paddingVertical: 12,
          shadowColor: "#000",
          shadowOpacity: 0.14,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 5 },
        }}
      >
        <Icon name={palette.icon} size={19} color={palette.foreground} />
        <ZingoText
          variant="bodySmall"
          style={{ flex: 1, color: palette.foreground, fontWeight: "700" }}
        >
          {toast.message}
        </ZingoText>
      </View>
    </View>
  );
}

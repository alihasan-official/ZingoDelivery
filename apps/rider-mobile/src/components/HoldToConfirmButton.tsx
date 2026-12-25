import Ionicons from "@expo/vector-icons/Ionicons";
import * as Haptics from "expo-haptics";
import { useEffect, useRef } from "react";
import {
  ActivityIndicator,
  Animated,
  Pressable,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import {
  ZingoFlex,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import type { IconName } from "@/components/ui";

const HOLD_MS = 1400;

/**
 * Press-and-hold confirmation button used for pickup and delivery steps so a
 * pocket tap cannot mark an order collected or delivered by accident.
 */
export function HoldToConfirmButton({
  title,
  hint,
  onConfirm,
  disabled = false,
  busy = false,
  icon = "checkmark-circle-outline",
  style,
}: {
  title: string;
  hint?: string;
  onConfirm: () => void;
  disabled?: boolean;
  busy?: boolean;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, spacing } = useZingoTheme();
  const progress = useRef(new Animated.Value(0)).current;
  const onConfirmRef = useRef(onConfirm);
  onConfirmRef.current = onConfirm;
  const canPress = !disabled && !busy;
  const canPressRef = useRef(canPress);
  canPressRef.current = canPress;

  const reset = () => {
    progress.stopAnimation();
    Animated.timing(progress, {
      toValue: 0,
      duration: 160,
      useNativeDriver: false,
    }).start();
  };

  useEffect(() => {
    if (!canPress) {
      progress.stopAnimation();
      progress.setValue(0);
    }
  }, [canPress, progress]);

  const start = () => {
    if (!canPressRef.current) {
      return;
    }
    progress.stopAnimation();
    progress.setValue(0);
    Animated.timing(progress, {
      toValue: 1,
      duration: HOLD_MS,
      useNativeDriver: false,
    }).start(({ finished }) => {
      progress.setValue(0);
      if (finished && canPressRef.current) {
        void Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Success,
        ).catch(() => undefined);
        onConfirmRef.current();
      }
    });
  };

  const fillWidth = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", "100%"],
  });

  return (
    <ZingoFlex direction="column" spacing={6} style={style}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityHint="Press and hold for about a second and a half to confirm."
        accessibilityState={{ disabled: !canPress, busy }}
        accessibilityActions={[{ name: "activate", label: title }]}
        onAccessibilityAction={(event) => {
          if (
            event.nativeEvent.actionName === "activate" &&
            canPressRef.current
          ) {
            onConfirmRef.current();
          }
        }}
        disabled={!canPress}
        onPressIn={start}
        onPressOut={reset}
        style={{
          minHeight: 54,
          borderRadius: 16,
          borderWidth: 1.5,
          borderColor: colors.brand600,
          backgroundColor: colors.brand50,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "row",
          gap: 8,
          paddingHorizontal: spacing.md,
          opacity: !canPress ? 0.55 : 1,
        }}
      >
        <Animated.View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            bottom: 0,
            width: fillWidth,
            backgroundColor: colors.brand600,
            opacity: 0.32,
          }}
        />
        {busy ? (
          <ActivityIndicator size="small" color={colors.brand700} />
        ) : (
          <Ionicons name={icon} size={20} color={colors.brand700} />
        )}
        <ZingoText
          variant="button"
          style={{ color: colors.brand800, fontWeight: "800" }}
        >
          {busy ? "Saving…" : title}
        </ZingoText>
      </Pressable>
      {hint ? (
        <ZingoText variant="caption" tone="muted">
          {hint}
        </ZingoText>
      ) : null}
    </ZingoFlex>
  );
}

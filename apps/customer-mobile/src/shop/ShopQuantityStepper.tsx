import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, View } from "react-native";

import { ZingoText, useZingoTheme } from "@zingo/design-system/react-native";

export function ShopQuantityStepper({
  quantity,
  onChange,
  min = 1,
  max,
  size = "md",
}: {
  quantity: number;
  onChange: (next: number) => void;
  min?: number;
  max: number;
  size?: "sm" | "md";
}) {
  const { colors } = useZingoTheme();
  const boxSize = size === "sm" ? 28 : 38;
  const iconSize = size === "sm" ? 15 : 18;
  const canDecrease = quantity > min;
  const canIncrease = quantity < max;

  return (
    <View
      accessibilityRole="adjustable"
      accessibilityLabel="Quantity"
      accessibilityValue={{ min, max, now: quantity }}
      style={{ flexDirection: "row", alignItems: "center", gap: 3 }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Decrease quantity"
        disabled={!canDecrease}
        hitSlop={6}
        onPress={() => onChange(quantity - 1)}
        style={({ pressed }) => ({
          width: boxSize,
          height: boxSize,
          borderRadius: 9,
          borderWidth: 1,
          borderColor: colors.line,
          backgroundColor: colors.surface,
          alignItems: "center",
          justifyContent: "center",
          opacity: !canDecrease ? 0.35 : pressed ? 0.65 : 1,
        })}
      >
        <Ionicons name="remove" size={iconSize} color={colors.content} />
      </Pressable>
      <ZingoText
        variant="bodySmall"
        style={{
          minWidth: size === "sm" ? 20 : 28,
          textAlign: "center",
          fontWeight: "700",
          fontSize: size === "sm" ? 13 : 15,
        }}
      >
        {quantity}
      </ZingoText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Increase quantity"
        disabled={!canIncrease}
        hitSlop={6}
        onPress={() => onChange(quantity + 1)}
        style={({ pressed }) => ({
          width: boxSize,
          height: boxSize,
          borderRadius: 9,
          borderWidth: 1,
          borderColor: colors.line,
          backgroundColor: colors.surface,
          alignItems: "center",
          justifyContent: "center",
          opacity: !canIncrease ? 0.35 : pressed ? 0.65 : 1,
        })}
      >
        <Ionicons name="add" size={iconSize} color={colors.brand700} />
      </Pressable>
    </View>
  );
}

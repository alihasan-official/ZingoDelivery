import Ionicons from "@expo/vector-icons/Ionicons";
import {
  useEffect,
  useRef,
  type ComponentProps,
  type ReactNode,
} from "react";
import {
  Animated,
  Pressable,
  View,
  type DimensionValue,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import {
  ZingoBadge,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

export type CustomerIconName = ComponentProps<typeof Ionicons>["name"];

export function IonIcon({
  name,
  size = 20,
  color,
}: {
  name: CustomerIconName;
  size?: number;
  color?: string;
}) {
  const { colors } = useZingoTheme();
  return <Ionicons name={name} size={size} color={color ?? colors.muted} />;
}

export function StatusBadge({
  label,
  tone,
}: {
  label: string;
  tone: "brand" | "neutral" | "success" | "warning" | "danger";
}) {
  return <ZingoBadge tone={tone}>{label}</ZingoBadge>;
}

/** iOS-style large screen title used inside tab screens (no safe-area math). */
export function ScreenTitle({
  title,
  subtitle,
  eyebrow,
  right,
}: {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  right?: ReactNode;
}) {
  const { spacing } = useZingoTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "flex-start",
        gap: spacing.sm,
      }}
    >
      <View style={{ flex: 1, gap: 3 }}>
        {eyebrow ? (
          <ZingoText variant="eyebrow" tone="brand">
            {eyebrow}
          </ZingoText>
        ) : null}
        <ZingoText variant="display1" accessibilityRole="header">
          {title}
        </ZingoText>
        {subtitle ? (
          <ZingoText variant="bodySmall" tone="muted">
            {subtitle}
          </ZingoText>
        ) : null}
      </View>
      {right ? (
        <View style={{ paddingTop: 6, flexDirection: "row", gap: 8 }}>
          {right}
        </View>
      ) : null}
    </View>
  );
}

export function IconCircleButton({
  icon,
  accessibilityLabel,
  onPress,
  tint = "brand",
}: {
  icon: CustomerIconName;
  accessibilityLabel: string;
  onPress: () => void;
  tint?: "brand" | "neutral" | "danger";
}) {
  const { colors } = useZingoTheme();
  const background =
    tint === "brand"
      ? colors.brand50
      : tint === "danger"
        ? colors.dangerBackground
        : colors.fill;
  const foreground =
    tint === "brand"
      ? colors.brand700
      : tint === "danger"
        ? colors.danger
        : colors.content;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: background,
        opacity: pressed ? 0.65 : 1,
      })}
    >
      <Ionicons name={icon} size={21} color={foreground} />
    </Pressable>
  );
}

export function ListIcon({
  icon,
  tint = "brand",
}: {
  icon: CustomerIconName;
  tint?: "brand" | "danger" | "orange";
}) {
  const { colors } = useZingoTheme();
  const background =
    tint === "danger"
      ? colors.dangerBackground
      : tint === "orange"
        ? "#FFF4E5"
        : colors.brand50;
  const foreground =
    tint === "danger"
      ? colors.danger
      : tint === "orange"
        ? colors.iosOrange
        : colors.brand700;
  return (
    <View
      style={{
        width: 30,
        height: 30,
        borderRadius: 9,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: background,
      }}
    >
      <Ionicons name={icon} size={16} color={foreground} />
    </View>
  );
}

export function ActionRow({
  icon,
  title,
  subtitle,
  onPress,
  destructive = false,
}: {
  icon: CustomerIconName;
  title: string;
  subtitle?: string;
  onPress: () => void;
  destructive?: boolean;
}) {
  const { colors } = useZingoTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 14,
        paddingHorizontal: 16,
        minHeight: 54,
        paddingVertical: 10,
        backgroundColor: pressed ? colors.surface2 : "transparent",
      })}
    >
      <View
        style={{
          width: 32,
          height: 32,
          borderRadius: 10,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: destructive ? colors.dangerBackground : colors.brand50,
        }}
      >
        <Ionicons
          name={icon}
          size={17}
          color={destructive ? colors.danger : colors.brand700}
        />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <ZingoText
          variant="body"
          style={{
            fontWeight: "500",
            fontSize: 16,
            lineHeight: 21,
            color: destructive ? colors.danger : colors.content,
          }}
        >
          {title}
        </ZingoText>
        {subtitle ? (
          <ZingoText variant="caption" tone="muted">
            {subtitle}
          </ZingoText>
        ) : null}
      </View>
      {!destructive ? (
        <Ionicons name="chevron-forward" size={18} color={colors.placeholder} />
      ) : null}
    </Pressable>
  );
}

export function Skeleton({
  width,
  height = 14,
  radius = 8,
  style,
}: {
  width?: DimensionValue;
  height?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useZingoTheme();
  const opacity = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.95,
          duration: 650,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.5,
          duration: 650,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [opacity]);
  return (
    <Animated.View
      style={[
        {
          width: width ?? "100%",
          height,
          borderRadius: radius,
          backgroundColor: colors.surface2,
          opacity,
        },
        style,
      ]}
    />
  );
}

export function SkeletonCard() {
  const { colors } = useZingoTheme();
  return (
    <View
      style={{
        borderRadius: 16,
        borderWidth: 1,
        borderColor: colors.line,
        backgroundColor: colors.surface,
        padding: 12,
        gap: 8,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <Skeleton width={96} height={12} />
        <Skeleton width={58} height={20} radius={10} />
      </View>
      <Skeleton width={78} height={20} />
      <Skeleton width="86%" height={12} />
      <Skeleton width="64%" height={12} />
      <Skeleton width="100%" height={44} radius={22} />
    </View>
  );
}

export function ListSkeleton({ count = 2 }: { count?: number }) {
  return (
    <View style={{ gap: 10 }}>
      {Array.from({ length: count }).map((_, index) => (
        <SkeletonCard key={index} />
      ))}
    </View>
  );
}

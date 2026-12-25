import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import {
  Animated,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Switch,
  useWindowDimensions,
  View,
  type DimensionValue,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  ZingoFlex,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

export type IconName = ComponentProps<typeof Ionicons>["name"];

export function Icon({
  name,
  size = 18,
  color,
}: {
  name: IconName;
  size?: number;
  color?: string;
}) {
  const { colors } = useZingoTheme();
  return <Ionicons name={name} size={size} color={color ?? colors.muted} />;
}

/** Compact in-screen header that respects the top safe area inset. */
export function ScreenHeader({
  eyebrow,
  title,
  subtitle,
  right,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useZingoTheme();
  return (
    <ZingoFlex
      direction="row"
      spacing={10}
      alignItems="center"
      style={{
        paddingTop: insets.top + 8,
        paddingHorizontal: 16,
        paddingBottom: 10,
        backgroundColor: colors.canvas,
      }}
    >
      <ZingoFlex direction="column" spacing={1} style={{ flex: 1 }}>
        {eyebrow ? (
          <ZingoText
            variant="eyebrow"
            tone="muted"
            numberOfLines={1}
            style={{ fontSize: 10 }}
          >
            {eyebrow}
          </ZingoText>
        ) : null}
        <ZingoText variant="display2" numberOfLines={1} style={{ fontSize: 28 }}>
          {title}
        </ZingoText>
        {subtitle ? (
          <ZingoText variant="caption" tone="muted" numberOfLines={1}>
            {subtitle}
          </ZingoText>
        ) : null}
      </ZingoFlex>
      {right}
    </ZingoFlex>
  );
}

/** 44px icon button for compact headers, with an optional unread badge. */
export function HeaderIconButton({
  icon,
  label,
  onPress,
  badge,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  badge?: number;
}) {
  const { colors } = useZingoTheme();
  const count = typeof badge === "number" && badge > 0 ? badge : 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count > 0 ? `${label}, ${count} unread` : label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 16,
        borderWidth: 0.5,
        borderColor: colors.separator,
        backgroundColor: pressed ? colors.surface2 : colors.surface,
        alignItems: "center",
        justifyContent: "center",
      })}
    >
      <Icon
        name={count > 0 ? "notifications" : icon}
        size={20}
        color={colors.content}
      />
      {count > 0 ? (
        <View
          style={{
            position: "absolute",
            top: 4,
            right: 3,
            minWidth: 18,
            height: 18,
            paddingHorizontal: 4,
            borderRadius: 9,
            backgroundColor: colors.brandAccent,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <ZingoText
            variant="caption"
            style={{
              color: "#0B3B24",
              fontSize: 10,
              lineHeight: 12,
              fontWeight: "900",
            }}
          >
            {count > 9 ? "9+" : String(count)}
          </ZingoText>
        </View>
      ) : null}
    </Pressable>
  );
}

/** Default vertical screen scroll: compact gutters, pull-to-refresh, safe taps. */
export function ScreenScroll({
  children,
  refreshing = false,
  onRefresh,
  contentStyle,
}: {
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  const { colors } = useZingoTheme();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.canvas }}
      contentContainerStyle={[
        {
          paddingHorizontal: 16,
          paddingTop: 12,
          paddingBottom: 28,
          gap: 14,
        },
        contentStyle,
      ]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.brand700}
            colors={[colors.brand700]}
            progressBackgroundColor={colors.surface}
          />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  );
}

/** Flat, compact surface card. Use tone for brand/amber emphasis blocks. */
export function Card({
  children,
  style,
  tone = "default",
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  tone?: "default" | "brand" | "amber" | "forest";
}) {
  const { colors } = useZingoTheme();
  const palette =
    tone === "brand"
      ? { backgroundColor: colors.brand50, borderColor: colors.brand200 }
      : tone === "amber"
        ? { backgroundColor: "#FFFBEB", borderColor: "#FDE68A" }
        : tone === "forest"
          ? { backgroundColor: colors.brand900, borderColor: colors.brand900 }
          : { backgroundColor: colors.surface, borderColor: colors.line };
  return (
    <View
      style={[
        {
          borderRadius: 18,
          borderWidth: 0.5,
          padding: 14,
          gap: 8,
          ...palette,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function SectionTitle({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <ZingoFlex
      direction="row"
      spacing={10}
      alignItems="center"
      justifyContent="space-between"
    >
      <ZingoFlex direction="column" spacing={1} style={{ flex: 1 }}>
        <ZingoText variant="cardTitle">{title}</ZingoText>
        {subtitle ? (
          <ZingoText variant="caption" tone="muted">
            {subtitle}
          </ZingoText>
        ) : null}
      </ZingoFlex>
      {action}
    </ZingoFlex>
  );
}

/** Compact inline text action with a 44px touch target. */
export function TextAction({
  label,
  onPress,
  accessibilityLabel,
  tone = "brand",
}: {
  label: string;
  onPress: () => void;
  accessibilityLabel?: string;
  tone?: "brand" | "muted";
}) {
  const { colors } = useZingoTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      hitSlop={8}
      style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 2 }}
    >
      <ZingoText
        variant="label"
        style={{
          color: tone === "brand" ? colors.brand700 : colors.muted,
          fontSize: 12,
          fontWeight: "800",
          letterSpacing: 0.2,
          textTransform: "none",
        }}
      >
        {label}
      </ZingoText>
    </Pressable>
  );
}

export function StatTile({
  label,
  value,
  hint,
  icon,
  tone = "default",
  style,
}: {
  label: string;
  value: string;
  hint?: string;
  icon?: IconName;
  tone?: "default" | "brand" | "amber";
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useZingoTheme();
  const palette =
    tone === "brand"
      ? {
          backgroundColor: colors.brand50,
          borderColor: colors.brand200,
          iconColor: colors.brand700,
        }
      : tone === "amber"
        ? {
            backgroundColor: "#FFFBEB",
            borderColor: "#FDE68A",
            iconColor: "#B45309",
          }
        : {
            backgroundColor: colors.surface,
            borderColor: colors.line,
            iconColor: colors.brand700,
          };
  return (
    <View
      style={[
        {
          flex: 1,
          minWidth: 0,
          backgroundColor: palette.backgroundColor,
          borderColor: palette.borderColor,
          borderWidth: 1,
          borderRadius: 14,
          paddingHorizontal: 10,
          paddingVertical: 9,
          gap: 2,
        },
        style,
      ]}
    >
      <ZingoFlex direction="row" spacing={4} alignItems="center">
        {icon ? <Icon name={icon} size={13} color={palette.iconColor} /> : null}
        <ZingoText
          variant="caption"
          tone="muted"
          numberOfLines={1}
          style={{ flexShrink: 1, fontSize: 11 }}
        >
          {label}
        </ZingoText>
      </ZingoFlex>
      <ZingoText
        variant="price"
        numberOfLines={1}
        style={{ fontSize: 17, color: colors.content }}
      >
        {value}
      </ZingoText>
      {hint ? (
        <ZingoText
          variant="caption"
          tone="subtle"
          numberOfLines={1}
          style={{ fontSize: 10.5 }}
        >
          {hint}
        </ZingoText>
      ) : null}
    </View>
  );
}

export function Field({
  label,
  value,
  icon,
}: {
  label: string;
  value: ReactNode;
  icon?: IconName;
}) {
  const { colors } = useZingoTheme();
  return (
    <ZingoFlex direction="column" spacing={2}>
      <ZingoFlex direction="row" spacing={5} alignItems="center">
        {icon ? <Icon name={icon} size={13} color={colors.subtle} /> : null}
        <ZingoText variant="caption" tone="muted">
          {label}
        </ZingoText>
      </ZingoFlex>
      {typeof value === "string" ? (
        <ZingoText variant="bodySmall" style={{ fontWeight: "600" }}>
          {value}
        </ZingoText>
      ) : (
        value
      )}
    </ZingoFlex>
  );
}

export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon: IconName;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  const { colors } = useZingoTheme();
  return (
    <ZingoFlex
      direction="column"
      spacing={8}
      alignItems="center"
      style={{
        paddingVertical: 22,
        paddingHorizontal: 16,
        backgroundColor: colors.surface,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: colors.line,
      }}
    >
      <View
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          backgroundColor: colors.brand50,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon name={icon} size={22} color={colors.brand700} />
      </View>
      <ZingoText variant="cardTitle" style={{ textAlign: "center" }}>
        {title}
      </ZingoText>
      <ZingoText
        variant="caption"
        tone="muted"
        style={{ textAlign: "center", lineHeight: 17 }}
      >
        {body}
      </ZingoText>
      {action ? (
        <View style={{ marginTop: 4, alignSelf: "stretch" }}>{action}</View>
      ) : null}
    </ZingoFlex>
  );
}

export function ProgressBar({
  value,
  max,
  tone = "brand",
}: {
  value: number;
  max: number;
  tone?: "brand" | "amber" | "danger";
}) {
  const { colors } = useZingoTheme();
  const ratio =
    max > 0 && Number.isFinite(value) && Number.isFinite(max)
      ? Math.max(0, Math.min(1, value / max))
      : 0;
  const percentText = `${Math.round(ratio * 100)}%` as `${number}%`;
  const fill =
    tone === "danger"
      ? colors.danger
      : tone === "amber"
        ? "#D97706"
        : colors.brand600;
  return (
    <View
      style={{
        height: 6,
        borderRadius: 999,
        backgroundColor: colors.surface2,
        overflow: "hidden",
      }}
    >
      <View
        style={{
          width: percentText,
          height: "100%",
          borderRadius: 999,
          backgroundColor: fill,
        }}
      />
    </View>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: ReadonlyArray<{ value: T; label: string; count?: number }>;
  value: T;
  onChange: (next: T) => void;
}) {
  const { colors } = useZingoTheme();
  return (
    <ZingoFlex
      direction="row"
      spacing={3}
      style={{
        backgroundColor: colors.surface2,
        borderRadius: 12,
        padding: 3,
      }}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option.value)}
            style={{
              flex: 1,
              minHeight: 44,
              borderRadius: 9,
              alignItems: "center",
              justifyContent: "center",
              flexDirection: "row",
              gap: 5,
              paddingHorizontal: 6,
              backgroundColor: active ? colors.surface : "transparent",
              borderWidth: 1,
              borderColor: active ? colors.line : "transparent",
            }}
          >
            <ZingoText
              variant="label"
              style={{
                fontSize: 11.5,
                fontWeight: "800",
                textTransform: "none",
                letterSpacing: 0.1,
                color: active ? colors.brand700 : colors.muted,
              }}
            >
              {option.label}
            </ZingoText>
            {typeof option.count === "number" ? (
              <ZingoText
                variant="caption"
                style={{
                  fontSize: 10,
                  fontWeight: "800",
                  color: active ? colors.brand700 : colors.subtle,
                }}
              >
                {option.count}
              </ZingoText>
            ) : null}
          </Pressable>
        );
      })}
    </ZingoFlex>
  );
}

/**
 * Horizontally scrollable pill tabs for compact status filters. The rail scrolls
 * inside itself so the page never overflows horizontally on 320px screens.
 */
export function ChipTabs<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: ReadonlyArray<{ value: T; label: string; count?: number }>;
  value: T;
  onChange: (next: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useZingoTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={[{ flexGrow: 0 }, style]}
      contentContainerStyle={{ gap: 6, paddingRight: 4 }}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={
              typeof option.count === "number"
                ? `${option.label}, ${option.count}`
                : option.label
            }
            onPress={() => onChange(option.value)}
            style={{
              minHeight: 44,
              paddingHorizontal: 11,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: active ? colors.brand700 : colors.line,
              backgroundColor: active ? colors.brand700 : colors.surface,
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
            }}
          >
            <ZingoText
              variant="label"
              style={{
                fontSize: 12,
                fontWeight: "800",
                letterSpacing: 0.1,
                textTransform: "none",
                color: active ? colors.white : colors.muted,
              }}
            >
              {option.label}
            </ZingoText>
            {typeof option.count === "number" ? (
              <View
                style={{
                  minWidth: 18,
                  paddingHorizontal: 5,
                  height: 18,
                  borderRadius: 9,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: active
                    ? "rgba(255,255,255,0.22)"
                    : colors.surface2,
                }}
              >
                <ZingoText
                  variant="caption"
                  style={{
                    fontSize: 10,
                    lineHeight: 12,
                    fontWeight: "800",
                    color: active ? colors.white : colors.muted,
                  }}
                >
                  {String(option.count)}
                </ZingoText>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Collapsible secondary section with a 48px+ header target. */
export function CollapsibleSection({
  title,
  subtitle,
  icon,
  value,
  children,
  defaultOpen = false,
  tone = "default",
}: {
  title: string;
  subtitle?: string;
  icon?: IconName;
  value?: string;
  children: ReactNode;
  defaultOpen?: boolean;
  tone?: "default" | "amber";
}) {
  const { colors } = useZingoTheme();
  const [open, setOpen] = useState(defaultOpen);
  const amber = tone === "amber";
  const borderColor = amber ? "#FDE68A" : colors.line;
  const iconColor = amber ? "#B45309" : colors.brand700;
  const iconBg = amber ? "#FEF3C7" : colors.brand50;
  return (
    <View
      style={{
        borderRadius: 16,
        borderWidth: 1,
        borderColor,
        backgroundColor: colors.surface,
        overflow: "hidden",
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${title}${open ? ", expanded" : ", collapsed"}`}
        onPress={() => setOpen((current) => !current)}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          minHeight: 52,
          paddingHorizontal: 12,
          paddingVertical: 8,
          backgroundColor: pressed ? colors.surface2 : "transparent",
        })}
      >
        {icon ? (
          <View
            style={{
              width: 32,
              height: 32,
              borderRadius: 10,
              backgroundColor: iconBg,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name={icon} size={17} color={iconColor} />
          </View>
        ) : null}
        <ZingoFlex direction="column" spacing={1} style={{ flex: 1 }}>
          <ZingoText variant="body" style={{ fontWeight: "800", fontSize: 14 }}>
            {title}
          </ZingoText>
          {subtitle ? (
            <ZingoText variant="caption" tone="muted" numberOfLines={1}>
              {subtitle}
            </ZingoText>
          ) : null}
        </ZingoFlex>
        {value ? (
          <ZingoText variant="caption" tone="muted" numberOfLines={1}>
            {value}
          </ZingoText>
        ) : null}
        <Icon
          name={open ? "chevron-up" : "chevron-down"}
          size={17}
          color={colors.subtle}
        />
      </Pressable>
      {open ? (
        <ZingoFlex
          direction="column"
          spacing={8}
          style={{
            borderTopWidth: 1,
            borderTopColor: colors.line,
            paddingHorizontal: 12,
            paddingTop: 10,
            paddingBottom: 12,
          }}
        >
          {children}
        </ZingoFlex>
      ) : null}
    </View>
  );
}

/** Bottom sheet panel for compact filters and secondary actions. */
export function Sheet({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const { colors } = useZingoTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const maxHeight = Math.max(240, Math.round(height * 0.7));
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable
          accessibilityLabel="Close"
          onPress={onClose}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(15, 23, 42, 0.45)",
          }}
        />
        <View
          style={{
            maxHeight,
            backgroundColor: colors.surface,
            borderTopLeftRadius: 22,
            borderTopRightRadius: 22,
            borderTopWidth: 1,
            borderTopColor: colors.line,
            paddingHorizontal: 16,
            paddingTop: 14,
            paddingBottom: Math.max(insets.bottom, 14),
            gap: 12,
          }}
        >
          <ZingoFlex
            direction="row"
            spacing={10}
            alignItems="center"
            justifyContent="space-between"
          >
            <ZingoText variant="cardTitle">{title}</ZingoText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={onClose}
              hitSlop={8}
              style={{
                width: 36,
                height: 36,
                borderRadius: 12,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: colors.canvas,
              }}
            >
              <Icon name="close" size={18} color={colors.content} />
            </Pressable>
          </ZingoFlex>
          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 10, paddingBottom: 4 }}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** Bottom action bar pinned below the scroll area, aware of the safe area inset. */
export function StickyFooter({
  children,
  hint,
}: {
  children: ReactNode;
  hint?: string;
}) {
  const { colors } = useZingoTheme();
  const insets = useSafeAreaInsets();
  return (
    <ZingoFlex
      direction="column"
      spacing={4}
      style={{
        backgroundColor: colors.surface,
        borderTopWidth: 1,
        borderTopColor: colors.line,
        paddingHorizontal: 14,
        paddingTop: 8,
        paddingBottom: Math.max(insets.bottom, 10),
      }}
    >
      {hint ? (
        <ZingoText variant="caption" tone="muted" style={{ fontSize: 11 }}>
          {hint}
        </ZingoText>
      ) : null}
      {children}
    </ZingoFlex>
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
    <ZingoFlex
      direction="column"
      spacing={8}
      style={{
        borderRadius: 16,
        borderWidth: 1,
        borderColor: colors.line,
        backgroundColor: colors.surface,
        padding: 12,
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
    </ZingoFlex>
  );
}

export function ListSkeleton({ count = 2 }: { count?: number }) {
  return (
    <ZingoFlex direction="column" spacing={10}>
      {Array.from({ length: count }).map((_, index) => (
        <SkeletonCard key={index} />
      ))}
    </ZingoFlex>
  );
}

export function ToggleRow({
  label,
  description,
  value,
  onValueChange,
  disabled = false,
}: {
  label: string;
  description?: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  const { colors } = useZingoTheme();
  return (
    <ZingoFlex
      direction="row"
      spacing={12}
      alignItems="center"
      justifyContent="space-between"
      style={{
        paddingVertical: 8,
        minHeight: 48,
        opacity: disabled ? 0.55 : 1,
      }}
    >
      <ZingoFlex direction="column" spacing={1} style={{ flex: 1 }}>
        <ZingoText variant="body" style={{ fontWeight: "700", fontSize: 14 }}>
          {label}
        </ZingoText>
        {description ? (
          <ZingoText variant="caption" tone="muted">
            {description}
          </ZingoText>
        ) : null}
      </ZingoFlex>
      <Switch
        accessibilityLabel={label}
        value={value}
        disabled={disabled}
        onValueChange={onValueChange}
        trackColor={{ false: colors.line, true: colors.brand600 }}
        thumbColor={colors.white}
      />
    </ZingoFlex>
  );
}

export function LinkRow({
  icon,
  title,
  subtitle,
  onPress,
  badge,
  tone = "brand",
}: {
  icon: IconName;
  title: string;
  subtitle?: string;
  onPress: () => void;
  badge?: string;
  tone?: "brand" | "amber";
}) {
  const { colors } = useZingoTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        badge ? `${title}, ${badge} new` : title
      }
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        minHeight: 52,
        paddingVertical: 7,
        paddingHorizontal: 6,
        borderRadius: 12,
        backgroundColor: pressed ? colors.surface2 : "transparent",
      })}
    >
      <View
        style={{
          width: 34,
          height: 34,
          borderRadius: 11,
          backgroundColor: tone === "amber" ? "#FEF3C7" : colors.brand50,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon
          name={icon}
          size={17}
          color={tone === "amber" ? "#B45309" : colors.brand700}
        />
      </View>
      <ZingoFlex direction="column" spacing={1} style={{ flex: 1 }}>
        <ZingoText variant="body" style={{ fontWeight: "700", fontSize: 14 }}>
          {title}
        </ZingoText>
        {subtitle ? (
          <ZingoText variant="caption" tone="muted" numberOfLines={2}>
            {subtitle}
          </ZingoText>
        ) : null}
      </ZingoFlex>
      {badge ? (
        <View
          style={{
            minWidth: 20,
            height: 20,
            paddingHorizontal: 5,
            borderRadius: 10,
            backgroundColor: colors.danger,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <ZingoText
            variant="caption"
            style={{ color: colors.white, fontSize: 10, fontWeight: "800" }}
          >
            {badge}
          </ZingoText>
        </View>
      ) : null}
      <Icon name="chevron-forward" size={17} color={colors.subtle} />
    </Pressable>
  );
}

export function PillButton({
  label,
  icon,
  onPress,
  tone = "neutral",
  disabled = false,
  accessibilityLabel,
}: {
  label: string;
  icon?: IconName;
  onPress: () => void;
  tone?: "neutral" | "brand" | "danger";
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const { colors } = useZingoTheme();
  const palette =
    tone === "brand"
      ? {
          backgroundColor: colors.brand50,
          borderColor: colors.brand200,
          content: colors.brand700,
        }
      : tone === "danger"
        ? {
            backgroundColor: colors.dangerBackground,
            borderColor: colors.dangerBorder,
            content: colors.danger,
          }
        : {
            backgroundColor: colors.surface,
            borderColor: colors.line,
            content: colors.content,
          };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 5,
        minHeight: 44,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: palette.borderColor,
        backgroundColor: pressed ? colors.surface2 : palette.backgroundColor,
        opacity: disabled ? 0.55 : 1,
      })}
    >
      {icon ? <Icon name={icon} size={15} color={palette.content} /> : null}
      <ZingoText
        variant="label"
        numberOfLines={1}
        style={{
          color: palette.content,
          fontWeight: "800",
          fontSize: 11.5,
          textTransform: "none",
          letterSpacing: 0.1,
        }}
      >
        {label}
      </ZingoText>
    </Pressable>
  );
}

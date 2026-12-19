import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps, ReactNode } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  Switch,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import {
  ZingoBadge,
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
  const { colors, spacing } = useZingoTheme();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.canvas }}
      contentContainerStyle={[
        {
          padding: spacing.lg,
          gap: spacing.md,
          paddingBottom: spacing["3xl"] * 2,
        },
        contentStyle,
      ]}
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
    <View
      style={{
        flexDirection: "row",
        alignItems: "flex-end",
        justifyContent: "space-between",
        gap: 12,
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <ZingoText variant="cardTitle">{title}</ZingoText>
        {subtitle ? (
          <ZingoText variant="caption" tone="muted">
            {subtitle}
          </ZingoText>
        ) : null}
      </View>
      {action}
    </View>
  );
}

export function StatTile({
  label,
  value,
  hint,
  icon,
  tone = "default",
}: {
  label: string;
  value: string;
  hint?: string;
  icon?: IconName;
  tone?: "default" | "brand" | "amber";
}) {
  const { colors, spacing } = useZingoTheme();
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
      style={{
        flex: 1,
        minWidth: 140,
        backgroundColor: palette.backgroundColor,
        borderColor: palette.borderColor,
        borderWidth: 1,
        borderRadius: 16,
        padding: spacing.md,
        gap: 6,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        {icon ? <Icon name={icon} size={15} color={palette.iconColor} /> : null}
        <ZingoText variant="label" tone="muted">
          {label}
        </ZingoText>
      </View>
      <ZingoText variant="title2">{value}</ZingoText>
      {hint ? (
        <ZingoText variant="caption" tone="subtle">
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
    <View style={{ gap: 3 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
        {icon ? <Icon name={icon} size={13} color={colors.subtle} /> : null}
        <ZingoText variant="label" tone="subtle">
          {label}
        </ZingoText>
      </View>
      {typeof value === "string" ? (
        <ZingoText variant="body">{value}</ZingoText>
      ) : (
        value
      )}
    </View>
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
  const { colors, spacing } = useZingoTheme();
  return (
    <View
      style={{
        alignItems: "center",
        gap: spacing.sm,
        paddingVertical: spacing.xl,
        paddingHorizontal: spacing.lg,
        backgroundColor: colors.surface,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: colors.line,
      }}
    >
      <View
        style={{
          width: 52,
          height: 52,
          borderRadius: 26,
          backgroundColor: colors.brand50,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon name={icon} size={24} color={colors.brand700} />
      </View>
      <ZingoText variant="cardTitle" style={{ textAlign: "center" }}>
        {title}
      </ZingoText>
      <ZingoText
        variant="bodySmall"
        tone="muted"
        style={{ textAlign: "center" }}
      >
        {body}
      </ZingoText>
      {action ? <View style={{ marginTop: 6, alignSelf: "stretch" }}>{action}</View> : null}
    </View>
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
        height: 8,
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
  const { colors, spacing } = useZingoTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        backgroundColor: colors.surface2,
        borderRadius: 14,
        padding: 4,
        gap: 4,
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
              minHeight: 48,
              borderRadius: 11,
              alignItems: "center",
              justifyContent: "center",
              flexDirection: "row",
              gap: 6,
              paddingHorizontal: spacing.sm,
              backgroundColor: active ? colors.surface : "transparent",
              borderWidth: 1,
              borderColor: active ? colors.line : "transparent",
            }}
          >
            <ZingoText
              variant="label"
              style={{ color: active ? colors.brand700 : colors.muted }}
            >
              {option.label}
            </ZingoText>
            {typeof option.count === "number" ? (
              <ZingoBadge tone={active ? "brand" : "neutral"}>
                {String(option.count)}
              </ZingoBadge>
            ) : null}
          </Pressable>
        );
      })}
    </View>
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
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 14,
        paddingVertical: 10,
        minHeight: 48,
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <ZingoText variant="body" style={{ fontWeight: "700" }}>
          {label}
        </ZingoText>
        {description ? (
          <ZingoText variant="caption" tone="muted">
            {description}
          </ZingoText>
        ) : null}
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        disabled={disabled}
        onValueChange={onValueChange}
        trackColor={{ false: colors.line, true: colors.brand600 }}
        thumbColor={colors.white}
      />
    </View>
  );
}

export function LinkRow({
  icon,
  title,
  subtitle,
  onPress,
  badge,
}: {
  icon: IconName;
  title: string;
  subtitle?: string;
  onPress: () => void;
  badge?: string;
}) {
  const { colors, spacing } = useZingoTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.sm,
        minHeight: 48,
        paddingVertical: 10,
        paddingHorizontal: 6,
        borderRadius: 12,
        backgroundColor: pressed ? colors.surface2 : "transparent",
      })}
    >
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: 12,
          backgroundColor: colors.brand50,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon name={icon} size={18} color={colors.brand700} />
      </View>
      <View style={{ flex: 1, gap: 1 }}>
        <ZingoText variant="body" style={{ fontWeight: "700" }}>
          {title}
        </ZingoText>
        {subtitle ? (
          <ZingoText variant="caption" tone="muted">
            {subtitle}
          </ZingoText>
        ) : null}
      </View>
      {badge ? <ZingoBadge tone="danger">{badge}</ZingoBadge> : null}
      <Icon name="chevron-forward" size={18} color={colors.subtle} />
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
        gap: 6,
        minHeight: 48,
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: palette.borderColor,
        backgroundColor: pressed ? colors.surface2 : palette.backgroundColor,
        opacity: disabled ? 0.55 : 1,
      })}
    >
      {icon ? <Icon name={icon} size={16} color={palette.content} /> : null}
      <ZingoText
        variant="label"
        style={{ color: palette.content, fontWeight: "800" }}
      >
        {label}
      </ZingoText>
    </Pressable>
  );
}

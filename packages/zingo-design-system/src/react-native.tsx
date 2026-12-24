import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type ImageSourcePropType,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  ZINGO_IOS,
  ZINGO_MOBILE_COLORS,
  ZINGO_MOBILE_SPACING,
  ZINGO_RADII,
  ZINGO_SPACING,
  ZINGO_TYPOGRAPHY,
  getZingoRoleTheme,
  type ZingoRoleName,
  type ZingoRoleTheme,
} from "./index";

type MobileColors = typeof ZINGO_MOBILE_COLORS;
type MobileSpacing = typeof ZINGO_MOBILE_SPACING;
type MobileTypography = typeof ZINGO_TYPOGRAPHY;
type TypographyVariant = keyof typeof ZINGO_TYPOGRAPHY.scale;

type ZingoThemeContextValue = {
  role: ZingoRoleName;
  roleTheme: ZingoRoleTheme;
  colors: MobileColors;
  spacing: MobileSpacing;
  typography: MobileTypography;
};

const DEFAULT_ROLE: ZingoRoleName = "customer";

function createThemeValue(role: ZingoRoleName): ZingoThemeContextValue {
  return {
    role,
    roleTheme: getZingoRoleTheme(role),
    colors: ZINGO_MOBILE_COLORS,
    spacing: ZINGO_MOBILE_SPACING,
    typography: ZINGO_TYPOGRAPHY,
  };
}

const ZingoThemeContext = createContext<ZingoThemeContextValue>(
  createThemeValue(DEFAULT_ROLE),
);

export function ZingoThemeProvider({
  role,
  children,
}: {
  role: ZingoRoleName;
  children: ReactNode;
}) {
  const value = useMemo(() => createThemeValue(role), [role]);
  return (
    <ZingoThemeContext.Provider value={value}>
      {children}
    </ZingoThemeContext.Provider>
  );
}

export function useZingoTheme(): ZingoThemeContextValue {
  return useContext(ZingoThemeContext);
}

function fontWeight(value: number): TextStyle["fontWeight"] {
  return String(value) as TextStyle["fontWeight"];
}

function emToPixels(value: string, fontSize: number): number {
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed)) {
    return 0;
  }
  return value.endsWith("em") ? parsed * fontSize : parsed;
}

/**
 * Apple-style dynamic type overrides for native screens. The web token scale
 * stays untouched while mobile gets iPhone-friendly sizes, weights and tracking.
 */
const MOBILE_TYPE_OVERRIDES: Record<TypographyVariant, TextStyle> = {
  display1: {
    fontSize: 34,
    lineHeight: 41,
    letterSpacing: -0.4,
    fontWeight: "700",
  },
  display2: {
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.3,
    fontWeight: "700",
  },
  title1: {
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.25,
    fontWeight: "700",
  },
  title2: {
    fontSize: 20,
    lineHeight: 25,
    letterSpacing: -0.2,
    fontWeight: "700",
  },
  cardTitle: {
    fontSize: 17,
    lineHeight: 22,
    letterSpacing: -0.2,
    fontWeight: "600",
  },
  body: {
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: 0,
    fontWeight: "400",
  },
  bodySmall: {
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0,
    fontWeight: "400",
  },
  caption: {
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0,
    fontWeight: "400",
  },
  eyebrow: {
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.6,
    fontWeight: "600",
    textTransform: "uppercase",
  },
  label: {
    fontSize: 12,
    lineHeight: 15,
    letterSpacing: 0.1,
    fontWeight: "600",
  },
  price: {
    fontSize: 18,
    lineHeight: 22,
    letterSpacing: -0.2,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  button: {
    fontSize: 16,
    lineHeight: 20,
    letterSpacing: 0,
    fontWeight: "600",
  },
};

function buildTextStyle(variant: TypographyVariant): TextStyle {
  const spec = ZINGO_TYPOGRAPHY.scale[variant];
  const fallback: TextStyle = {
    fontSize: spec.mobileSize,
    lineHeight: Math.round(spec.mobileSize * spec.lineHeight),
    letterSpacing: emToPixels(spec.letterSpacing, spec.mobileSize),
    fontWeight: fontWeight(spec.fontWeight),
  };
  if ("textTransform" in spec && spec.textTransform === "uppercase") {
    fallback.textTransform = "uppercase";
  }
  if ("fontVariantNumeric" in spec && spec.fontVariantNumeric === "tabular-nums") {
    fallback.fontVariant = ["tabular-nums"];
  }
  return { ...fallback, ...MOBILE_TYPE_OVERRIDES[variant] };
}

const TYPOGRAPHY_STYLES: Record<TypographyVariant, TextStyle> = {
  display1: buildTextStyle("display1"),
  display2: buildTextStyle("display2"),
  title1: buildTextStyle("title1"),
  title2: buildTextStyle("title2"),
  cardTitle: buildTextStyle("cardTitle"),
  body: buildTextStyle("body"),
  bodySmall: buildTextStyle("bodySmall"),
  caption: buildTextStyle("caption"),
  eyebrow: buildTextStyle("eyebrow"),
  label: buildTextStyle("label"),
  price: buildTextStyle("price"),
  button: buildTextStyle("button"),
};

type TextTone =
  | "content"
  | "muted"
  | "subtle"
  | "brand"
  | "onDark"
  | "onDarkMuted"
  | "roleAccent"
  | "danger"
  | "success"
  | "warning";

export function ZingoText({
  variant = "body",
  tone = "content",
  children,
  style,
  ...rest
}: {
  variant?: TypographyVariant;
  tone?: TextTone;
  children: ReactNode;
  style?: StyleProp<TextStyle>;
} & Omit<TextProps, "style" | "children">) {
  const { colors, roleTheme } = useZingoTheme();
  const toneColor: Record<TextTone, string> = {
    content: colors.content,
    muted: colors.muted,
    subtle: colors.subtle,
    brand: colors.brand700,
    onDark: colors.white,
    onDarkMuted: colors.brand100,
    roleAccent: roleTheme.roleAccent,
    danger: colors.danger,
    success: colors.successForeground,
    warning: colors.warningForeground,
  };

  return (
    <Text
      {...rest}
      style={[TYPOGRAPHY_STYLES[variant], { color: toneColor[tone] }, style]}
    >
      {children}
    </Text>
  );
}

export function ZingoScreen({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useZingoTheme();
  return (
    <View style={[{ flex: 1, backgroundColor: colors.canvas }, style]}>
      {children}
    </View>
  );
}

export function ZingoScrollScreen({
  children,
  contentContainerStyle,
  refreshing = false,
  onRefresh,
}: {
  children: ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
  refreshing?: boolean;
  onRefresh?: () => void;
}) {
  const { colors, spacing } = useZingoTheme();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.canvas }}
      contentContainerStyle={[
        styles.scrollContent,
        {
          paddingHorizontal: 16,
          paddingTop: spacing.sm,
          paddingBottom: spacing["3xl"],
          gap: spacing.md,
        },
        contentContainerStyle,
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
          />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  );
}

type FlexDirection = "row" | "column" | "column-reverse" | "row-reverse";

type ZingoFlexProps = {
  direction?: FlexDirection;
  spacing?: number;
  children: ReactNode;
  alignItems?:
    | "flex-start"
    | "flex-end"
    | "center"
    | "stretch"
    | "baseline";
  justifyContent?:
    | "flex-start"
    | "flex-end"
    | "center"
    | "space-between"
    | "space-around"
    | "space-evenly";
  style?: StyleProp<ViewStyle>;
};

export function ZingoFlex({
  direction = "row",
  spacing,
  children,
  alignItems = "stretch",
  justifyContent = "flex-start",
  style,
}: ZingoFlexProps) {
  const { spacing: themeSpacing } = useZingoTheme();
  const gap = spacing ?? themeSpacing.sm;
  return (
    <View
      style={[
        {
          flexDirection: direction,
          alignItems,
          justifyContent,
          gap,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/**
 * Breakpoint hooks for the Apple-inspired (iOS HIG) layout system.
 * Thresholds come from tokens.ios.breakpoints so the web and native
 * scales stay in sync.
 */
export function useIsHandset(): boolean {
  const { width } = useWindowDimensions();
  return width <= ZINGO_IOS.breakpoints.handsetMax;
}

export function useIsTablet(): boolean {
  const { width } = useWindowDimensions();
  return width >= ZINGO_IOS.breakpoints.tabletMin;
}

export function ZingoCard({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, spacing } = useZingoTheme();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.line,
          padding: spacing.md,
          gap: spacing.xs,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "tinted" | "outline" | "link";
type ButtonSize = "sm" | "md" | "lg";

export function ZingoButton({
  title,
  onPress,
  variant = "primary",
  size = "md",
  disabled = false,
  loading = false,
  style,
  accessibilityLabel,
}: {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const { colors, spacing } = useZingoTheme();
  const isDisabled = disabled || loading;

  const palette: Record<
    ButtonVariant,
    {
      background: string;
      pressed: string;
      foreground: string;
      border: string;
      borderWidth?: number;
      shadow?: boolean;
    }
  > = {
    primary: {
      background: colors.brand700,
      pressed: colors.brand800,
      foreground: colors.white,
      border: colors.brand700,
      shadow: true,
    },
    secondary: {
      background: colors.surface,
      pressed: colors.surface2,
      foreground: colors.brand700,
      border: colors.line,
    },
    tinted: {
      background: colors.brand50,
      pressed: colors.brand100,
      foreground: colors.brand700,
      border: "transparent",
    },
    ghost: {
      background: "transparent",
      pressed: colors.surface2,
      foreground: colors.brand700,
      border: "transparent",
    },
    outline: {
      background: "transparent",
      pressed: colors.surface,
      foreground: colors.brand700,
      border: colors.brand700,
      borderWidth: 1,
    },
    link: {
      background: "transparent",
      pressed: "transparent",
      foreground: colors.iosBlue,
      border: "transparent",
      borderWidth: 0,
    },
    danger: {
      background: colors.dangerBackground,
      pressed: "#FEE2E2",
      foreground: colors.danger,
      border: colors.dangerBorder,
    },
  };

  const sizeStyle: Record<ButtonSize, ViewStyle> = {
    sm: { minHeight: 44, paddingHorizontal: spacing.md },
    md: { minHeight: 50, paddingHorizontal: spacing.lg },
    lg: { minHeight: 54, paddingHorizontal: spacing.xl },
  };

  const activePalette = palette[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        sizeStyle[size],
        {
          backgroundColor: pressed
            ? activePalette.pressed
            : activePalette.background,
          borderColor: activePalette.border,
          borderWidth: activePalette.borderWidth ?? 1,
        },
        activePalette.shadow && !isDisabled ? styles.buttonShadow : null,
        pressed && !isDisabled ? styles.buttonPressed : null,
        isDisabled ? styles.disabled : null,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={activePalette.foreground} />
      ) : null}
      <ZingoText variant="button" style={{ color: activePalette.foreground }}>
        {title}
      </ZingoText>
    </Pressable>
  );
}

export function ZingoInput({
  label,
  error,
  helper,
  style,
  ...rest
}: TextInputProps & {
  label?: string;
  error?: string | null;
  helper?: string;
  style?: StyleProp<TextStyle>;
}) {
  const { colors, spacing } = useZingoTheme();
  const [focused, setFocused] = useState(false);

  const borderColor = error
    ? colors.danger
    : focused
      ? colors.brand700
      : colors.line;

  return (
    <View style={{ gap: 7 }}>
      {label ? (
        <ZingoText variant="label" tone="muted" style={{ paddingHorizontal: 4 }}>
          {label}
        </ZingoText>
      ) : null}
      <TextInput
        {...rest}
        accessibilityLabel={rest.accessibilityLabel ?? label}
        placeholderTextColor={colors.placeholder}
        onFocus={(event) => {
          setFocused(true);
          rest.onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          rest.onBlur?.(event);
        }}
        style={[
          {
            minHeight: 50,
            backgroundColor: colors.surface,
            borderRadius: 14,
            borderWidth: focused ? 2 : StyleSheet.hairlineWidth,
            borderColor: focused ? borderColor : colors.separator,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
            fontSize: 16,
            color: colors.content,
          },
          style,
        ]}
      />
      {error ? (
        <ZingoText
          variant="caption"
          tone="danger"
          style={{ paddingHorizontal: 4 }}
        >
          {error}
        </ZingoText>
      ) : helper ? (
        <ZingoText
          variant="caption"
          tone="subtle"
          style={{ paddingHorizontal: 4 }}
        >
          {helper}
        </ZingoText>
      ) : null}
    </View>
  );
}

type BadgeTone = "brand" | "neutral" | "success" | "warning" | "danger";

export function ZingoBadge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: BadgeTone;
}) {
  const { colors } = useZingoTheme();
  const tones: Record<
    BadgeTone,
    { background: string; foreground: string; border: string }
  > = {
    brand: {
      background: colors.brand50,
      foreground: colors.brand700,
      border: colors.brand200,
    },
    neutral: {
      background: colors.surface2,
      foreground: colors.muted,
      border: colors.line,
    },
    success: {
      background: colors.successBackground,
      foreground: colors.successForeground,
      border: colors.successBorder,
    },
    warning: {
      background: colors.warningBackground,
      foreground: colors.warningForeground,
      border: colors.warningBorder,
    },
    danger: {
      background: colors.dangerBackground,
      foreground: colors.danger,
      border: colors.dangerBorder,
    },
  };
  const palette = tones[tone];

  return (
    <View
      style={{
        alignSelf: "flex-start",
        borderRadius: 999,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
        backgroundColor: palette.background,
        paddingHorizontal: 10,
        paddingVertical: 4,
      }}
    >
      <ZingoText
        variant="eyebrow"
        style={{
          color: palette.foreground,
          fontSize: 11,
          lineHeight: 13,
          letterSpacing: 0.4,
          fontWeight: "700",
        }}
      >
        {children}
      </ZingoText>
    </View>
  );
}

export function ZingoRolePill({
  onDark = true,
  label,
}: {
  onDark?: boolean;
  label?: string;
}) {
  const { colors, roleTheme } = useZingoTheme();
  return (
    <View
      style={{
        alignSelf: "flex-start",
        borderRadius: 999,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: onDark ? roleTheme.roleAccent : colors.line,
        backgroundColor: onDark ? "rgba(255,255,255,0.10)" : colors.surface,
        paddingHorizontal: 10,
        paddingVertical: 4,
      }}
    >
      <ZingoText
        variant="eyebrow"
        style={{
          color: onDark ? roleTheme.roleAccent : roleTheme.roleAccentOnLight,
          fontSize: 10,
          letterSpacing: 0.8,
          fontWeight: "700",
        }}
      >
        {label ?? roleTheme.roleLabel}
      </ZingoText>
    </View>
  );
}

export function ZingoHeaderLogo({
  logoSrc,
}: {
  logoSrc: ImageSourcePropType;
}) {
  return (
    <View
      style={{
        backgroundColor: ZINGO_MOBILE_COLORS.brandForest,
        borderRadius: 999,
        paddingHorizontal: 12,
        paddingVertical: 6,
      }}
    >
      <Image
        source={logoSrc}
        accessibilityLabel="ZingoDelivery"
        resizeMode="contain"
        style={{ width: 88, height: 30 }}
      />
    </View>
  );
}

export function ZingoBrandBanner({
  logoSrc,
  title,
  subtitle,
  children,
}: {
  logoSrc: ImageSourcePropType;
  title: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  const { spacing, roleTheme } = useZingoTheme();
  return (
    <View
      style={{
        backgroundColor: roleTheme.headerBackground,
        borderRadius: 28,
        padding: spacing.lg,
        gap: spacing.sm,
        overflow: "hidden",
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: spacing.sm,
        }}
      >
        <Image
          source={logoSrc}
          accessibilityLabel="ZingoDelivery"
          resizeMode="contain"
          style={{ width: 126, height: 48 }}
        />
        <ZingoRolePill />
      </View>
      <ZingoText variant="display2" tone="onDark">
        {title}
      </ZingoText>
      {subtitle ? (
        <ZingoText variant="bodySmall" tone="onDarkMuted">
          {subtitle}
        </ZingoText>
      ) : null}
      {children}
    </View>
  );
}

export function ZingoLargeTitleHeader({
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
  const { colors, spacing } = useZingoTheme();
  return (
    <View
      style={{
        paddingTop: insets.top + 8,
        paddingHorizontal: 20,
        paddingBottom: 8,
        backgroundColor: colors.canvas,
        flexDirection: "row",
        alignItems: "flex-start",
        gap: spacing.sm,
      }}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        {eyebrow ? (
          <ZingoText variant="eyebrow" tone="brand" numberOfLines={1}>
            {eyebrow}
          </ZingoText>
        ) : null}
        <ZingoText
          variant="display1"
          accessibilityRole="header"
          numberOfLines={1}
        >
          {title}
        </ZingoText>
        {subtitle ? (
          <ZingoText variant="bodySmall" tone="muted" numberOfLines={2}>
            {subtitle}
          </ZingoText>
        ) : null}
      </View>
      {right ? (
        <View style={{ paddingTop: 4, flexDirection: "row", gap: 8 }}>
          {right}
        </View>
      ) : null}
    </View>
  );
}

export function ZingoSectionHeader({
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
        paddingHorizontal: 4,
        marginBottom: -4,
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <ZingoText
          variant="label"
          tone="muted"
          style={{
            textTransform: "uppercase",
            letterSpacing: 0.5,
            fontSize: 13,
            lineHeight: 18,
            fontWeight: "600",
          }}
        >
          {title}
        </ZingoText>
        {subtitle ? (
          <ZingoText variant="caption" tone="subtle">
            {subtitle}
          </ZingoText>
        ) : null}
      </View>
      {action}
    </View>
  );
}

export function ZingoGroupedList({
  children,
  footer,
  style,
}: {
  children: ReactNode;
  footer?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, spacing } = useZingoTheme();
  return (
    <View style={{ gap: 8 }}>
      <View
        style={[
          styles.groupedList,
          { backgroundColor: colors.surface, borderColor: colors.line },
          style,
        ]}
      >
        {children}
      </View>
      {footer ? (
        <ZingoText
          variant="caption"
          tone="subtle"
          style={{ paddingHorizontal: spacing.md + 4 }}
        >
          {footer}
        </ZingoText>
      ) : null}
    </View>
  );
}

export function ZingoListRow({
  title,
  subtitle,
  leading,
  trailing,
  onPress,
  destructive = false,
  showChevron,
  showSeparator = true,
  disabled = false,
  accessibilityLabel,
  style,
}: {
  title: string;
  subtitle?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
  destructive?: boolean;
  showChevron?: boolean;
  showSeparator?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useZingoTheme();
  const canPress = Boolean(onPress) && !disabled;
  const titleColor = destructive ? colors.danger : colors.content;
  const content = (
    <>
      {leading ? <View style={styles.rowLeading}>{leading}</View> : null}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <ZingoText
          variant="body"
          numberOfLines={2}
          style={{ color: titleColor, fontSize: 16, lineHeight: 21, fontWeight: "500" }}
        >
          {title}
        </ZingoText>
        {subtitle ? (
          <ZingoText variant="caption" tone="muted" numberOfLines={2}>
            {subtitle}
          </ZingoText>
        ) : null}
      </View>
      {trailing ? (
        <View style={styles.rowTrailing}>
          {typeof trailing === "string" ? (
            <ZingoText variant="bodySmall" tone="muted" numberOfLines={1}>
              {trailing}
            </ZingoText>
          ) : (
            trailing
          )}
        </View>
      ) : null}
      {canPress && showChevron !== false ? (
        <ZingoText
          variant="body"
          tone="subtle"
          style={{ fontSize: 20, lineHeight: 22, marginLeft: -2 }}
        >
          ›
        </ZingoText>
      ) : null}
    </>
  );

  const rowStyle: StyleProp<ViewStyle> = [
    styles.listRow,
    { opacity: disabled ? 0.5 : 1 },
    style,
  ];
  const separator = showSeparator ? (
    <View
      style={[
        styles.rowSeparator,
        { backgroundColor: colors.separator, marginLeft: leading ? 58 : 16 },
      ]}
    />
  ) : null;

  if (canPress && onPress) {
    return (
      <View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel ?? title}
          accessibilityState={{ disabled }}
          onPress={onPress}
          style={({ pressed }) => [
            rowStyle,
            { backgroundColor: pressed ? colors.surface2 : "transparent" },
          ]}
        >
          {content}
        </Pressable>
        {separator}
      </View>
    );
  }

  return (
    <View>
      <View
        accessibilityLabel={accessibilityLabel}
        style={rowStyle}
      >
        {content}
      </View>
      {separator}
    </View>
  );
}

export function ZingoSegmentedControl<T extends string>({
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
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: "row",
        backgroundColor: colors.fill,
        borderRadius: 12,
        padding: 2,
        gap: 2,
      }}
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
            style={({ pressed }) => ({
              flex: 1,
              minHeight: 44,
              borderRadius: 10,
              alignItems: "center",
              justifyContent: "center",
              flexDirection: "row",
              gap: 5,
              paddingHorizontal: 6,
              backgroundColor: active ? colors.surface : "transparent",
              opacity: pressed ? 0.75 : 1,
              ...(active
                ? {
                    shadowColor: "#000",
                    shadowOpacity: 0.12,
                    shadowRadius: 4,
                    shadowOffset: { width: 0, height: 1 },
                    elevation: 1,
                  }
                : null),
            })}
          >
            <ZingoText
              variant="bodySmall"
              numberOfLines={1}
              style={{
                fontSize: 13,
                fontWeight: active ? "600" : "500",
                color: active ? colors.content : colors.muted,
              }}
            >
              {option.label}
            </ZingoText>
            {typeof option.count === "number" ? (
              <ZingoText
                variant="caption"
                style={{
                  fontSize: 11,
                  fontWeight: "600",
                  color: active ? colors.muted : colors.subtle,
                }}
              >
                {option.count}
              </ZingoText>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export function ZingoEmptyState({
  title,
  body,
  icon,
  action,
}: {
  title: string;
  body: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  const { colors, spacing } = useZingoTheme();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.line,
          paddingVertical: spacing.xl,
          paddingHorizontal: spacing.lg,
          alignItems: "center",
          gap: spacing.xs,
        },
      ]}
    >
      {icon ? (
        <View
          style={{
            width: 56,
            height: 56,
            borderRadius: 28,
            backgroundColor: colors.brand50,
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 4,
          }}
        >
          {icon}
        </View>
      ) : null}
      <ZingoText variant="title2" style={{ textAlign: "center" }}>
        {title}
      </ZingoText>
      <ZingoText
        variant="bodySmall"
        tone="muted"
        style={{ textAlign: "center", lineHeight: 20 }}
      >
        {body}
      </ZingoText>
      {action ? (
        <View style={{ alignSelf: "stretch", marginTop: spacing.sm }}>
          {action}
        </View>
      ) : null}
    </View>
  );
}

export function ZingoSheet({
  visible,
  title,
  subtitle,
  onClose,
  children,
  footer,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { colors, spacing } = useZingoTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const maxHeight = Math.max(320, Math.round(height * 0.88));
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        style={{ flex: 1, justifyContent: "flex-end" }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Pressable
          accessibilityLabel="Close sheet"
          onPress={onClose}
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: "rgba(0,0,0,0.38)" },
          ]}
        />
        <View
          style={{
            maxHeight,
            backgroundColor: colors.canvas,
            borderTopLeftRadius: 28,
            borderTopRightRadius: 28,
            paddingTop: 8,
            paddingBottom: Math.max(insets.bottom, 14),
            overflow: "hidden",
          }}
        >
          <View
            style={{
              alignSelf: "center",
              width: 36,
              height: 5,
              borderRadius: 3,
              backgroundColor: colors.separator,
              marginBottom: 8,
            }}
          />
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              paddingHorizontal: 20,
              paddingTop: 4,
              paddingBottom: 8,
            }}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <ZingoText variant="title2">{title}</ZingoText>
              {subtitle ? (
                <ZingoText variant="caption" tone="muted">
                  {subtitle}
                </ZingoText>
              ) : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={onClose}
              hitSlop={8}
              style={({ pressed }) => ({
                width: 32,
                height: 32,
                borderRadius: 16,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: pressed ? colors.line : colors.fill,
              })}
            >
              <ZingoText
                variant="body"
                tone="muted"
                style={{ fontSize: 18, lineHeight: 20, fontWeight: "600" }}
              >
                ×
              </ZingoText>
            </Pressable>
          </View>
          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingHorizontal: spacing.lg,
              paddingBottom: spacing.lg,
              gap: spacing.sm,
            }}
          >
            {children}
          </ScrollView>
          {footer ? (
            <View
              style={{
                paddingHorizontal: spacing.lg,
                paddingTop: spacing.sm,
                gap: spacing.xs,
                borderTopWidth: StyleSheet.hairlineWidth,
                borderTopColor: colors.separator,
                backgroundColor: colors.surface,
              }}
            >
              {footer}
            </View>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function ZingoStickyFooter({
  children,
  hint,
}: {
  children: ReactNode;
  hint?: string;
}) {
  const { colors, spacing } = useZingoTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: colors.separator,
        paddingHorizontal: spacing.md,
        paddingTop: spacing.sm,
        paddingBottom: Math.max(insets.bottom, spacing.sm),
        gap: 6,
      }}
    >
      {hint ? (
        <ZingoText
          variant="caption"
          tone="muted"
          style={{ textAlign: "center" }}
        >
          {hint}
        </ZingoText>
      ) : null}
      {children}
    </View>
  );
}

export function ZingoNotice({
  children,
  tone = "danger",
}: {
  children: ReactNode;
  tone?: "danger" | "success" | "info";
}) {
  const { colors } = useZingoTheme();
  const palette = {
    danger: {
      background: colors.dangerBackground,
      border: colors.dangerBorder,
      foreground: colors.danger,
    },
    success: {
      background: colors.successBackground,
      border: colors.successBorder,
      foreground: colors.successForeground,
    },
    info: {
      background: colors.brand50,
      border: colors.brand200,
      foreground: colors.brand700,
    },
  }[tone];

  return (
    <View
      accessibilityRole="alert"
      style={{
        borderRadius: 14,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
        backgroundColor: palette.background,
        paddingHorizontal: 14,
        paddingVertical: 12,
      }}
    >
      <ZingoText
        variant="bodySmall"
        style={{ color: palette.foreground, lineHeight: 19 }}
      >
        {children}
      </ZingoText>
    </View>
  );
}

export function ZingoLoading() {
  const { colors } = useZingoTheme();
  return (
    <View style={styles.center}>
      <ActivityIndicator color={colors.brand700} />
    </View>
  );
}

export function ZingoLabelValue({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <View style={{ gap: 2, marginTop: 12 }}>
      <ZingoText variant="label" tone="muted">
        {label}
      </ZingoText>
      <ZingoText variant="body" tone="content">
        {value}
      </ZingoText>
    </View>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    flexGrow: 1,
  },
  card: {
    borderRadius: ZINGO_RADII.card,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: "#000000",
    shadowOpacity: 0.05,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 1,
  },
  groupedList: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  listRow: {
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 11,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  rowLeading: {
    width: 30,
    height: 30,
    alignItems: "center",
    justifyContent: "center",
  },
  rowTrailing: {
    alignItems: "flex-end",
    justifyContent: "center",
    maxWidth: "45%",
  },
  rowSeparator: {
    height: StyleSheet.hairlineWidth,
    marginRight: 0,
  },
  button: {
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  buttonShadow: {
    shadowColor: "#047857",
    shadowOpacity: 0.22,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  buttonPressed: {
    transform: [{ scale: 0.975 }],
    opacity: 0.94,
  },
  disabled: {
    opacity: 0.5,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});

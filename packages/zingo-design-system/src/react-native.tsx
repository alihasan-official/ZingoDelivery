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
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ImageSourcePropType,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";

import {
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

function buildTextStyle(variant: TypographyVariant): TextStyle {
  const spec = ZINGO_TYPOGRAPHY.scale[variant];
  const fontSize = spec.mobileSize;
  const style: TextStyle = {
    fontSize,
    lineHeight: Math.round(fontSize * spec.lineHeight),
    letterSpacing: emToPixels(spec.letterSpacing, fontSize),
    fontWeight: fontWeight(spec.fontWeight),
  };
  if ("textTransform" in spec && spec.textTransform === "uppercase") {
    style.textTransform = "uppercase";
  }
  if ("fontVariantNumeric" in spec && spec.fontVariantNumeric === "tabular-nums") {
    style.fontVariant = ["tabular-nums"];
  }
  return style;
}

type TextTone =
  | "content"
  | "muted"
  | "subtle"
  | "brand"
  | "onDark"
  | "onDarkMuted"
  | "roleAccent"
  | "danger"
  | "success";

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
}: {
  children: ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
}) {
  const { colors, spacing } = useZingoTheme();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.canvas }}
      contentContainerStyle={[
        styles.scrollContent,
        {
          padding: spacing.lg,
          gap: spacing.md,
          paddingBottom: spacing["3xl"],
        },
        contentContainerStyle,
      ]}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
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
        {
          backgroundColor: colors.surface,
          borderRadius: ZINGO_RADII.card,
          borderWidth: 1,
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

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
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
    { background: string; pressed: string; foreground: string; border: string }
  > = {
    primary: {
      background: colors.brand700,
      pressed: colors.brand800,
      foreground: colors.white,
      border: colors.brand700,
    },
    secondary: {
      background: colors.surface,
      pressed: colors.surface2,
      foreground: colors.content,
      border: colors.line,
    },
    ghost: {
      background: "transparent",
      pressed: colors.surface2,
      foreground: colors.muted,
      border: "transparent",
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
    md: { minHeight: 48, paddingHorizontal: spacing.lg },
    lg: { minHeight: 52, paddingHorizontal: spacing.xl },
  };

  const activePalette = palette[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: isDisabled }}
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
        },
        pressed && !isDisabled ? styles.buttonPressed : null,
        isDisabled ? styles.disabled : null,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={activePalette.foreground} />
      ) : null}
      <ZingoText
        variant="button"
        style={{ color: activePalette.foreground }}
      >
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
    <View style={{ gap: 6 }}>
      {label ? (
        <ZingoText variant="label" tone="muted">
          {label}
        </ZingoText>
      ) : null}
      <TextInput
        {...rest}
        accessibilityLabel={rest.accessibilityLabel ?? label}
        placeholderTextColor={colors.subtle}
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
            minHeight: 48,
            backgroundColor: colors.surface,
            borderRadius: ZINGO_RADII.input,
            borderWidth: focused ? 2 : 1,
            borderColor,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
            fontSize: 15,
            color: colors.content,
          },
          style,
        ]}
      />
      {error ? (
        <ZingoText variant="caption" tone="danger">
          {error}
        </ZingoText>
      ) : helper ? (
        <ZingoText variant="caption" tone="subtle">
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
        borderRadius: ZINGO_RADII.pill,
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: palette.background,
        paddingHorizontal: 10,
        paddingVertical: 4,
      }}
    >
      <ZingoText
        variant="eyebrow"
        style={{ color: palette.foreground, letterSpacing: 0.8 }}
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
        borderRadius: ZINGO_RADII.pill,
        borderWidth: 1,
        borderColor: onDark ? roleTheme.roleAccent : colors.line,
        backgroundColor: onDark ? "rgba(255,255,255,0.08)" : colors.surface,
        paddingHorizontal: 10,
        paddingVertical: 4,
      }}
    >
      <ZingoText
        variant="eyebrow"
        style={{
          color: onDark ? roleTheme.roleAccent : roleTheme.roleAccentOnLight,
          letterSpacing: 1.1,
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
    <Image
      source={logoSrc}
      accessibilityLabel="ZingoDelivery"
      resizeMode="contain"
      style={{ width: 94, height: 36 }}
    />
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
        borderRadius: ZINGO_RADII.card,
        padding: spacing.lg,
        gap: spacing.sm,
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
          style={{ width: 122, height: 48 }}
        />
        <ZingoRolePill />
      </View>
      <ZingoText variant="title2" tone="onDark">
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

export function ZingoNotice({
  children,
  tone = "danger",
}: {
  children: ReactNode;
  tone?: "danger" | "success" | "info";
}) {
  const { colors, spacing } = useZingoTheme();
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
        borderRadius: ZINGO_RADII.md,
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: palette.background,
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.sm,
      }}
    >
      <ZingoText variant="bodySmall" style={{ color: palette.foreground }}>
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
    <View style={{ gap: 2, marginTop: ZINGO_SPACING["2xs"] }}>
      <ZingoText variant="label" tone="subtle">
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
  button: {
    borderRadius: ZINGO_RADII.button,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  buttonPressed: {
    transform: [{ scale: 0.99 }],
  },
  disabled: {
    opacity: 0.55,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});

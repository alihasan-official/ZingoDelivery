import tokens from "../tokens.json";

export const ZINGO_TOKENS = tokens;

export type ZingoRoleName = "customer" | "rider" | "admin";

export const ZINGO_ROLES = ["customer", "rider", "admin"] as const;
export const ZINGO_ROLE_NAMES: readonly ZingoRoleName[] = ZINGO_ROLES;

export const ZINGO_BRAND = tokens.brand;
export const ZINGO_ASSETS = tokens.assets;
export const ZINGO_COLORS = tokens.colors;
export const ZINGO_TYPOGRAPHY = tokens.typography;
export const ZINGO_SPACING = tokens.spacing;
export const ZINGO_RADII = tokens.radii;
export const ZINGO_SHADOWS = tokens.shadows;
export const ZINGO_COMPONENTS = tokens.components;
export const ZINGO_ICONOGRAPHY = tokens.iconography;
export const ZINGO_ROLE_THEMES = tokens.roles;
export const ZINGO_ANDROID = tokens.android;
export const ZINGO_IOS = tokens.ios;
export const ZINGO_ACCESSIBILITY = tokens.accessibility;

export type ZingoCustomerTheme = (typeof tokens.roles)["customer"];
export type ZingoRiderTheme = (typeof tokens.roles)["rider"];
export type ZingoAdminTheme = (typeof tokens.roles)["admin"];
export type ZingoRoleTheme = ZingoCustomerTheme | ZingoRiderTheme | ZingoAdminTheme;

/** Flat light-theme colour map consumed by the React Native design system. */
export const ZINGO_MOBILE_COLORS = {
  brandForest: tokens.colors.brand.forest,
  brandAccent: tokens.colors.brand.accent,
  brand50: tokens.colors.brand["50"],
  brand100: tokens.colors.brand["100"],
  brand200: tokens.colors.brand["200"],
  brand300: tokens.colors.brand["300"],
  brand400: tokens.colors.brand["400"],
  brand500: tokens.colors.brand["500"],
  brand600: tokens.colors.brand["600"],
  brand700: tokens.colors.brand["700"],
  brand800: tokens.colors.brand["800"],
  brand900: tokens.colors.brand["900"],
  brand950: tokens.colors.brand["950"],
  // iOS-inspired grouped surfaces and labels, sourced from tokens.ios so the
  // mobile palette stays in sync with the single token source of truth.
  canvas: tokens.ios.systemColors.groupBackground,
  surface: tokens.ios.systemColors.background,
  surface2: tokens.ios.systemColors.secondaryBackground,
  line: tokens.ios.systemColors.separator,
  separator: tokens.ios.systemColors.separatorInactive,
  fill: tokens.ios.systemColors.fill,
  content: tokens.ios.systemColors.label,
  muted: tokens.ios.systemColors.labelSecondary,
  subtle: tokens.ios.systemColors.subtle,
  placeholder: tokens.ios.systemColors.placeholder,
  ink: tokens.ios.systemColors.ink,
  white: tokens.ios.systemColors.background,
  iosBlue: tokens.ios.systemColors.blue,
  iosGreen: tokens.ios.systemColors.green,
  iosOrange: tokens.ios.systemColors.orange,
  iosRed: tokens.ios.systemColors.red,
  danger: tokens.colors.status.danger.foreground,
  dangerBackground: tokens.colors.status.danger.background,
  dangerBorder: tokens.colors.status.danger.border,
  warningForeground: tokens.colors.status.warning.softForeground,
  warningBackground: tokens.colors.status.warning.softBackground,
  warningBorder: tokens.colors.status.warning.border,
  successForeground: tokens.colors.status.success.foreground,
  successBackground: tokens.colors.status.success.background,
  successBorder: tokens.colors.status.success.border,
} as const;

export const ZINGO_MOBILE_SPACING = {
  "2xs": tokens.spacing["2xs"],
  xs: tokens.spacing.xs,
  sm: tokens.spacing.sm,
  md: tokens.spacing.md,
  lg: tokens.spacing.lg,
  xl: tokens.spacing.xl,
  "2xl": tokens.spacing["2xl"],
  "3xl": tokens.spacing["3xl"],
  "4xl": tokens.spacing["4xl"],
} as const;

export function isZingoRole(value: unknown): value is ZingoRoleName {
  return (
    typeof value === "string" &&
    (ZINGO_ROLE_NAMES as readonly string[]).includes(value)
  );
}

export function getZingoRoleTheme(role: "customer"): ZingoCustomerTheme;
export function getZingoRoleTheme(role: "rider"): ZingoRiderTheme;
export function getZingoRoleTheme(role: "admin"): ZingoAdminTheme;
export function getZingoRoleTheme(role: ZingoRoleName): ZingoRoleTheme;
export function getZingoRoleTheme(role: ZingoRoleName): ZingoRoleTheme {
  const themes: Record<ZingoRoleName, ZingoRoleTheme> = {
    customer: tokens.roles.customer,
    rider: tokens.roles.rider,
    admin: tokens.roles.admin,
  };
  return themes[role];
}

/**
 * Builds CSS custom properties from the central token JSON. Kept as a helper so
 * tests and reports can verify the web stylesheet stays in sync with tokens.json.
 */
export function buildZingoCssVariables(): Record<string, string> {
  const light = tokens.colors.light;
  const dark = tokens.colors.dark;
  const brand = tokens.colors.brand;
  return {
    "--brand-forest": brand.forest,
    "--brand-accent": brand.accent,
    "--canvas": light.canvasRgb,
    "--surface": light.surfaceRgb,
    "--surface-2": light.surface2Rgb,
    "--line": light.lineRgb,
    "--content": light.contentRgb,
    "--muted": light.mutedRgb,
    "--subtle": light.subtleRgb,
    "--skeleton-shine": light.skeletonShineRgb,
    "--dark-background": dark.background,
    "--dark-foreground": dark.content,
    "--dark-canvas": dark.canvasRgb,
    "--dark-surface": dark.surfaceRgb,
    "--dark-surface-2": dark.surface2Rgb,
    "--dark-line": dark.lineRgb,
    "--dark-content": dark.contentRgb,
    "--dark-muted": dark.mutedRgb,
    "--dark-subtle": dark.subtleRgb,
    "--dark-skeleton-shine": dark.skeletonShineRgb,
  };
}

function channelToLinear(value: number): number {
  const normalized = value / 255;
  return normalized <= 0.03928
    ? normalized / 12.92
    : ((normalized + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const normalized = hex.replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    throw new Error(`Invalid hex colour: ${hex}`);
  }
  const red = parseInt(normalized.slice(0, 2), 16);
  const green = parseInt(normalized.slice(2, 4), 16);
  const blue = parseInt(normalized.slice(4, 6), 16);
  return (
    0.2126 * channelToLinear(red) +
    0.7152 * channelToLinear(green) +
    0.0722 * channelToLinear(blue)
  );
}

export function contrastRatio(foreground: string, background: string): number {
  const foregroundLuminance = relativeLuminance(foreground);
  const backgroundLuminance = relativeLuminance(background);
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

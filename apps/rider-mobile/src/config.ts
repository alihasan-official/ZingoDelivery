import { ZINGO_ROLE_THEMES } from "@zingo/design-system";

const ROLE_THEME = ZINGO_ROLE_THEMES.rider;

export const APP_IDENTITY = {
  brandName: "ZingoDelivery",
  appName: ROLE_THEME.appDisplayName,
  role: ROLE_THEME.key,
  roleLabel: ROLE_THEME.roleLabel,
  slug: ROLE_THEME.slug,
  androidPackage: ROLE_THEME.androidPackage,
  scheme: ROLE_THEME.deepLinkScheme,
} as const;

export const RIDER_DEFAULTS = {
  /** Matches the auto-dispatch pin spread ceiling (6 km) with a tighter default. */
  radiusKm: 3.5,
  maxRadiusKm: 15,
  minRadiusKm: 0.5,
  radiusOptions: [1, 2, 3.5, 5, 8, 12] as const,
  /** ZingoDelivery's COD holding limit shown in get_rider_my_orders().cash.limit. */
  cashLimitFallback: 5000,
  pollIntervalMs: 15000,
  locationPublishIntervalMs: 15000,
  locationMinDistanceMeters: 12,
  offerHighlightMs: 120000,
} as const;

const supportWhatsApp = (
  process.env.EXPO_PUBLIC_RIDER_SUPPORT_WHATSAPP ?? ""
).replace(/[^0-9]/g, "");

export const RIDER_SUPPORT_WHATSAPP_URL = supportWhatsApp
  ? `https://wa.me/${supportWhatsApp}?text=${encodeURIComponent(
      "Assalamu alaikum, I need help with a ZingoDelivery rider delivery.",
    )}`
  : null;

export function orderDeepLink(orderId: string): string {
  return `${APP_IDENTITY.scheme}://orders/${orderId}`;
}

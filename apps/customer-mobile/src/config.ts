import { getZingoRoleTheme } from "@zingo/design-system";

const ROLE_THEME = getZingoRoleTheme("customer");

export const APP_IDENTITY = {
  brandName: "ZingoDelivery",
  appName: ROLE_THEME.appDisplayName,
  role: ROLE_THEME.key,
  roleLabel: ROLE_THEME.roleLabel,
  slug: ROLE_THEME.slug,
  androidPackage: ROLE_THEME.androidPackage,
  scheme: ROLE_THEME.deepLinkScheme,
} as const;

export function orderDeepLink(orderId: string): string {
  return `${APP_IDENTITY.scheme}://orders/${orderId}`;
}

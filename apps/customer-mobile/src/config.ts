export const APP_IDENTITY = {
  appName: "DeliveryHobe Customer",
  slug: "deliveryhobe-customer",
  androidPackage: "com.deliveryhobe.customer",
  scheme: "dhcustomer",
} as const;

export function orderDeepLink(orderId: string): string {
  return `${APP_IDENTITY.scheme}://orders/${orderId}`;
}

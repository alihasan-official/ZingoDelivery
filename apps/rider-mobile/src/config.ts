export const APP_IDENTITY = {
  appName: "DeliveryHobe Rider",
  slug: "deliveryhobe-rider",
  androidPackage: "com.deliveryhobe.rider",
  scheme: "dhrider",
} as const;

export function orderDeepLink(orderId: string): string {
  return `${APP_IDENTITY.scheme}://orders/${orderId}`;
}

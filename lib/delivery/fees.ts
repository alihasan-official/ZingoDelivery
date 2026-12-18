export const PLATFORM_FEE = 5;

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function deliveryFeeForKm(km: number): number {
  const distanceKm = Number.isFinite(km) && km > 0 ? km : 0;
  if (distanceKm <= 3) {
    return 30;
  }
  return roundMoney(30 + 5 * (distanceKm - 3));
}

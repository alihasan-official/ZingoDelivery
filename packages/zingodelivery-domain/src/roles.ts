export const DH_ROLES = ["customer", "rider", "admin"] as const;

export type DhRole = (typeof DH_ROLES)[number];

export function isDhRole(value: unknown): value is DhRole {
  return typeof value === "string" && (DH_ROLES as readonly string[]).includes(value);
}

export function isAdminRole(role: DhRole | null | undefined): boolean {
  return role === "admin";
}

export function canAccessAdmin(role: DhRole | null | undefined): boolean {
  return isAdminRole(role);
}

export function canUseRiderApp(role: DhRole | null | undefined): boolean {
  return role === "rider";
}

export function canUseCustomerApp(role: DhRole | null | undefined): boolean {
  return role === "customer";
}

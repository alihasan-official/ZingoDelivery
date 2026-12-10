import type { UserRole } from "@/types/database";

export function homePathForRole(role: UserRole | null | undefined): string {
  switch (role) {
    case "admin":
      return "/admin";
    case "rider":
      return "/rider";
    default:
      return "/";
  }
}

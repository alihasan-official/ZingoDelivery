import type { Metadata } from "next";
import type { ReactNode } from "react";

import AdminShell from "@/components/admin/AdminShell";
import { requireAdmin } from "@/lib/auth/require-admin";

export const metadata: Metadata = {
  title: "Admin · ZingoDelivery",
  description: "Operations, catalog, and delivery control for ZingoDelivery.",
};

export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { profile, user } = await requireAdmin();
  const adminName = profile.full_name?.trim() || user.email || "Zingo admin";

  return <AdminShell adminName={adminName}>{children}</AdminShell>;
}

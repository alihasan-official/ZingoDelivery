import type { Metadata } from "next";
import type { ReactNode } from "react";

import SupportShell from "@/components/support/SupportShell";
import { requireSupport } from "@/lib/auth/require-support";

export const metadata: Metadata = {
  title: "Support desk · ZingoDelivery",
  description: "Resolve delivery exceptions, customer tickets and returns.",
};

export const dynamic = "force-dynamic";

export default async function SupportDeskLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { profile, user } = await requireSupport();
  const name = profile.full_name?.trim() || user.email || "Support agent";

  return <SupportShell agentName={name}>{children}</SupportShell>;
}

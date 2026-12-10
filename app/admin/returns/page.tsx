import { RotateCcw } from "lucide-react";
import type { Metadata } from "next";

import ModulePreview from "@/components/admin/ModulePreview";
import PageHeader from "@/components/admin/PageHeader";

export const metadata: Metadata = { title: "Returns · Zingo Admin" };

export default function AdminReturnsPage() {
  return (
    <div>
      <PageHeader
        eyebrow="Operations"
        title="Returns"
        description="Review customer return and cancellation requests."
      />
      <ModulePreview
        icon={RotateCcw}
        title="Returns desk is up next"
        description="This module is scheduled for the next build step. Existing cancellations are already recorded in the returns ledger."
      />
    </div>
  );
}

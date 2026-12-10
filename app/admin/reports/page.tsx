import { BarChart3 } from "lucide-react";
import type { Metadata } from "next";

import ModulePreview from "@/components/admin/ModulePreview";
import PageHeader from "@/components/admin/PageHeader";

export const metadata: Metadata = { title: "Reports · Zingo Admin" };

export default function AdminReportsPage() {
  return (
    <div>
      <PageHeader
        eyebrow="Insights"
        title="Reports"
        description="Sales, sourcing margin, and delivery performance."
      />
      <ModulePreview
        icon={BarChart3}
        title="Reports are up next"
        description="This module is scheduled for the next build step. Order, inventory, and COD data are already available for reporting."
      />
    </div>
  );
}

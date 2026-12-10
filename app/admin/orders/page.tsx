import { ClipboardList } from "lucide-react";
import type { Metadata } from "next";

import ModulePreview from "@/components/admin/ModulePreview";
import PageHeader from "@/components/admin/PageHeader";

export const metadata: Metadata = { title: "Orders · Zingo Admin" };

export default function AdminOrdersPage() {
  return (
    <div>
      <PageHeader
        eyebrow="Operations"
        title="Orders"
        description="Confirm, prepare, and dispatch cash-on-delivery orders."
      />
      <ModulePreview
        icon={ClipboardList}
        title="Order desk is up next"
        description="This module is scheduled for the next build step. Navigation, role checks, and database access are already wired."
      />
    </div>
  );
}

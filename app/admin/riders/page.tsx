import { Bike } from "lucide-react";
import type { Metadata } from "next";

import ModulePreview from "@/components/admin/ModulePreview";
import PageHeader from "@/components/admin/PageHeader";

export const metadata: Metadata = { title: "Riders & COD · Zingo Admin" };

export default function AdminRidersPage() {
  return (
    <div>
      <PageHeader
        eyebrow="Operations"
        title="Riders & COD"
        description="Assign deliveries and reconcile cash collected by riders."
      />
      <ModulePreview
        icon={Bike}
        title="Rider and cash desk is up next"
        description="This module is scheduled for the next build step. The COD ledger and rider profiles are already in the schema."
      />
    </div>
  );
}

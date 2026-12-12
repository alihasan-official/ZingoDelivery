import type { SupportTicketStatus } from "@/types/database";

export const SUPPORT_STATUS_LABEL: Record<SupportTicketStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  resolved: "Resolved",
  closed: "Closed",
};

export const SUPPORT_STATUS_BADGE: Record<SupportTicketStatus, string> = {
  open: "border-brand-200 bg-brand-50 text-brand-700",
  in_progress: "border-amber-200 bg-amber-50 text-amber-800",
  resolved: "border-emerald-200 bg-emerald-50 text-emerald-700",
  closed: "border-line bg-surface-2 text-muted",
};

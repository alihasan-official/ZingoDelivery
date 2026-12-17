import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { adminCard } from "@/lib/ui/admin";

export default function ModulePreview({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div
      className={`${adminCard} flex flex-col items-center justify-center gap-3 px-6 py-14 text-center`}
    >
      <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300">
        <Icon size={22} aria-hidden="true" />
      </span>
      <h2 className="text-base font-bold text-content">{title}</h2>
      <p className="max-w-md text-sm text-muted">{description}</p>
      {action}
    </div>
  );
}

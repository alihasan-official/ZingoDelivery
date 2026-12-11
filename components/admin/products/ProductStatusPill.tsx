import StatusPill, { type StatusTone } from "@/components/admin/StatusPill";
import type { ProductStatus } from "@/types/database";

const STATUS_MAP: Record<
  ProductStatus,
  { label: string; tone: StatusTone }
> = {
  draft: { label: "Draft", tone: "slate" },
  published: { label: "Published", tone: "emerald" },
  out_of_stock: { label: "Out of stock", tone: "amber" },
  unavailable: { label: "Unavailable", tone: "slate" },
  discontinued: { label: "Discontinued", tone: "red" },
};

const FALLBACK: { label: string; tone: StatusTone } = {
  label: "Unknown status",
  tone: "slate",
};

export default function ProductStatusPill({
  status,
}: {
  status: ProductStatus;
}) {
  const meta = STATUS_MAP[status] ?? FALLBACK;
  return <StatusPill tone={meta.tone}>{meta.label}</StatusPill>;
}

import StatusPill, { type StatusTone } from "@/components/admin/StatusPill";
import type { ProductStatus } from "@/types/database";

const STATUS_MAP: Record<ProductStatus, { label: string; tone: StatusTone }> = {
  draft: { label: "Draft", tone: "slate" },
  published: { label: "Published", tone: "emerald" },
  out_of_stock: { label: "Out of stock", tone: "amber" },
  unavailable: { label: "Unavailable", tone: "slate" },
  discontinued: { label: "Discontinued", tone: "red" },
};

export default function ProductStatusPill({
  status,
}: {
  status: ProductStatus;
}) {
  const { label, tone } = STATUS_MAP[status];
  return <StatusPill tone={tone}>{label}</StatusPill>;
}

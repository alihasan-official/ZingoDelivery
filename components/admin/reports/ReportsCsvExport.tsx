"use client";

import { Download } from "lucide-react";

import type { ReportCsvPayload } from "@/lib/reports/types";
import { adminButtonSecondary } from "@/lib/ui/admin";

function csvCell(value: string | number): string {
  return `"${String(value).replace(/"/g, '""')}"`;
}

function money(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return (Math.round(safe * 100) / 100).toFixed(2);
}

export default function ReportsCsvExport({
  payload,
}: {
  payload: ReportCsvPayload;
}) {
  function handleExport() {
    const generatedAt = new Date();
    const lines: (string | number)[][] = [
      ["ZingoDelivery v3.0 — Financial report"],
      ["Range", payload.rangeLabel],
      ["Window", payload.rangeDetail],
      ["Generated (UTC)", generatedAt.toISOString()],
      ["Delivered orders", payload.orderCount],
      [],
      ["Metric", "Amount (BDT)"],
      ...payload.metrics.map((metric) => [metric.label, money(metric.value)]),
      [],
      [
        "Sourcing",
        "Units",
        "Product revenue (BDT)",
        "Product COGS (BDT)",
        "Gross (BDT)",
      ],
      ...payload.sources.map((source) => [
        source.label,
        source.units,
        money(source.revenue),
        money(source.cogs),
        money(source.gross),
      ]),
    ];

    const csv =
      "\uFEFF" +
      lines.map((row) => row.map((cell) => csvCell(cell)).join(",")).join("\r\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `zingo-financial-report-${generatedAt
      .toISOString()
      .slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <button type="button" onClick={handleExport} className={adminButtonSecondary}>
      <Download size={15} aria-hidden="true" />
      Export CSV
    </button>
  );
}

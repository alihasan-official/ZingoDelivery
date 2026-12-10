export type ReportMetricRow = {
  label: string;
  value: number;
};

export type ReportSourceRow = {
  label: string;
  units: number;
  revenue: number;
  cogs: number;
  gross: number;
};

export type ReportCsvPayload = {
  rangeLabel: string;
  rangeDetail: string;
  orderCount: number;
  metrics: ReportMetricRow[];
  sources: ReportSourceRow[];
};

export type SourceBreakdown = {
  units: number;
  revenue: number;
  cogs: number;
};

export const EMPTY_SOURCE_BREAKDOWN: SourceBreakdown = {
  units: 0,
  revenue: 0,
  cogs: 0,
};

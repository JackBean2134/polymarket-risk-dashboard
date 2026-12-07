import type { PortfolioPosition, PortfolioRiskSummary, RiskRuleConfig } from "@/lib/types";

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Formats active risk alerts into a standard UTF-8 CSV (with BOM for Excel compatibility).
 */
export function formatRiskAlertsCsv(summary: PortfolioRiskSummary): string {
  const headers = [
    "Alert ID",
    "Severity",
    "Rule Code",
    "Market ID",
    "Market Question",
    "Title",
    "Observed Value",
    "Threshold Value",
    "Unit",
    "Recommended Action",
    "Detail",
    "Triggered At",
  ];

  const rows = summary.alerts.map((alert) =>
    [
      alert.id,
      alert.severity,
      alert.code,
      alert.marketId,
      alert.marketQuestion,
      alert.title,
      alert.observedValue,
      alert.thresholdValue,
      alert.unit,
      alert.recommendedAction,
      alert.detail,
      alert.triggeredAt,
    ]
      .map(escapeCsvCell)
      .join(",")
  );

  // Prefix UTF-8 BOM so Chinese characters render properly when opened in Excel
  return `\uFEFF${[headers.map(escapeCsvCell).join(","), ...rows].join("\n")}`;
}

/**
 * Formats a structured JSON audit snapshot containing portfolio summary, positions, rules, and alerts.
 */
export function formatRiskReportJson(params: {
  summary: PortfolioRiskSummary;
  positions: PortfolioPosition[];
  rules: RiskRuleConfig;
  sourceMode: string;
  exportedAt?: string;
}): string {
  const payload = {
    exportedAt: params.exportedAt ?? new Date().toISOString(),
    sourceMode: params.sourceMode,
    portfolio: {
      totalEquityUsd: params.summary.totalEquityUsd,
      cashReserveUsd: params.summary.cashReserveUsd,
      totalExposureUsd: params.summary.totalExposureUsd,
      totalUnrealizedPnlUsd: params.summary.totalUnrealizedPnlUsd,
      riskScore: params.summary.riskScore,
      circuitBreakerTripped: params.summary.circuitBreakerTripped,
      circuitBreakerReason: params.summary.circuitBreakerReason,
      criticalCount: params.summary.criticalCount,
      warningCount: params.summary.warningCount,
    },
    rules: params.rules,
    positions: params.positions,
    alerts: params.summary.alerts,
  };

  return JSON.stringify(payload, null, 2);
}

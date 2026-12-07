import { describe, expect, it } from "vitest";
import { DEFAULT_RISK_RULES } from "@/lib/polymarket/fixtures";
import { formatRiskAlertsCsv, formatRiskReportJson } from "@/lib/risk/export";
import type { PortfolioPosition, PortfolioRiskSummary } from "@/lib/types";

const sampleSummary: PortfolioRiskSummary = {
  totalEquityUsd: 10000,
  cashReserveUsd: 6000,
  totalExposureUsd: 4000,
  totalUnrealizedPnlUsd: -450,
  riskScore: 76,
  circuitBreakerTripped: true,
  circuitBreakerReason: "组合风险分 76/100 已触及熔断阈值",
  criticalCount: 2,
  warningCount: 1,
  alerts: [
    {
      id: "sl-1",
      marketId: "pm-fed",
      marketQuestion: 'Will Fed cut rates, "FOMC" edition?',
      code: "STOP_LOSS_TRIGGERED",
      severity: "CRITICAL",
      title: "触发自动止损回撤线",
      detail: "浮亏 -22.5%",
      observedValue: 22.5,
      thresholdValue: 15,
      unit: "%",
      recommendedAction: "STOP_LOSS_EXIT",
      triggeredAt: "2026-12-06T09:00:00.000Z",
    },
  ],
};

const samplePositions: PortfolioPosition[] = [
  {
    id: "pos-1",
    marketId: "pm-fed",
    question: 'Will Fed cut rates, "FOMC" edition?',
    side: "YES",
    shares: 4000,
    avgEntryPrice: 0.6,
    currentPrice: 0.45,
    notionalUsd: 1800,
    unrealizedPnlUsd: -600,
    unrealizedPnlPct: -25,
  },
];

describe("formatRiskAlertsCsv", () => {
  it("escapes commas and double quotes properly and includes UTF-8 BOM", () => {
    const csv = formatRiskAlertsCsv(sampleSummary);
    expect(csv.startsWith("\uFEFFAlert ID,Severity")).toBe(true);
    expect(csv).toContain('"Will Fed cut rates, ""FOMC"" edition?"');
    expect(csv).toContain("STOP_LOSS_TRIGGERED");
  });

  it("returns header-only CSV when there are no alerts", () => {
    const emptyCsv = formatRiskAlertsCsv({
      ...sampleSummary,
      alerts: [],
      criticalCount: 0,
      warningCount: 0,
    });
    const lines = emptyCsv.trim().split("\n");
    expect(lines).toHaveLength(1);
  });
});

describe("formatRiskReportJson", () => {
  it("produces valid JSON snapshot with portfolio, rules, positions, and alerts", () => {
    const jsonText = formatRiskReportJson({
      summary: sampleSummary,
      positions: samplePositions,
      rules: DEFAULT_RISK_RULES,
      sourceMode: "stress_test",
      exportedAt: "2026-12-06T09:05:00.000Z",
    });

    const parsed = JSON.parse(jsonText) as {
      exportedAt: string;
      sourceMode: string;
      portfolio: { riskScore: number; circuitBreakerTripped: boolean };
      alerts: unknown[];
      positions: unknown[];
    };

    expect(parsed.exportedAt).toBe("2026-12-06T09:05:00.000Z");
    expect(parsed.sourceMode).toBe("stress_test");
    expect(parsed.portfolio.riskScore).toBe(76);
    expect(parsed.portfolio.circuitBreakerTripped).toBe(true);
    expect(parsed.alerts).toHaveLength(1);
    expect(parsed.positions).toHaveLength(1);
  });
});

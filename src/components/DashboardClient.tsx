"use client";

import {
  Activity,
  Flame,
  RefreshCw,
  Shield,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AddPositionModal } from "@/components/AddPositionModal";
import { MarketCharts } from "@/components/MarketCharts";
import { MarketWatchlist } from "@/components/MarketWatchlist";
import { OrderBookLadder } from "@/components/OrderBookLadder";
import { PortfolioTable } from "@/components/PortfolioTable";
import { RiskControlPanel } from "@/components/RiskControlPanel";
import {
  buildInitialPositions,
  DEFAULT_RISK_RULES,
  DEMO_CASH_RESERVE_USD,
} from "@/lib/polymarket/fixtures";
import { evaluatePortfolioRisk, markPositionsToMarket } from "@/lib/risk/engine";
import { formatRiskAlertsCsv, formatRiskReportJson } from "@/lib/risk/export";
import type {
  DataSourceMode,
  MarketAnalytics,
  MarketSummary,
  OutcomeSide,
  PortfolioPosition,
  RiskRuleConfig,
} from "@/lib/types";

interface DashboardClientProps {
  initialMarkets: MarketSummary[];
  initialAnalytics: Record<string, MarketAnalytics>;
  initialSourceMode: DataSourceMode;
  initialFetchedAt: string;
}

export function DashboardClient({
  initialMarkets,
  initialAnalytics,
  initialSourceMode,
  initialFetchedAt,
}: DashboardClientProps) {
  const [markets, setMarkets] = useState<MarketSummary[]>(initialMarkets);
  const [analyticsMap, setAnalyticsMap] =
    useState<Record<string, MarketAnalytics>>(initialAnalytics);
  const [selectedMarketId, setSelectedMarketId] = useState<string>(
    initialMarkets[0]?.id ?? ""
  );
  const [sourceMode, setSourceMode] = useState<DataSourceMode>(initialSourceMode);
  const [fetchedAt, setFetchedAt] = useState<string>(initialFetchedAt);

  const [stressTestMode, setStressTestMode] = useState<boolean>(false);
  const [pollIntervalSec, setPollIntervalSec] = useState<number>(0);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [chartLoading, setChartLoading] = useState<boolean>(false);

  const [rules, setRules] = useState<RiskRuleConfig>(DEFAULT_RISK_RULES);
  const [cashReserveUsd, setCashReserveUsd] = useState<number>(DEMO_CASH_RESERVE_USD);
  const [rawPositions, setRawPositions] = useState<PortfolioPosition[]>(() =>
    buildInitialPositions(initialMarkets)
  );
  const [addModalOpen, setAddModalOpen] = useState<boolean>(false);
  const [actionToast, setActionToast] = useState<string | null>(null);

  const marketMap = useMemo(() => new Map(markets.map((m) => [m.id, m])), [markets]);

  const markedPositions = useMemo(
    () => markPositionsToMarket(rawPositions, marketMap),
    [rawPositions, marketMap]
  );

  const riskSummary = useMemo(
    () =>
      evaluatePortfolioRisk({
        markets,
        analyticsByMarketId: analyticsMap,
        positions: markedPositions,
        cashReserveUsd,
        rules,
      }),
    [markets, analyticsMap, markedPositions, cashReserveUsd, rules]
  );

  const selectedAnalytics = analyticsMap[selectedMarketId] ?? null;
  const selectedPosition = markedPositions.find((p) => p.marketId === selectedMarketId);

  const showToast = useCallback((msg: string) => {
    setActionToast(msg);
    setTimeout(() => {
      setActionToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const loadMarkets = useCallback(
    async (opts: { stress: boolean; forceRefresh?: boolean }) => {
      setRefreshing(true);
      try {
        const params = new URLSearchParams();
        if (opts.stress) params.set("stress", "1");
        if (opts.forceRefresh) params.set("refresh", "1");
        const res = await fetch(`/api/markets?${params.toString()}`, { cache: "no-store" });
        if (!res.ok) throw new Error("Failed to fetch markets");
        const payload = (await res.json()) as {
          markets: MarketSummary[];
          initialAnalytics: Record<string, MarketAnalytics>;
          sourceMode: DataSourceMode;
          fetchedAt: string;
        };

        setMarkets(payload.markets);
        setAnalyticsMap((prev) => ({
          ...(opts.stress ? {} : prev),
          ...payload.initialAnalytics,
        }));
        setSourceMode(payload.sourceMode);
        setFetchedAt(payload.fetchedAt);

        if (opts.stress) {
          // Align demo positions with stress-test market IDs & higher entry prices to demonstrate stop-loss
          const stressPositions = buildInitialPositions(payload.markets).map((p, i) =>
            i === 0
              ? { ...p, avgEntryPrice: 0.62, shares: 4800 }
              : p
          );
          setRawPositions(stressPositions);
        } else if (!payload.markets.some((m) => m.id === selectedMarketId)) {
          setSelectedMarketId(payload.markets[0]?.id ?? "");
        }
      } finally {
        setRefreshing(false);
      }
    },
    [selectedMarketId]
  );

  const handleSelectMarket = useCallback(
    async (marketId: string) => {
      setSelectedMarketId(marketId);
      if (analyticsMap[marketId] && !stressTestMode) return;

      setChartLoading(true);
      try {
        const params = new URLSearchParams();
        if (stressTestMode) params.set("stress", "1");
        const res = await fetch(
          `/api/markets/${encodeURIComponent(marketId)}/analytics?${params.toString()}`,
          { cache: "no-store" }
        );
        if (res.ok) {
          const data = (await res.json()) as MarketAnalytics;
          setAnalyticsMap((prev) => ({ ...prev, [marketId]: data }));
        }
      } finally {
        setChartLoading(false);
      }
    },
    [analyticsMap, stressTestMode]
  );

  const handleToggleStressTest = async () => {
    const nextStress = !stressTestMode;
    setStressTestMode(nextStress);
    await loadMarkets({ stress: nextStress, forceRefresh: true });
    if (!nextStress) {
      showToast("已切回实时 / 常规行情模式");
    } else {
      showToast("已注入极端暴跌压力场景：止损线与组合熔断已激活");
    }
  };

  useEffect(() => {
    if (pollIntervalSec <= 0) return;
    const timer = setInterval(() => {
      void loadMarkets({ stress: stressTestMode, forceRefresh: true });
    }, pollIntervalSec * 1000);
    return () => clearInterval(timer);
  }, [pollIntervalSec, stressTestMode, loadMarkets]);

  const handleReducePosition = (positionId: string, ratio: number) => {
    setRawPositions((prev) => {
      const target = prev.find((p) => p.id === positionId);
      if (!target) return prev;
      const marked = markedPositions.find((p) => p.id === positionId) ?? target;
      const sellShares = Math.round(target.shares * ratio);
      const proceeds = Number((sellShares * marked.currentPrice).toFixed(2));
      setCashReserveUsd((c) => Number((c + proceeds).toFixed(2)));
      showToast(`已减仓 ${sellShares} 份，回笼资金 $${proceeds.toFixed(2)}`);

      if (ratio >= 1 || target.shares - sellShares <= 0) {
        return prev.filter((p) => p.id !== positionId);
      }
      return prev.map((p) =>
        p.id === positionId ? { ...p, shares: p.shares - sellShares } : p
      );
    });
  };

  const handleQuickMitigateAlert = (
    marketId: string,
    action: "REDUCE_POSITION" | "STOP_LOSS_EXIT"
  ) => {
    const target = markedPositions.find((p) => p.marketId === marketId);
    if (!target) {
      showToast("该市场当前无持仓需要平仓");
      return;
    }
    handleReducePosition(target.id, action === "STOP_LOSS_EXIT" ? 1 : 0.5);
  };

  const handleAddCustomPosition = (params: {
    marketId: string;
    side: OutcomeSide;
    shares: number;
    avgEntryPrice: number;
  }) => {
    const market = marketMap.get(params.marketId);
    if (!market) return;
    const currentPrice = params.side === "YES" ? market.yesPrice : market.noPrice;

    setRawPositions((prev) => {
      const existing = prev.find(
        (p) => p.marketId === params.marketId && p.side === params.side
      );
      if (existing) {
        const totalShares = existing.shares + params.shares;
        const blendedEntry =
          (existing.shares * existing.avgEntryPrice + params.shares * params.avgEntryPrice) /
          totalShares;
        return prev.map((p) =>
          p.id === existing.id
            ? { ...p, shares: totalShares, avgEntryPrice: Number(blendedEntry.toFixed(4)) }
            : p
        );
      }

      const notionalUsd = Number((params.shares * currentPrice).toFixed(2));
      const costBasis = params.shares * params.avgEntryPrice;
      const unrealizedPnlUsd = Number((notionalUsd - costBasis).toFixed(2));
      const unrealizedPnlPct =
        costBasis > 0 ? Number(((unrealizedPnlUsd / costBasis) * 100).toFixed(2)) : 0;

      return [
        ...prev,
        {
          id: `pos-${params.marketId}-${params.side}-${Date.now()}`,
          marketId: params.marketId,
          question: market.question,
          side: params.side,
          shares: params.shares,
          avgEntryPrice: params.avgEntryPrice,
          currentPrice,
          notionalUsd,
          unrealizedPnlUsd,
          unrealizedPnlPct,
        },
      ];
    });
    showToast(`已添加自定义模拟持仓：${params.shares} 份 ${params.side}`);
  };

  const handleExportReport = (format: "csv" | "json") => {
    const content =
      format === "csv"
        ? formatRiskAlertsCsv(riskSummary)
        : formatRiskReportJson({
            summary: riskSummary,
            positions: markedPositions,
            rules,
            sourceMode,
          });
    const mime =
      format === "csv" ? "text/csv;charset=utf-8;" : "application/json;charset=utf-8;";
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    link.href = url;
    link.download = `polymarket-risk-audit-${stamp}.${format}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast(`已导出风控审计报告 (${format.toUpperCase()})`);
  };

  const handleExecuteSimulatedOrder = (params: {
    marketId: string;
    question: string;
    side: OutcomeSide;
    action: "BUY" | "SELL";
    orderSizeUsd: number;
    fillPrice: number;
  }) => {
    const shares = Math.max(1, Math.round(params.orderSizeUsd / Math.max(0.01, params.fillPrice)));

    if (params.action === "BUY") {
      if (params.orderSizeUsd > cashReserveUsd) {
        showToast("可用现金不足，无法完成模拟建仓");
        return;
      }
      setCashReserveUsd((c) => Number((c - params.orderSizeUsd).toFixed(2)));
      setRawPositions((prev) => {
        const existing = prev.find(
          (p) => p.marketId === params.marketId && p.side === params.side
        );
        if (!existing) {
          return [
            ...prev,
            {
              id: `pos-${params.marketId}-${params.side}`,
              marketId: params.marketId,
              question: params.question,
              side: params.side,
              shares,
              avgEntryPrice: params.fillPrice,
              currentPrice: params.fillPrice,
              notionalUsd: params.orderSizeUsd,
              unrealizedPnlUsd: 0,
              unrealizedPnlPct: 0,
            },
          ];
        }
        const totalShares = existing.shares + shares;
        const blendedEntry =
          (existing.shares * existing.avgEntryPrice + shares * params.fillPrice) / totalShares;
        return prev.map((p) =>
          p.id === existing.id
            ? { ...p, shares: totalShares, avgEntryPrice: Number(blendedEntry.toFixed(4)) }
            : p
        );
      });
      showToast(`模拟买入成功：+${shares} 份 ${params.side} @ ${(params.fillPrice * 100).toFixed(1)}¢`);
    } else {
      const existing = rawPositions.find(
        (p) => p.marketId === params.marketId && p.side === params.side
      );
      if (!existing) {
        showToast("当前未持有该方向仓位，无法模拟卖出");
        return;
      }
      const ratio = Math.min(1, shares / existing.shares);
      handleReducePosition(existing.id, ratio);
    }
  };

  const sourceBadge =
    sourceMode === "live"
      ? { label: "Live Polymarket API", cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" }
      : sourceMode === "stress_test"
        ? { label: "压力测试场景 (Stress Test)", cls: "bg-rose-500/15 text-rose-300 border-rose-500/30" }
        : { label: "离线演示数据 (Fallback)", cls: "bg-amber-500/15 text-amber-300 border-amber-500/30" };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Navbar */}
      <header className="border-b border-slate-800/90 bg-[#0a101d]/95 backdrop-blur sticky top-0 z-20">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5 text-cyan-400" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base font-bold text-slate-100">
                  Polymarket 交易监控与自动风控终端
                </h1>
                <span className={`px-2 py-0.5 rounded-full text-[11px] border ${sourceBadge.cls}`}>
                  {sourceBadge.label}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                实时 CLOB 盘口流动性透视 · 自动风控熔断 · Pre-Trade 滑点拦截 · 数据更新于{" "}
                {new Date(fetchedAt).toLocaleTimeString("zh-CN")}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs w-full sm:w-auto">
            <button
              type="button"
              onClick={handleToggleStressTest}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-medium transition-colors ${
                stressTestMode
                  ? "bg-rose-500/20 border-rose-500/50 text-rose-300"
                  : "bg-slate-900 border-slate-700 text-slate-300 hover:border-rose-500/40"
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              {stressTestMode ? "退出压力测试" : "模拟极端行情压力测试"}
            </button>

            <select
              value={pollIntervalSec}
              onChange={(e) => setPollIntervalSec(Number(e.target.value))}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 w-full sm:w-auto"
            >
              <option value={0}>自动轮询: 关闭</option>
              <option value={15}>自动轮询: 15s</option>
              <option value={30}>自动轮询: 30s</option>
            </select>

            <button
              type="button"
              onClick={() => void loadMarkets({ stress: stressTestMode, forceRefresh: true })}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 font-medium"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
              刷新行情
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-[1440px] w-full mx-auto px-3 sm:px-4 py-5 flex flex-col gap-5">
        {actionToast && (
          <div className="rounded-lg border border-cyan-500/40 bg-cyan-950/50 px-4 py-2.5 text-xs text-cyan-200">
            {actionToast}
          </div>
        )}

        {/* KPI Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <KpiCard
            icon={<Wallet className="w-4 h-4 text-cyan-400" />}
            label="组合总净值 (Equity)"
            value={`$${riskSummary.totalEquityUsd.toLocaleString("en-US", { minimumFractionDigits: 2 })}`}
            sub={`可用现金 $${riskSummary.cashReserveUsd.toFixed(0)} · 持仓敞口 $${riskSummary.totalExposureUsd.toFixed(0)}`}
          />
          <KpiCard
            icon={<TrendingUp className="w-4 h-4 text-emerald-400" />}
            label="未实现总盈亏 (Unrealized PnL)"
            value={`${riskSummary.totalUnrealizedPnlUsd >= 0 ? "+" : ""}$${riskSummary.totalUnrealizedPnlUsd.toFixed(2)}`}
            valueClass={
              riskSummary.totalUnrealizedPnlUsd >= 0 ? "text-emerald-400" : "text-rose-400"
            }
            sub={`当前持仓数量 ${markedPositions.length} 个市场`}
          />
          <KpiCard
            icon={<Activity className="w-4 h-4 text-amber-400" />}
            label="活跃风控告警"
            value={`${riskSummary.criticalCount} 严重 / ${riskSummary.warningCount} 警告`}
            valueClass={riskSummary.criticalCount > 0 ? "text-rose-400" : "text-slate-100"}
            sub="覆盖敞口、Spread、深度、波动与止损规则"
          />
          <KpiCard
            icon={<Shield className="w-4 h-4 text-violet-400" />}
            label="熔断状态与风险评分"
            value={
              riskSummary.circuitBreakerTripped
                ? `已熔断 (${riskSummary.riskScore}/100)`
                : `正常 (${riskSummary.riskScore}/100)`
            }
            valueClass={
              riskSummary.circuitBreakerTripped ? "text-rose-400" : "text-emerald-400"
            }
            sub={`熔断阈值 ≥ ${rules.circuitBreakerScoreThreshold} 分`}
          />
        </section>

        {/* Main 2-Column Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-8 flex flex-col gap-4">
            <MarketCharts
              analytics={selectedAnalytics}
              position={selectedPosition}
              rules={rules}
              loading={chartLoading}
            />
            <OrderBookLadder analytics={selectedAnalytics} loading={chartLoading} />
            <MarketWatchlist
              markets={markets}
              selectedMarketId={selectedMarketId}
              alerts={riskSummary.alerts}
              onSelectMarket={(id) => void handleSelectMarket(id)}
            />
            <PortfolioTable
              positions={markedPositions}
              totalEquityUsd={riskSummary.totalEquityUsd}
              onSelectMarket={(id) => void handleSelectMarket(id)}
              onReducePosition={handleReducePosition}
              onOpenAddModal={() => setAddModalOpen(true)}
            />
          </div>

          <div className="lg:col-span-4 lg:sticky lg:top-[76px]">
            <RiskControlPanel
              riskSummary={riskSummary}
              rules={rules}
              selectedAnalytics={selectedAnalytics}
              positions={markedPositions}
              onUpdateRules={setRules}
              onResetRules={() => setRules(DEFAULT_RISK_RULES)}
              onExecuteSimulatedOrder={handleExecuteSimulatedOrder}
              onQuickMitigateAlert={handleQuickMitigateAlert}
              onExportReport={handleExportReport}
            />
          </div>
        </div>
      </main>

      <AddPositionModal
        open={addModalOpen}
        markets={markets}
        defaultMarketId={selectedMarketId}
        onClose={() => setAddModalOpen(false)}
        onAddPosition={handleAddCustomPosition}
      />
    </div>
  );
}

function KpiCard({
  icon,
  label,
  value,
  sub,
  valueClass = "text-slate-100",
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
  valueClass?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-800/80 bg-[#0d1424] p-4 flex flex-col gap-1.5">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>{label}</span>
        {icon}
      </div>
      <div className={`text-xl font-bold font-mono ${valueClass}`}>{value}</div>
      <div className="text-[11px] text-slate-500">{sub}</div>
    </div>
  );
}

"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Zap,
} from "lucide-react";
import { useMemo, useState } from "react";
import { checkPreTradeOrder } from "@/lib/risk/engine";
import type {
  MarketAnalytics,
  OutcomeSide,
  PortfolioPosition,
  PortfolioRiskSummary,
  RiskRuleConfig,
} from "@/lib/types";

interface RiskControlPanelProps {
  riskSummary: PortfolioRiskSummary;
  rules: RiskRuleConfig;
  selectedAnalytics: MarketAnalytics | null;
  positions: PortfolioPosition[];
  onUpdateRules: (next: RiskRuleConfig) => void;
  onResetRules: () => void;
  onExecuteSimulatedOrder: (params: {
    marketId: string;
    question: string;
    side: OutcomeSide;
    action: "BUY" | "SELL";
    orderSizeUsd: number;
    fillPrice: number;
  }) => void;
  onQuickMitigateAlert: (marketId: string, action: "REDUCE_POSITION" | "STOP_LOSS_EXIT") => void;
  onExportReport: (format: "csv" | "json") => void;
}

export function RiskControlPanel({
  riskSummary,
  rules,
  selectedAnalytics,
  positions,
  onUpdateRules,
  onResetRules,
  onExecuteSimulatedOrder,
  onQuickMitigateAlert,
  onExportReport,
}: RiskControlPanelProps) {
  const [activeTab, setActiveTab] = useState<"alerts" | "pretrade" | "rules">("alerts");
  const [orderSide, setOrderSide] = useState<OutcomeSide>("YES");
  const [orderAction, setOrderAction] = useState<"BUY" | "SELL">("BUY");
  const [orderSizeUsd, setOrderSizeUsd] = useState<number>(600);

  const preTradeResult = useMemo(() => {
    if (!selectedAnalytics) return null;
    return checkPreTradeOrder({
      market: selectedAnalytics.market,
      orderBook: selectedAnalytics.orderBook,
      side: orderSide,
      action: orderAction,
      orderSizeUsd,
      currentPositions: positions,
      totalEquityUsd: riskSummary.totalEquityUsd,
      rules,
      circuitBreakerTripped: riskSummary.circuitBreakerTripped,
    });
  }, [
    selectedAnalytics,
    orderSide,
    orderAction,
    orderSizeUsd,
    positions,
    riskSummary.totalEquityUsd,
    riskSummary.circuitBreakerTripped,
    rules,
  ]);

  return (
    <aside className="rounded-xl border border-slate-800/80 bg-[#0d1424] p-4 flex flex-col gap-4">
      {/* Circuit Breaker Banner */}
      <div
        className={`rounded-lg p-3 border ${
          riskSummary.circuitBreakerTripped
            ? "bg-rose-950/40 border-rose-500/40"
            : "bg-emerald-950/30 border-emerald-500/30"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {riskSummary.circuitBreakerTripped ? (
              <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0" />
            ) : (
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
            )}
            <div>
              <div className="text-xs font-semibold text-slate-100">
                {riskSummary.circuitBreakerTripped
                  ? "自动风控熔断已触发"
                  : "自动风控守护中 · 正常放行"}
              </div>
              <div className="text-[11px] text-slate-400">
                综合风险评分：{riskSummary.riskScore} / 100（熔断线 {rules.circuitBreakerScoreThreshold}）
              </div>
            </div>
          </div>
          <span
            className={`text-sm font-mono font-bold ${
              riskSummary.riskScore >= rules.circuitBreakerScoreThreshold
                ? "text-rose-400"
                : riskSummary.riskScore >= 40
                  ? "text-amber-400"
                  : "text-emerald-400"
            }`}
          >
            {riskSummary.riskScore}
          </span>
        </div>
        {riskSummary.circuitBreakerReason && (
          <p className="mt-2 text-[11px] text-rose-300 leading-relaxed">
            {riskSummary.circuitBreakerReason}
          </p>
        )}
      </div>

      {/* Export Audit Report Bar */}
      <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-900/70 border border-slate-800 px-3 py-2 text-[11px]">
        <span className="text-slate-400">风控审计快照导出</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onExportReport("csv")}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
          >
            <Download className="w-3 h-3 text-cyan-400" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => onExportReport("json")}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
          >
            <Download className="w-3 h-3 text-cyan-400" />
            JSON
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-900 p-1 text-xs">
        <button
          type="button"
          onClick={() => setActiveTab("alerts")}
          className={`py-1.5 rounded-md font-medium transition-colors ${
            activeTab === "alerts"
              ? "bg-slate-800 text-cyan-300"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          告警 ({riskSummary.alerts.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("pretrade")}
          className={`py-1.5 rounded-md font-medium transition-colors ${
            activeTab === "pretrade"
              ? "bg-slate-800 text-cyan-300"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          下单拦截校验
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("rules")}
          className={`py-1.5 rounded-md font-medium transition-colors ${
            activeTab === "rules"
              ? "bg-slate-800 text-cyan-300"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          风控阈值
        </button>
      </div>

      {/* Tab 1: Live Alerts */}
      {activeTab === "alerts" && (
        <div className="flex flex-col gap-2.5 max-h-[470px] overflow-y-auto pr-1">
          {riskSummary.alerts.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
              <CheckCircle2 className="w-7 h-7 text-emerald-400/80" />
              <span>当前所有监控市场与持仓均满足风控规则</span>
            </div>
          ) : (
            riskSummary.alerts.map((alert) => (
              <div
                key={alert.id}
                className={`rounded-lg border p-3 text-xs flex flex-col gap-1.5 ${
                  alert.severity === "CRITICAL"
                    ? "border-rose-500/35 bg-rose-950/25"
                    : "border-amber-500/35 bg-amber-950/20"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1 font-semibold ${
                      alert.severity === "CRITICAL" ? "text-rose-400" : "text-amber-400"
                    }`}
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {alert.title}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">{alert.code}</span>
                </div>
                <p className="text-[11px] text-slate-300 line-clamp-1">{alert.marketQuestion}</p>
                <p className="text-[11px] text-slate-400 leading-relaxed">{alert.detail}</p>
                <div className="flex items-center justify-between pt-1">
                  <span className="font-mono text-[11px] text-slate-300">
                    观测 {alert.observedValue}
                    {alert.unit} / 阈值 {alert.thresholdValue}
                    {alert.unit}
                  </span>
                  {(alert.recommendedAction === "REDUCE_POSITION" ||
                    alert.recommendedAction === "STOP_LOSS_EXIT") && (
                    <button
                      type="button"
                      onClick={() =>
                        onQuickMitigateAlert(
                          alert.marketId,
                          alert.recommendedAction as "REDUCE_POSITION" | "STOP_LOSS_EXIT"
                        )
                      }
                      className="px-2 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 text-[11px] font-medium"
                    >
                      {alert.recommendedAction === "STOP_LOSS_EXIT"
                        ? "执行自动止损"
                        : "执行减仓 50%"}
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab 2: Pre-Trade Risk Guard */}
      {activeTab === "pretrade" && (
        <div className="flex flex-col gap-3 text-xs">
          <div className="rounded-lg bg-slate-900/80 border border-slate-800 p-3">
            <div className="text-[11px] text-slate-400 mb-1">当前校验目标市场</div>
            <div className="font-medium text-slate-200 line-clamp-2">
              {selectedAnalytics?.market.question ?? "未选择市场"}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">交易方向</label>
              <div className="grid grid-cols-2 gap-1 bg-slate-900 p-1 rounded-lg">
                {(["BUY", "SELL"] as const).map((act) => (
                  <button
                    key={act}
                    type="button"
                    onClick={() => setOrderAction(act)}
                    className={`py-1 rounded font-medium ${
                      orderAction === act
                        ? act === "BUY"
                          ? "bg-emerald-600/30 text-emerald-300 border border-emerald-500/40"
                          : "bg-rose-600/30 text-rose-300 border border-rose-500/40"
                        : "text-slate-400"
                    }`}
                  >
                    {act === "BUY" ? "买入开仓" : "卖出平仓"}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">预测结果</label>
              <div className="grid grid-cols-2 gap-1 bg-slate-900 p-1 rounded-lg">
                {(["YES", "NO"] as const).map((side) => (
                  <button
                    key={side}
                    type="button"
                    onClick={() => setOrderSide(side)}
                    className={`py-1 rounded font-medium ${
                      orderSide === side
                        ? "bg-cyan-600/30 text-cyan-300 border border-cyan-500/40"
                        : "text-slate-400"
                    }`}
                  >
                    {side}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              模拟委托金额 (USD)
            </label>
            <input
              type="number"
              min={50}
              step={100}
              value={orderSizeUsd}
              onChange={(e) => setOrderSizeUsd(Math.max(0, Number(e.target.value)))}
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 font-mono focus:outline-none focus:border-cyan-500"
            />
          </div>

          {preTradeResult && selectedAnalytics && (
            <div
              className={`rounded-lg border p-3 flex flex-col gap-2 ${
                preTradeResult.allowed
                  ? "border-emerald-500/35 bg-emerald-950/20"
                  : "border-rose-500/40 bg-rose-950/25"
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`font-semibold flex items-center gap-1.5 ${
                    preTradeResult.allowed ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  <Zap className="w-4 h-4" />
                  {preTradeResult.allowed ? "风控校验通过 · 允许执行" : "风控规则拦截 · 拒绝下单"}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-[11px] pt-1 border-t border-slate-800/70">
                <div>
                  <div className="text-slate-400">预估成交价</div>
                  <div className="font-mono text-slate-200">
                    {(preTradeResult.estimatedFillPrice * 100).toFixed(2)}¢
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">预估滑点</div>
                  <div className="font-mono text-slate-200">
                    {preTradeResult.estimatedSlippageBps} bps
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">成交后占比</div>
                  <div className="font-mono text-slate-200">
                    {preTradeResult.projectedExposurePct}%
                  </div>
                </div>
              </div>

              {preTradeResult.reasons.length > 0 && (
                <ul className="space-y-1 text-[11px] text-rose-300 list-disc list-inside">
                  {preTradeResult.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              )}
              {preTradeResult.warnings.length > 0 && (
                <ul className="space-y-1 text-[11px] text-amber-300 list-disc list-inside">
                  {preTradeResult.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}

              <button
                type="button"
                disabled={!preTradeResult.allowed}
                onClick={() =>
                  onExecuteSimulatedOrder({
                    marketId: selectedAnalytics.market.id,
                    question: selectedAnalytics.market.question,
                    side: orderSide,
                    action: orderAction,
                    orderSizeUsd,
                    fillPrice: preTradeResult.estimatedFillPrice,
                  })
                }
                className={`mt-1 w-full py-2 rounded-lg font-semibold transition-colors ${
                  preTradeResult.allowed
                    ? "bg-cyan-500 hover:bg-cyan-400 text-slate-950"
                    : "bg-slate-800 text-slate-500 cursor-not-allowed"
                }`}
              >
                {preTradeResult.allowed ? "确认执行模拟成交" : "已被风控拦截"}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Risk Threshold Sliders */}
      {activeTab === "rules" && (
        <div className="flex flex-col gap-3 text-xs">
          <div className="flex items-center justify-between text-slate-300">
            <span className="flex items-center gap-1.5 font-medium">
              <Sliders className="w-3.5 h-3.5 text-cyan-400" />
              动态调节风控参数（实时生效）
            </span>
            <button
              type="button"
              onClick={onResetRules}
              className="text-[11px] text-cyan-400 hover:underline"
            >
              恢复默认
            </button>
          </div>

          <RuleNumberInput
            label="单市场最大仓位占比 (%)"
            value={rules.maxSingleMarketExposurePct}
            min={5}
            max={80}
            step={5}
            onChange={(v) => onUpdateRules({ ...rules, maxSingleMarketExposurePct: v })}
          />
          <RuleNumberInput
            label="单市场最大名义敞口 (USD)"
            value={rules.maxSinglePositionUsd}
            min={500}
            max={10000}
            step={250}
            onChange={(v) => onUpdateRules({ ...rules, maxSinglePositionUsd: v })}
          />
          <RuleNumberInput
            label="最大允许 Spread (bps)"
            value={rules.maxSpreadBps}
            min={50}
            max={1000}
            step={25}
            onChange={(v) => onUpdateRules({ ...rules, maxSpreadBps: v })}
          />
          <RuleNumberInput
            label="最低单边盘口深度 (USD)"
            value={rules.minBookDepthUsd}
            min={300}
            max={10000}
            step={200}
            onChange={(v) => onUpdateRules({ ...rules, minBookDepthUsd: v })}
          />
          <RuleNumberInput
            label="1 小时异动熔断阈值 (%)"
            value={rules.maxHourlyMovePct}
            min={3}
            max={40}
            step={1}
            onChange={(v) => onUpdateRules({ ...rules, maxHourlyMovePct: v })}
          />
          <RuleNumberInput
            label="持仓自动止损回撤线 (%)"
            value={rules.stopLossDrawdownPct}
            min={3}
            max={50}
            step={1}
            onChange={(v) => onUpdateRules({ ...rules, stopLossDrawdownPct: v })}
          />
          <RuleNumberInput
            label="下单允许最大滑点 (bps)"
            value={rules.maxPreTradeSlippageBps}
            min={25}
            max={500}
            step={25}
            onChange={(v) => onUpdateRules({ ...rules, maxPreTradeSlippageBps: v })}
          />
        </div>
      )}
    </aside>
  );
}

function RuleNumberInput({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (val: number) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-slate-400">{label}</span>
        <span className="font-mono text-cyan-300">{value}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-cyan-400 cursor-pointer"
      />
    </div>
  );
}

"use client";

import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { MarketAnalytics, PortfolioPosition, RiskRuleConfig } from "@/lib/types";

interface MarketChartsProps {
  analytics: MarketAnalytics | null;
  position: PortfolioPosition | undefined;
  rules: RiskRuleConfig;
  loading: boolean;
}

export function MarketCharts({
  analytics,
  position,
  rules,
  loading,
}: MarketChartsProps) {
  if (!analytics) {
    return (
      <div className="rounded-xl border border-slate-800/80 bg-[#0d1424] p-6 text-center text-sm text-slate-400">
        {loading ? "正在加载 Polymarket 盘口与历史曲线..." : "请选择一个市场以查看分析图表"}
      </div>
    );
  }

  const { market, orderBook, priceHistory, realizedVolatilityPct } = analytics;

  const stopLossPrice = position
    ? Number((position.avgEntryPrice * (1 - rules.stopLossDrawdownPct / 100)).toFixed(4))
    : null;

  const priceChartData = priceHistory.map((p) => ({
    ...p,
    yesPct: Number((p.price * 100).toFixed(2)),
    maPct: Number((p.maFast * 100).toFixed(2)),
  }));

  // Combine bid and ask levels into a unified depth curve ordered by price ascending
  const bidPoints = [...orderBook.bids]
    .sort((a, b) => a.price - b.price)
    .map((b) => ({
      priceLabel: `${(b.price * 100).toFixed(1)}¢`,
      price: b.price,
      bidDepth: b.cumulativeUsd,
      askDepth: null as number | null,
    }));

  const askPoints = [...orderBook.asks]
    .sort((a, b) => a.price - b.price)
    .map((a) => ({
      priceLabel: `${(a.price * 100).toFixed(1)}¢`,
      price: a.price,
      bidDepth: null as number | null,
      askDepth: a.cumulativeUsd,
    }));

  const depthChartData = [...bidPoints, ...askPoints];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      {/* Chart 1: Implied Probability & Stop-Loss Reference */}
      <div className="rounded-xl border border-slate-800/80 bg-[#0d1424] p-4 flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              隐含概率走势 &amp; 均线 / 止损警戒线
            </h3>
            <p className="text-xs text-slate-400 line-clamp-1 mt-0.5">{market.question}</p>
          </div>
          <div className="text-right shrink-0">
            <div className="text-xs text-slate-400">24h 实现波动率</div>
            <div className="text-sm font-mono font-semibold text-cyan-300">
              {realizedVolatilityPct.toFixed(2)}%
            </div>
          </div>
        </div>

        <div className="h-[240px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={priceChartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
              <defs>
                <linearGradient id="yesProbGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#22d3ee" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: "#94a3b8", fontSize: 11 }}
                axisLine={{ stroke: "#334155" }}
                tickLine={false}
              />
              <YAxis
                domain={["auto", "auto"]}
                tickFormatter={(v) => `${v}%`}
                tick={{ fill: "#94a3b8", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#0f172a",
                  borderColor: "#334155",
                  borderRadius: "8px",
                  fontSize: "12px",
                }}
                formatter={(value: number, name: string) => [
                  `${value}%`,
                  name === "yesPct" ? "YES 概率" : "5周期均线",
                ]}
              />
              <Area
                type="monotone"
                dataKey="yesPct"
                stroke="#22d3ee"
                strokeWidth={2}
                fill="url(#yesProbGrad)"
              />
              <Line
                type="monotone"
                dataKey="maPct"
                stroke="#a78bfa"
                strokeWidth={1.5}
                dot={false}
                strokeDasharray="4 3"
              />
              {position && (
                <ReferenceLine
                  y={Number((position.avgEntryPrice * 100).toFixed(2))}
                  stroke="#38bdf8"
                  strokeDasharray="3 3"
                  label={{
                    value: `持仓均价 ${(position.avgEntryPrice * 100).toFixed(1)}%`,
                    fill: "#38bdf8",
                    fontSize: 10,
                    position: "insideTopLeft",
                  }}
                />
              )}
              {stopLossPrice !== null && (
                <ReferenceLine
                  y={Number((stopLossPrice * 100).toFixed(2))}
                  stroke="#fb7185"
                  strokeDasharray="4 2"
                  label={{
                    value: `止损线 ${(stopLossPrice * 100).toFixed(1)}%`,
                    fill: "#fb7185",
                    fontSize: 10,
                    position: "insideBottomLeft",
                  }}
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Chart 2: CLOB OrderBook Depth */}
      <div className="rounded-xl border border-slate-800/80 bg-[#0d1424] p-4 flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              CLOB 盘口累计深度图（Bid / Ask）
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              买一 {(orderBook.bestBid * 100).toFixed(2)}¢ / 卖一{" "}
              {(orderBook.bestAsk * 100).toFixed(2)}¢ · Spread {orderBook.spreadBps} bps
            </p>
          </div>
          <div className="text-right shrink-0 text-xs">
            <div className="text-emerald-400 font-mono">
              Bid 深度: ${orderBook.bidDepthUsd.toFixed(0)}
            </div>
            <div className="text-rose-400 font-mono">
              Ask 深度: ${orderBook.askDepthUsd.toFixed(0)}
            </div>
          </div>
        </div>

        <div className="h-[240px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={depthChartData} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
              <defs>
                <linearGradient id="bidDepthGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.45} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0.05} />
                </linearGradient>
                <linearGradient id="askDepthGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.45} />
                  <stop offset="95%" stopColor="#f43f5e" stopOpacity={0.05} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="priceLabel"
                tick={{ fill: "#94a3b8", fontSize: 10 }}
                axisLine={{ stroke: "#334155" }}
                tickLine={false}
              />
              <YAxis
                tickFormatter={(v) => `$${v}`}
                tick={{ fill: "#94a3b8", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#0f172a",
                  borderColor: "#334155",
                  borderRadius: "8px",
                  fontSize: "12px",
                }}
                formatter={(value: number, name: string) => [
                  `$${value.toFixed(2)}`,
                  name === "bidDepth" ? "买盘累计深度" : "卖盘累计深度",
                ]}
              />
              <Area
                type="stepAfter"
                dataKey="bidDepth"
                stroke="#10b981"
                strokeWidth={2}
                fill="url(#bidDepthGrad)"
                connectNulls={false}
              />
              <Area
                type="stepBefore"
                dataKey="askDepth"
                stroke="#f43f5e"
                strokeWidth={2}
                fill="url(#askDepthGrad)"
                connectNulls={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        {/* Mini Bar Preview for quick volume check */}
        <div className="h-[46px] w-full pt-1 border-t border-slate-800/70 flex items-center gap-3">
          <span className="text-[11px] text-slate-400 shrink-0">24h 分时估算量</span>
          <div className="flex-1 h-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={priceChartData}>
                <Bar dataKey="volumeEstimate" fill="#334155" radius={[2, 2, 0, 0]} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}

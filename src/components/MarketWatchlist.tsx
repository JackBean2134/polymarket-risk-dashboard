"use client";

import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import type { MarketSummary, RiskAlert } from "@/lib/types";

interface MarketWatchlistProps {
  markets: MarketSummary[];
  selectedMarketId: string;
  alerts: RiskAlert[];
  onSelectMarket: (marketId: string) => void;
}

function formatUsdCompact(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

export function MarketWatchlist({
  markets,
  selectedMarketId,
  alerts,
  onSelectMarket,
}: MarketWatchlistProps) {
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");

  const categories = useMemo(() => {
    const set = new Set(markets.map((m) => m.category));
    return ["ALL", ...Array.from(set)];
  }, [markets]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return markets.filter((m) => {
      const matchCategory = categoryFilter === "ALL" || m.category === categoryFilter;
      const matchQuery = !q || m.question.toLowerCase().includes(q);
      return matchCategory && matchQuery;
    });
  }, [markets, query, categoryFilter]);

  const severityByMarket = useMemo(() => {
    const map = new Map<string, "CRITICAL" | "WARNING" | "SAFE">();
    for (const m of markets) map.set(m.id, "SAFE");
    for (const a of alerts) {
      const curr = map.get(a.marketId) ?? "SAFE";
      if (a.severity === "CRITICAL") {
        map.set(a.marketId, "CRITICAL");
      } else if (a.severity === "WARNING" && curr !== "CRITICAL") {
        map.set(a.marketId, "WARNING");
      }
    }
    return map;
  }, [markets, alerts]);

  return (
    <section className="rounded-xl border border-slate-800/80 bg-[#0d1424] p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">活跃预测市场监控列表</h2>
          <p className="text-xs text-slate-400">按 24h 成交量排序，点击切换右侧深度与风控透视</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative w-full sm:w-auto">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索市场关键词..."
              className="w-full sm:w-auto pl-8 pr-3 py-1.5 text-xs rounded-lg bg-slate-900/90 border border-slate-700/80 text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full sm:w-auto px-2.5 py-1.5 text-xs rounded-lg bg-slate-900/90 border border-slate-700/80 text-slate-200 focus:outline-none focus:border-cyan-500"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat === "ALL" ? "全部分类" : cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="sticky top-0 bg-[#0d1424] text-slate-400 border-b border-slate-800">
            <tr>
              <th className="py-2 pr-3 font-medium">市场事件</th>
              <th className="py-2 px-2 font-medium text-right">YES 概率</th>
              <th className="py-2 px-2 font-medium text-right">1h 异动</th>
              <th className="py-2 px-2 font-medium text-right">24h 成交量</th>
              <th className="py-2 px-2 font-medium text-right">Spread</th>
              <th className="py-2 pl-2 font-medium text-right">风控状态</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {filtered.map((m) => {
              const isSelected = m.id === selectedMarketId;
              const status = severityByMarket.get(m.id) ?? "SAFE";
              const moveColor =
                m.change1hPct > 0
                  ? "text-emerald-400"
                  : m.change1hPct < 0
                    ? "text-rose-400"
                    : "text-slate-400";

              return (
                <tr
                  key={m.id}
                  onClick={() => onSelectMarket(m.id)}
                  className={`cursor-pointer transition-colors ${
                    isSelected
                      ? "bg-cyan-950/35 border-l-2 border-l-cyan-400"
                      : "hover:bg-slate-800/40"
                  }`}
                >
                  <td className="py-2.5 pr-3 max-w-[280px]">
                    <div className="font-medium text-slate-200 line-clamp-1">{m.question}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{m.category}</div>
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono text-cyan-300">
                    {(m.yesPrice * 100).toFixed(1)}%
                  </td>
                  <td className={`py-2.5 px-2 text-right font-mono ${moveColor}`}>
                    {m.change1hPct > 0 ? "+" : ""}
                    {m.change1hPct.toFixed(1)}%
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono text-slate-300">
                    {formatUsdCompact(m.volume24hr)}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono text-slate-300">
                    {m.spreadBps} bps
                  </td>
                  <td className="py-2.5 pl-2 text-right">
                    {status === "CRITICAL" ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/15 text-rose-400 border border-rose-500/30">
                        高危告警
                      </span>
                    ) : status === "WARNING" ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/30">
                        注意警告
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                        正常
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="py-6 text-center text-slate-500">
                  没有匹配的市场事件
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

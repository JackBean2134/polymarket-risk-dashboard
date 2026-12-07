"use client";

import { PlusCircle } from "lucide-react";
import type { PortfolioPosition } from "@/lib/types";

interface PortfolioTableProps {
  positions: PortfolioPosition[];
  totalEquityUsd: number;
  onSelectMarket: (marketId: string) => void;
  onReducePosition: (positionId: string, ratio: number) => void;
  onOpenAddModal: () => void;
}

export function PortfolioTable({
  positions,
  totalEquityUsd,
  onSelectMarket,
  onReducePosition,
  onOpenAddModal,
}: PortfolioTableProps) {
  return (
    <section className="rounded-xl border border-slate-800/80 bg-[#0d1424] p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">模拟持仓与实时损益监控</h2>
          <p className="text-xs text-slate-400">
            实时盯市（Mark-to-Market）计算浮盈亏与单市场敞口占比，支持一键减仓/平仓演练
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenAddModal}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 text-xs font-medium transition-colors"
        >
          <PlusCircle className="w-3.5 h-3.5" />
          新增自定义持仓
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="text-slate-400 border-b border-slate-800">
            <tr>
              <th className="py-2 pr-3 font-medium">市场</th>
              <th className="py-2 px-2 font-medium">方向</th>
              <th className="py-2 px-2 font-medium text-right">份额</th>
              <th className="py-2 px-2 font-medium text-right">成本 / 现价</th>
              <th className="py-2 px-2 font-medium text-right">名义敞口 (占比)</th>
              <th className="py-2 px-2 font-medium text-right">未实现盈亏</th>
              <th className="py-2 pl-2 font-medium text-right">风控操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {positions.map((p) => {
              const exposurePct =
                totalEquityUsd > 0 ? (p.notionalUsd / totalEquityUsd) * 100 : 0;
              const pnlColor =
                p.unrealizedPnlUsd >= 0 ? "text-emerald-400" : "text-rose-400";

              return (
                <tr key={p.id} className="hover:bg-slate-800/30">
                  <td
                    onClick={() => onSelectMarket(p.marketId)}
                    className="py-2.5 pr-3 max-w-[260px] cursor-pointer text-slate-200 hover:text-cyan-300"
                  >
                    <div className="line-clamp-1 font-medium">{p.question}</div>
                  </td>
                  <td className="py-2.5 px-2">
                    <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 font-mono text-[11px]">
                      {p.side}
                    </span>
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono text-slate-300">
                    {p.shares.toLocaleString()}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono text-slate-300">
                    {(p.avgEntryPrice * 100).toFixed(1)}¢ / {(p.currentPrice * 100).toFixed(1)}¢
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono text-slate-200">
                    ${p.notionalUsd.toFixed(0)}{" "}
                    <span className="text-slate-400">({exposurePct.toFixed(1)}%)</span>
                  </td>
                  <td className={`py-2.5 px-2 text-right font-mono font-medium ${pnlColor}`}>
                    {p.unrealizedPnlUsd >= 0 ? "+" : ""}${p.unrealizedPnlUsd.toFixed(2)} (
                    {p.unrealizedPnlPct >= 0 ? "+" : ""}
                    {p.unrealizedPnlPct.toFixed(1)}%)
                  </td>
                  <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onReducePosition(p.id, 0.5)}
                      className="px-2 py-1 mr-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px]"
                    >
                      减仓50%
                    </button>
                    <button
                      type="button"
                      onClick={() => onReducePosition(p.id, 1)}
                      className="px-2 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-[11px]"
                    >
                      全平
                    </button>
                  </td>
                </tr>
              );
            })}
            {positions.length === 0 && (
              <tr>
                <td colSpan={7} className="py-6 text-center text-slate-500">
                  当前无模拟持仓，可通过右侧“下单前自动风控校验”模拟建仓
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

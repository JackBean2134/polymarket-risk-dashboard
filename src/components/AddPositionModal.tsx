"use client";

import { PlusCircle, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { MarketSummary, OutcomeSide } from "@/lib/types";

interface AddPositionModalProps {
  open: boolean;
  markets: MarketSummary[];
  defaultMarketId: string;
  onClose: () => void;
  onAddPosition: (params: {
    marketId: string;
    side: OutcomeSide;
    shares: number;
    avgEntryPrice: number;
  }) => void;
}

export function AddPositionModal({
  open,
  markets,
  defaultMarketId,
  onClose,
  onAddPosition,
}: AddPositionModalProps) {
  const [marketId, setMarketId] = useState(defaultMarketId || markets[0]?.id || "");
  const [side, setSide] = useState<OutcomeSide>("YES");
  const [shares, setShares] = useState<number>(1500);
  const [entryPricePct, setEntryPricePct] = useState<number>(60);

  useEffect(() => {
    if (!open) return;
    const targetId = defaultMarketId || markets[0]?.id || "";
    setMarketId(targetId);
    const matched = markets.find((m) => m.id === targetId);
    if (matched) {
      setEntryPricePct(Math.round((side === "YES" ? matched.yesPrice : matched.noPrice) * 100));
    }
  }, [open, defaultMarketId, markets, side]);

  if (!open) return null;

  const selectedMarket = markets.find((m) => m.id === marketId);
  const currentPrice = selectedMarket
    ? side === "YES"
      ? selectedMarket.yesPrice
      : selectedMarket.noPrice
    : 0.5;
  const entryPriceDecimal = Math.min(0.99, Math.max(0.01, entryPricePct / 100));
  const estNotionalUsd = Number((shares * currentPrice).toFixed(2));
  const estPnlUsd = Number((shares * (currentPrice - entryPriceDecimal)).toFixed(2));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!marketId || shares <= 0) return;
    onAddPosition({
      marketId,
      side,
      shares,
      avgEntryPrice: entryPriceDecimal,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
      <div className="w-full max-w-md rounded-xl border border-slate-700/80 bg-[#0d1424] p-5 shadow-2xl">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <PlusCircle className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-100">新增自定义模拟持仓</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-200 p-1"
            aria-label="关闭弹窗"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3.5 text-xs">
          <div>
            <label className="block text-slate-400 mb-1">选择预测市场</label>
            <select
              value={marketId}
              onChange={(e) => setMarketId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 focus:outline-none focus:border-cyan-500"
            >
              {markets.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.question} (YES {(m.yesPrice * 100).toFixed(1)}¢)
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-400 mb-1">持仓方向</label>
              <div className="grid grid-cols-2 gap-1 bg-slate-900 p-1 rounded-lg">
                {(["YES", "NO"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSide(s)}
                    className={`py-1.5 rounded font-medium ${
                      side === s
                        ? "bg-cyan-600/30 text-cyan-300 border border-cyan-500/40"
                        : "text-slate-400"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">持仓份额 (Shares)</label>
              <input
                type="number"
                min={10}
                step={100}
                value={shares}
                onChange={(e) => setShares(Math.max(1, Number(e.target.value)))}
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 font-mono focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <span>自定义入场均价 (¢ / %)</span>
              <span className="text-[11px] text-slate-500">
                当前市价 {(currentPrice * 100).toFixed(1)}¢（调高均价可测试止损告警）
              </span>
            </div>
            <input
              type="number"
              min={1}
              max={99}
              step={1}
              value={entryPricePct}
              onChange={(e) =>
                setEntryPricePct(Math.min(99, Math.max(1, Number(e.target.value))))
              }
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 font-mono focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="rounded-lg bg-slate-900/80 border border-slate-800 p-3 grid grid-cols-2 gap-2">
            <div>
              <div className="text-[11px] text-slate-400">当前名义敞口</div>
              <div className="font-mono text-sm text-slate-200">${estNotionalUsd.toFixed(2)}</div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">预期浮盈亏</div>
              <div
                className={`font-mono text-sm ${
                  estPnlUsd >= 0 ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {estPnlUsd >= 0 ? "+" : ""}${estPnlUsd.toFixed(2)}
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
            >
              取消
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold"
            >
              加入持仓监控
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

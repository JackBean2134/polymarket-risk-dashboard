"use client";

import { BookOpen } from "lucide-react";
import type { MarketAnalytics, OrderBookLevel } from "@/lib/types";

interface OrderBookLadderProps {
  analytics: MarketAnalytics | null;
  loading: boolean;
}

function formatUsdCompact(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

function formatPriceCent(price: number): string {
  return `${(price * 100).toFixed(2)}¢`;
}

interface LadderSideProps {
  side: "bid" | "ask";
  levels: OrderBookLevel[];
  maxCumulative: number;
}

function LadderSide({ side, levels, maxCumulative }: LadderSideProps) {
  const isBid = side === "bid";
  const barColor = isBid ? "bg-emerald-500/15" : "bg-rose-500/15";
  const priceColor = isBid ? "text-emerald-400" : "text-rose-400";

  return (
    <div className="flex flex-col gap-1">
      <div className="grid grid-cols-3 gap-2 px-2 text-[10px] uppercase tracking-wide text-slate-500">
        <span>{isBid ? "买价 Bid" : "卖价 Ask"}</span>
        <span className="text-right">挂单量</span>
        <span className="text-right">累计深度</span>
      </div>

      {levels.length === 0 && (
        <div className="px-2 py-4 text-center text-[11px] text-slate-500">
          暂无{isBid ? "买盘" : "卖盘"}挂单
        </div>
      )}

      {levels.map((level, idx) => {
        const depthPct =
          maxCumulative > 0 ? Math.min(100, (level.cumulativeUsd / maxCumulative) * 100) : 0;
        return (
          <div
            key={`${side}-${idx}`}
            className="relative grid grid-cols-3 gap-2 px-2 py-1.5 rounded-md overflow-hidden"
          >
            {/* Depth background bar */}
            <div
              className={`absolute inset-y-0 right-0 ${barColor}`}
              style={{ width: `${depthPct}%` }}
              aria-hidden
            />
            <span className={`relative font-mono text-xs font-semibold ${priceColor}`}>
              {formatPriceCent(level.price)}
            </span>
            <span className="relative text-right font-mono text-xs text-slate-300">
              {level.size.toLocaleString()}
            </span>
            <span className="relative text-right font-mono text-xs text-slate-200">
              {formatUsdCompact(level.cumulativeUsd)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function OrderBookLadder({ analytics, loading }: OrderBookLadderProps) {
  if (!analytics) {
    return (
      <section className="rounded-xl border border-slate-800/80 bg-[#0d1424] p-6 text-center text-sm text-slate-400">
        {loading ? "正在加载 CLOB 逐档挂单..." : "请选择一个市场以查看盘口逐档明细"}
      </section>
    );
  }

  const { orderBook } = analytics;

  // Bids: best bid (highest price) on top; Asks: best ask (lowest price) on top
  const bids = [...orderBook.bids].sort((a, b) => b.price - a.price);
  const asks = [...orderBook.asks].sort((a, b) => a.price - b.price);

  const maxBidCum = bids.reduce((max, l) => Math.max(max, l.cumulativeUsd), 0);
  const maxAskCum = asks.reduce((max, l) => Math.max(max, l.cumulativeUsd), 0);

  return (
    <section className="rounded-xl border border-slate-800/80 bg-[#0d1424] p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-1.5">
            <BookOpen className="w-4 h-4 text-cyan-400" />
            CLOB 盘口逐档挂单明细
          </h2>
          <p className="text-xs text-slate-400 mt-0.5 line-clamp-1">
            按价格档位排列的买/卖挂单量与累计挂单深度（USD）
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono">
          <span className="text-emerald-400">买一 {formatPriceCent(orderBook.bestBid)}</span>
          <span className="text-rose-400">卖一 {formatPriceCent(orderBook.bestAsk)}</span>
          <span className="text-slate-300">中间价 {formatPriceCent(orderBook.midPrice)}</span>
          <span className="text-slate-400">Spread {orderBook.spreadBps} bps</span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <LadderSide side="bid" levels={bids} maxCumulative={maxBidCum} />
        <LadderSide side="ask" levels={asks} maxCumulative={maxAskCum} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/70 pt-3 text-[11px]">
        <span className="text-slate-400">
          买盘总深度{" "}
          <span className="font-mono text-emerald-400">
            ${orderBook.bidDepthUsd.toLocaleString("en-US", { maximumFractionDigits: 0 })}
          </span>
        </span>
        <span className="text-slate-400">
          卖盘总深度{" "}
          <span className="font-mono text-rose-400">
            ${orderBook.askDepthUsd.toLocaleString("en-US", { maximumFractionDigits: 0 })}
          </span>
        </span>
        <span className="text-slate-500">
          快照时间 {orderBook.timestamp.slice(11, 19)}
        </span>
      </div>
    </section>
  );
}

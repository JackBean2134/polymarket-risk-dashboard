import { describe, expect, it } from "vitest";
import {
  buildFallbackAnalytics,
  buildSyntheticOrderBook,
  DEFAULT_RISK_RULES,
  getFallbackMarkets,
} from "@/lib/polymarket/fixtures";
import {
  checkPreTradeOrder,
  estimateOrderSlippage,
  evaluatePortfolioRisk,
  markPositionsToMarket,
} from "@/lib/risk/engine";
import type { OrderBookLevel, PortfolioPosition } from "@/lib/types";

describe("estimateOrderSlippage", () => {
  const asks: OrderBookLevel[] = [
    { price: 0.5, size: 1000, cumulativeUsd: 500 },
    { price: 0.52, size: 1000, cumulativeUsd: 1020 },
    { price: 0.55, size: 2000, cumulativeUsd: 2120 },
  ];

  it("returns zero slippage when order fits inside best level", () => {
    const res = estimateOrderSlippage(asks, 0.5, 400);
    expect(res.insufficientLiquidity).toBe(false);
    expect(res.estimatedFillPrice).toBe(0.5);
    expect(res.slippageBps).toBe(0);
  });

  it("computes weighted slippage across multiple orderbook levels", () => {
    const res = estimateOrderSlippage(asks, 0.5, 1020);
    expect(res.insufficientLiquidity).toBe(false);
    expect(res.estimatedFillPrice).toBeGreaterThan(0.5);
    expect(res.slippageBps).toBeGreaterThan(150);
  });

  it("flags insufficient liquidity when order exceeds total book depth", () => {
    const res = estimateOrderSlippage(asks, 0.5, 5000);
    expect(res.insufficientLiquidity).toBe(true);
  });
});

describe("evaluatePortfolioRisk", () => {
  it("triggers critical stop-loss, volatility, and circuit breaker under stress test", () => {
    const markets = getFallbackMarkets(true);
    const analyticsByMarketId = Object.fromEntries(
      markets.slice(0, 3).map((m) => [m.id, buildFallbackAnalytics(m, true)])
    );

    // Position entered at 0.62, now crashed to 0.41 (-33.87% drawdown)
    const positions: PortfolioPosition[] = markPositionsToMarket(
      [
        {
          id: "p1",
          marketId: markets[0].id,
          question: markets[0].question,
          side: "YES",
          shares: 5000,
          avgEntryPrice: 0.62,
          currentPrice: 0.62,
          notionalUsd: 3100,
          unrealizedPnlUsd: 0,
          unrealizedPnlPct: 0,
        },
      ],
      new Map(markets.map((m) => [m.id, m]))
    );

    const summary = evaluatePortfolioRisk({
      markets,
      analyticsByMarketId,
      positions,
      cashReserveUsd: 4000,
      rules: DEFAULT_RISK_RULES,
    });

    expect(summary.criticalCount).toBeGreaterThanOrEqual(2);
    expect(summary.circuitBreakerTripped).toBe(true);
    expect(summary.alerts.some((a) => a.code === "STOP_LOSS_TRIGGERED")).toBe(true);
    expect(summary.alerts.some((a) => a.code === "VOLATILITY_SPIKE")).toBe(true);
  });

  it("stays healthy when positions and markets are within risk limits", () => {
    const markets = getFallbackMarkets(false);
    const analyticsByMarketId = {
      [markets[0].id]: buildFallbackAnalytics(markets[0], false),
    };

    const positions: PortfolioPosition[] = [
      {
        id: "p-safe",
        marketId: markets[0].id,
        question: markets[0].question,
        side: "YES",
        shares: 1000,
        avgEntryPrice: 0.6,
        currentPrice: 0.62,
        notionalUsd: 620,
        unrealizedPnlUsd: 20,
        unrealizedPnlPct: 3.33,
      },
    ];

    const summary = evaluatePortfolioRisk({
      markets,
      analyticsByMarketId,
      positions,
      cashReserveUsd: 9000,
      rules: DEFAULT_RISK_RULES,
    });

    expect(summary.criticalCount).toBe(0);
    expect(summary.circuitBreakerTripped).toBe(false);
  });
});

describe("checkPreTradeOrder", () => {
  it("blocks BUY orders when circuit breaker is tripped or exposure exceeds cap", () => {
    const market = getFallbackMarkets(false)[0];
    const orderBook = buildSyntheticOrderBook(market, false);

    const blockedByBreaker = checkPreTradeOrder({
      market,
      orderBook,
      side: "YES",
      action: "BUY",
      orderSizeUsd: 300,
      currentPositions: [],
      totalEquityUsd: 10000,
      rules: DEFAULT_RISK_RULES,
      circuitBreakerTripped: true,
    });
    expect(blockedByBreaker.allowed).toBe(false);
    expect(blockedByBreaker.reasons.some((r) => r.includes("熔断"))).toBe(true);

    const blockedByCap = checkPreTradeOrder({
      market,
      orderBook,
      side: "YES",
      action: "BUY",
      orderSizeUsd: 3000,
      currentPositions: [],
      totalEquityUsd: 10000,
      rules: DEFAULT_RISK_RULES,
      circuitBreakerTripped: false,
    });
    expect(blockedByCap.allowed).toBe(false);
    expect(blockedByCap.reasons.some((r) => r.includes("上限"))).toBe(true);
  });

  it("allows SELL orders for de-risking even when circuit breaker is tripped", () => {
    const market = getFallbackMarkets(false)[0];
    const orderBook = buildSyntheticOrderBook(market, false);

    const sellCheck = checkPreTradeOrder({
      market,
      orderBook,
      side: "YES",
      action: "SELL",
      orderSizeUsd: 500,
      currentPositions: [
        {
          id: "p1",
          marketId: market.id,
          question: market.question,
          side: "YES",
          shares: 1500,
          avgEntryPrice: 0.6,
          currentPrice: 0.62,
          notionalUsd: 930,
          unrealizedPnlUsd: 30,
          unrealizedPnlPct: 3.33,
        },
      ],
      totalEquityUsd: 10000,
      rules: DEFAULT_RISK_RULES,
      circuitBreakerTripped: true,
    });
    expect(sellCheck.allowed).toBe(true);
  });

  it("blocks orders whose estimated slippage exceeds maxPreTradeSlippageBps", () => {
    const market = getFallbackMarkets(false)[0];
    const orderBook = buildSyntheticOrderBook(market, false);

    const tightSlippageCheck = checkPreTradeOrder({
      market,
      orderBook,
      side: "YES",
      action: "BUY",
      orderSizeUsd: 1800,
      currentPositions: [],
      totalEquityUsd: 20000,
      rules: { ...DEFAULT_RISK_RULES, maxPreTradeSlippageBps: 10 },
      circuitBreakerTripped: false,
    });
    expect(tightSlippageCheck.allowed).toBe(false);
    expect(tightSlippageCheck.reasons.some((r) => r.includes("滑点"))).toBe(true);
  });

  it("supports NO side pre-trade checks using mirrored orderbook prices", () => {
    const market = getFallbackMarkets(false)[0];
    const orderBook = buildSyntheticOrderBook(market, false);

    const noBuyCheck = checkPreTradeOrder({
      market,
      orderBook,
      side: "NO",
      action: "BUY",
      orderSizeUsd: 400,
      currentPositions: [],
      totalEquityUsd: 10000,
      rules: DEFAULT_RISK_RULES,
      circuitBreakerTripped: false,
    });
    expect(noBuyCheck.allowed).toBe(true);
    expect(noBuyCheck.estimatedFillPrice).toBeCloseTo(1 - orderBook.bestBid, 2);
  });
});

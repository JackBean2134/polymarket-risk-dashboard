import type {
  MarketAnalytics,
  MarketSummary,
  OrderBookLevel,
  OrderBookSnapshot,
  PortfolioPosition,
  PricePoint,
  RiskRuleConfig,
} from "@/lib/types";

export const DEFAULT_RISK_RULES: RiskRuleConfig = {
  maxSingleMarketExposurePct: 25,
  maxSinglePositionUsd: 2500,
  maxSpreadBps: 250,
  minBookDepthUsd: 1500,
  maxHourlyMovePct: 12,
  stopLossDrawdownPct: 15,
  maxPreTradeSlippageBps: 150,
  circuitBreakerScoreThreshold: 70,
};

export const DEMO_CASH_RESERVE_USD = 6200;

/**
 * Generates realistic fallback/demo prediction markets so the dashboard works
 * deterministically even when Polymarket APIs are unreachable or in stress-test mode.
 */
export function getFallbackMarkets(stressTest = false): MarketSummary[] {
  const base: MarketSummary[] = [
    {
      id: "pm-fed-rate-cut",
      question: "Will the Federal Reserve cut interest rates at the next FOMC meeting?",
      slug: "fed-rate-cut-next-fomc",
      category: "Macro",
      endDate: "2026-12-18T23:59:00Z",
      yesPrice: stressTest ? 0.41 : 0.62,
      noPrice: stressTest ? 0.59 : 0.38,
      change1hPct: stressTest ? -18.5 : 2.4,
      change24hPct: stressTest ? -24.2 : 6.1,
      volume24hr: 1845200,
      liquidity: stressTest ? 42000 : 395000,
      spreadBps: stressTest ? 420 : 85,
      yesTokenId: "sim-yes-fed-rate",
      noTokenId: "sim-no-fed-rate",
      active: true,
    },
    {
      id: "pm-btc-120k",
      question: "Will Bitcoin close above $120,000 before year-end?",
      slug: "btc-above-120k-year-end",
      category: "Crypto",
      endDate: "2026-12-31T23:59:00Z",
      yesPrice: stressTest ? 0.34 : 0.54,
      noPrice: stressTest ? 0.66 : 0.46,
      change1hPct: stressTest ? -14.8 : -3.2,
      change24hPct: stressTest ? -21.0 : 4.8,
      volume24hr: 2410500,
      liquidity: stressTest ? 88000 : 512000,
      spreadBps: stressTest ? 310 : 65,
      yesTokenId: "sim-yes-btc-120k",
      noTokenId: "sim-no-btc-120k",
      active: true,
    },
    {
      id: "pm-eth-etf-staking",
      question: "Will SEC approve spot Ethereum ETF staking yields in Q4?",
      slug: "sec-approve-eth-etf-staking",
      category: "Crypto",
      endDate: "2026-12-31T23:59:00Z",
      yesPrice: stressTest ? 0.28 : 0.48,
      noPrice: stressTest ? 0.72 : 0.52,
      change1hPct: stressTest ? -9.5 : 1.1,
      change24hPct: stressTest ? -15.4 : -2.6,
      volume24hr: 685400,
      liquidity: stressTest ? 950 : 124000,
      spreadBps: stressTest ? 580 : 140,
      yesTokenId: "sim-yes-eth-staking",
      noTokenId: "sim-no-eth-staking",
      active: true,
    },
    {
      id: "pm-sol-tvl-flip",
      question: "Will Solana DeFi TVL exceed $25B before January?",
      slug: "solana-tvl-exceed-25b",
      category: "DeFi",
      endDate: "2026-12-30T23:59:00Z",
      yesPrice: 0.39,
      noPrice: 0.61,
      change1hPct: 4.6,
      change24hPct: 9.2,
      volume24hr: 432100,
      liquidity: 92400,
      spreadBps: 190,
      yesTokenId: "sim-yes-sol-tvl",
      noTokenId: "sim-no-sol-tvl",
      active: true,
    },
    {
      id: "pm-ai-agent-standard",
      question: "Will an open AI agent payment protocol reach 1M daily txns?",
      slug: "ai-agent-payment-1m-txns",
      category: "AI & Web3",
      endDate: "2026-12-28T23:59:00Z",
      yesPrice: 0.71,
      noPrice: 0.29,
      change1hPct: 1.8,
      change24hPct: 5.5,
      volume24hr: 298000,
      liquidity: 67800,
      spreadBps: 280,
      yesTokenId: "sim-yes-ai-std",
      noTokenId: "sim-no-ai-std",
      active: true,
    },
  ];
  return base;
}

export function buildSyntheticOrderBook(
  market: MarketSummary,
  stressTest = false
): OrderBookSnapshot {
  const halfSpread = Math.max(0.002, (market.spreadBps / 10000 / 2) * market.yesPrice);
  const bestBid = Math.max(0.01, Number((market.yesPrice - halfSpread).toFixed(4)));
  const bestAsk = Math.min(0.99, Number((market.yesPrice + halfSpread).toFixed(4)));
  const depthScale = stressTest ? 0.18 : 1;

  const bids: OrderBookLevel[] = [];
  const asks: OrderBookLevel[] = [];

  let cumBid = 0;
  let cumAsk = 0;
  for (let i = 0; i < 8; i++) {
    const step = 0.006 * (i + 1);
    const bidPrice = Math.max(0.01, Number((bestBid - step + 0.006).toFixed(4)));
    const askPrice = Math.min(0.99, Number((bestAsk + step - 0.006).toFixed(4)));
    const baseShares = (950 + i * 620) * depthScale;
    const bidShares = Math.round(baseShares * (1 + (i % 2) * 0.2));
    const askShares = Math.round(baseShares * (0.95 + (i % 3) * 0.15));

    cumBid += bidShares * bidPrice;
    cumAsk += askShares * askPrice;

    bids.push({
      price: bidPrice,
      size: bidShares,
      cumulativeUsd: Number(cumBid.toFixed(2)),
    });
    asks.push({
      price: askPrice,
      size: askShares,
      cumulativeUsd: Number(cumAsk.toFixed(2)),
    });
  }

  const midPrice = Number(((bestBid + bestAsk) / 2).toFixed(4));
  const spreadBps =
    midPrice > 0 ? Math.round(((bestAsk - bestBid) / midPrice) * 10000) : market.spreadBps;

  return {
    tokenId: market.yesTokenId,
    bids,
    asks,
    bestBid,
    bestAsk,
    midPrice,
    spreadBps,
    bidDepthUsd: Number(cumBid.toFixed(2)),
    askDepthUsd: Number(cumAsk.toFixed(2)),
    timestamp: new Date().toISOString(),
  };
}

export function buildSyntheticPriceHistory(
  market: MarketSummary,
  stressTest = false
): PricePoint[] {
  const nowSec = Math.floor(Date.now() / 1000);
  const points: PricePoint[] = [];
  const totalPoints = 24;

  // Deterministic wave ending cleanly at market.yesPrice
  for (let i = 0; i < totalPoints; i++) {
    const ts = nowSec - (totalPoints - 1 - i) * 3600;
    const d = new Date(ts * 1000);
    const label = `${String(d.getHours()).padStart(2, "0")}:00`;

    let price: number;
    if (i === totalPoints - 1) {
      price = market.yesPrice;
    } else if (stressTest && i >= totalPoints - 4) {
      // Simulate sharp flash crash over the last 3 hours
      const rebound = (totalPoints - 1 - i) * 0.055;
      price = Math.min(0.95, Math.max(0.05, market.yesPrice + rebound));
    } else {
      const offset = Math.sin(i * 0.65) * 0.025 + ((totalPoints - 1 - i) * -market.change24hPct) / 100 / totalPoints;
      price = Math.min(0.97, Math.max(0.03, market.yesPrice + offset));
    }

    const rounded = Number(price.toFixed(4));
    const windowPrices = points.slice(-4).map((p) => p.price).concat(rounded);
    const maFast = Number(
      (windowPrices.reduce((acc, val) => acc + val, 0) / windowPrices.length).toFixed(4)
    );

    points.push({
      timestamp: ts,
      label,
      price: rounded,
      maFast,
      volumeEstimate: Math.round((market.volume24hr / 24) * (0.7 + (i % 5) * 0.15)),
    });
  }

  return points;
}

export function buildFallbackAnalytics(
  market: MarketSummary,
  stressTest = false
): MarketAnalytics {
  const orderBook = buildSyntheticOrderBook(market, stressTest);
  const priceHistory = buildSyntheticPriceHistory(market, stressTest);
  return {
    market,
    orderBook,
    priceHistory,
    realizedVolatilityPct: stressTest ? 19.4 : 4.2,
    sourceMode: stressTest ? "stress_test" : "simulated",
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * Generates initial demo portfolio positions anchored to the currently loaded markets.
 */
export function buildInitialPositions(markets: MarketSummary[]): PortfolioPosition[] {
  const picks = markets.slice(0, 3);
  const presets = [
    { shares: 3800, entryDiscount: -0.04, side: "YES" as const },
    { shares: 2200, entryDiscount: 0.05, side: "YES" as const },
    { shares: 1500, entryDiscount: -0.02, side: "YES" as const },
  ];

  return picks.map((m, idx) => {
    const preset = presets[idx] ?? { shares: 1000, entryDiscount: 0, side: "YES" as const };
    const currentPrice = m.yesPrice;
    const avgEntryPrice = Math.min(0.95, Math.max(0.05, Number((currentPrice + preset.entryDiscount).toFixed(4))));
    const notionalUsd = Number((preset.shares * currentPrice).toFixed(2));
    const costBasis = preset.shares * avgEntryPrice;
    const unrealizedPnlUsd = Number((notionalUsd - costBasis).toFixed(2));
    const unrealizedPnlPct =
      costBasis > 0 ? Number(((unrealizedPnlUsd / costBasis) * 100).toFixed(2)) : 0;

    return {
      id: `pos-${m.id}`,
      marketId: m.id,
      question: m.question,
      side: preset.side,
      shares: preset.shares,
      avgEntryPrice,
      currentPrice,
      notionalUsd,
      unrealizedPnlUsd,
      unrealizedPnlPct,
    };
  });
}

import { z } from "zod";
import {
  buildFallbackAnalytics,
  buildSyntheticOrderBook,
  buildSyntheticPriceHistory,
  getFallbackMarkets,
} from "@/lib/polymarket/fixtures";
import type {
  DataSourceMode,
  MarketAnalytics,
  MarketSummary,
  OrderBookLevel,
  OrderBookSnapshot,
  PricePoint,
} from "@/lib/types";

const GAMMA_API_BASE = "https://gamma-api.polymarket.com";
const CLOB_API_BASE = "https://clob.polymarket.com";
const REQUEST_TIMEOUT_MS = 6000;
const CACHE_TTL_MS = 15_000;
const MAX_ANALYTICS_CACHE_ENTRIES = 64;

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

type MarketsPayload = {
  markets: MarketSummary[];
  sourceMode: DataSourceMode;
  fetchedAt: string;
};

const marketListCache = new Map<string, CacheEntry<MarketsPayload>>();
const analyticsCache = new Map<string, CacheEntry<MarketAnalytics>>();
let inFlightMarketsPromise: Promise<MarketsPayload> | null = null;
const inFlightAnalyticsPromises = new Map<string, Promise<MarketAnalytics>>();

export function clearPolymarketCaches(): void {
  marketListCache.clear();
  analyticsCache.clear();
  inFlightMarketsPromise = null;
  inFlightAnalyticsPromises.clear();
}

function setBoundedAnalyticsCache(marketId: string, entry: CacheEntry<MarketAnalytics>): void {
  if (analyticsCache.has(marketId)) {
    analyticsCache.delete(marketId);
  } else if (analyticsCache.size >= MAX_ANALYTICS_CACHE_ENTRIES) {
    const oldestKey = analyticsCache.keys().next().value;
    if (oldestKey !== undefined) {
      analyticsCache.delete(oldestKey);
    }
  }
  analyticsCache.set(marketId, entry);
}

const GammaMarketSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  question: z.string().default("Untitled Market"),
  slug: z.string().default(""),
  category: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
  outcomePrices: z.union([z.string(), z.array(z.union([z.string(), z.number()]))]).optional(),
  clobTokenIds: z.union([z.string(), z.array(z.string())]).optional(),
  volume24hr: z.union([z.number(), z.string()]).optional(),
  liquidityNum: z.union([z.number(), z.string()]).optional(),
  liquidity: z.union([z.number(), z.string()]).optional(),
  spread: z.union([z.number(), z.string()]).optional(),
  oneHourPriceChange: z.union([z.number(), z.string()]).optional(),
  oneDayPriceChange: z.union([z.number(), z.string()]).optional(),
  active: z.boolean().optional(),
  closed: z.boolean().optional(),
});

const ClobBookLevelSchema = z.object({
  price: z.union([z.string(), z.number()]).transform(Number),
  size: z.union([z.string(), z.number()]).transform(Number),
});

const ClobBookSchema = z.object({
  bids: z.array(ClobBookLevelSchema).default([]),
  asks: z.array(ClobBookLevelSchema).default([]),
  timestamp: z.string().optional(),
});

const ClobHistorySchema = z.object({
  history: z
    .array(
      z.object({
        t: z.number(),
        p: z.number(),
      })
    )
    .default([]),
});

function parseJsonArray<T>(raw: string | T[] | undefined, fallback: T[]): T[] {
  if (!raw) return fallback;
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

function toNumber(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

async function fetchJsonWithTimeout(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${url}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function normalizeGammaMarket(raw: z.infer<typeof GammaMarketSchema>): MarketSummary | null {
  const prices = parseJsonArray<string | number>(raw.outcomePrices, ["0.5", "0.5"]).map((p) =>
    toNumber(p, 0.5)
  );
  const tokens = parseJsonArray<string>(raw.clobTokenIds, []);
  if (tokens.length < 2) {
    return null;
  }

  const yesPrice = Math.min(0.99, Math.max(0.01, prices[0] ?? 0.5));
  const noPrice = Math.min(0.99, Math.max(0.01, prices[1] ?? Number((1 - yesPrice).toFixed(4))));
  const spreadDecimal = toNumber(raw.spread, 0.01);
  const spreadBps = Math.max(10, Math.round(spreadDecimal * 10000));

  return {
    id: raw.id,
    question: raw.question,
    slug: raw.slug || raw.id,
    category: raw.category?.trim() || "Prediction",
    endDate: raw.endDate || "",
    yesPrice: Number(yesPrice.toFixed(4)),
    noPrice: Number(noPrice.toFixed(4)),
    change1hPct: Number((toNumber(raw.oneHourPriceChange, 0) * 100).toFixed(2)),
    change24hPct: Number((toNumber(raw.oneDayPriceChange, 0) * 100).toFixed(2)),
    volume24hr: Math.round(toNumber(raw.volume24hr, 0)),
    liquidity: Math.round(toNumber(raw.liquidityNum ?? raw.liquidity, 0)),
    spreadBps,
    yesTokenId: tokens[0],
    noTokenId: tokens[1],
    active: raw.active ?? true,
  };
}

function normalizeOrderBook(
  tokenId: string,
  raw: z.infer<typeof ClobBookSchema>
): OrderBookSnapshot {
  const sortedBids = [...raw.bids]
    .filter((l) => Number.isFinite(l.price) && Number.isFinite(l.size) && l.size > 0)
    .sort((a, b) => b.price - a.price)
    .slice(0, 12);

  const sortedAsks = [...raw.asks]
    .filter((l) => Number.isFinite(l.price) && Number.isFinite(l.size) && l.size > 0)
    .sort((a, b) => a.price - b.price)
    .slice(0, 12);

  let cumBid = 0;
  const bids: OrderBookLevel[] = sortedBids.map((l) => {
    cumBid += l.price * l.size;
    return {
      price: Number(l.price.toFixed(4)),
      size: Math.round(l.size),
      cumulativeUsd: Number(cumBid.toFixed(2)),
    };
  });

  let cumAsk = 0;
  const asks: OrderBookLevel[] = sortedAsks.map((l) => {
    cumAsk += l.price * l.size;
    return {
      price: Number(l.price.toFixed(4)),
      size: Math.round(l.size),
      cumulativeUsd: Number(cumAsk.toFixed(2)),
    };
  });

  const bestBid = bids[0]?.price ?? 0;
  const bestAsk = asks[0]?.price ?? 1;
  const midPrice =
    bestBid > 0 && bestAsk > 0 ? Number(((bestBid + bestAsk) / 2).toFixed(4)) : bestBid || bestAsk;
  const spreadBps =
    midPrice > 0 && bestAsk >= bestBid
      ? Math.round(((bestAsk - bestBid) / midPrice) * 10000)
      : 0;

  return {
    tokenId,
    bids,
    asks,
    bestBid,
    bestAsk,
    midPrice,
    spreadBps,
    bidDepthUsd: Number(cumBid.toFixed(2)),
    askDepthUsd: Number(cumAsk.toFixed(2)),
    timestamp: raw.timestamp ?? new Date().toISOString(),
  };
}

function normalizePriceHistory(
  raw: z.infer<typeof ClobHistorySchema>,
  market: MarketSummary
): PricePoint[] {
  const recent = raw.history.slice(-36);
  if (recent.length < 3) {
    return buildSyntheticPriceHistory(market, false);
  }

  return recent.map((pt, idx, arr) => {
    const d = new Date(pt.t * 1000);
    const label = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    const windowSlice = arr.slice(Math.max(0, idx - 4), idx + 1);
    const maFast =
      windowSlice.reduce((sum, item) => sum + item.p, 0) / Math.max(1, windowSlice.length);

    return {
      timestamp: pt.t,
      label,
      price: Number(pt.p.toFixed(4)),
      maFast: Number(maFast.toFixed(4)),
      volumeEstimate: Math.round(market.volume24hr / Math.max(1, arr.length)),
    };
  });
}

export function computeRealizedVolatilityPct(history: PricePoint[]): number {
  if (history.length < 2) return 0;
  const returns: number[] = [];
  for (let i = 1; i < history.length; i++) {
    const prev = history[i - 1].price;
    const curr = history[i].price;
    if (prev > 0) {
      returns.push((curr - prev) / prev);
    }
  }
  if (returns.length === 0) return 0;
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance =
    returns.reduce((sum, r) => sum + (r - mean) ** 2, 0) / returns.length;
  return Number((Math.sqrt(variance) * 100).toFixed(2));
}

export async function fetchPolymarketMarkets(options?: {
  stressTest?: boolean;
  forceRefresh?: boolean;
}): Promise<{ markets: MarketSummary[]; sourceMode: DataSourceMode; fetchedAt: string }> {
  const stressTest = Boolean(options?.stressTest);
  if (stressTest) {
    return {
      markets: getFallbackMarkets(true),
      sourceMode: "stress_test",
      fetchedAt: new Date().toISOString(),
    };
  }

  const cacheKey = "top-markets";
  const cached = marketListCache.get(cacheKey);
  if (!options?.forceRefresh && cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  if (!options?.forceRefresh && inFlightMarketsPromise) {
    return inFlightMarketsPromise;
  }

  const runFetch = async (): Promise<MarketsPayload> => {
    try {
      const url = `${GAMMA_API_BASE}/markets?active=true&closed=false&limit=18&order=volume24hr&ascending=false`;
      const json = await fetchJsonWithTimeout(url);
      const parsed = z.array(GammaMarketSchema).parse(json);
      const normalized = parsed
        .map(normalizeGammaMarket)
        .filter((m): m is MarketSummary => m !== null && m.volume24hr > 0)
        .slice(0, 12);

      if (normalized.length === 0) {
        throw new Error("Gamma API returned zero tradeable markets");
      }

      const result: MarketsPayload = {
        markets: normalized,
        sourceMode: "live",
        fetchedAt: new Date().toISOString(),
      };
      marketListCache.set(cacheKey, { data: result, expiresAt: Date.now() + CACHE_TTL_MS });
      return result;
    } catch {
      return {
        markets: getFallbackMarkets(false),
        sourceMode: "simulated",
        fetchedAt: new Date().toISOString(),
      };
    } finally {
      inFlightMarketsPromise = null;
    }
  };

  inFlightMarketsPromise = runFetch();
  return inFlightMarketsPromise;
}

export async function fetchMarketAnalytics(
  market: MarketSummary,
  options?: { stressTest?: boolean; forceRefresh?: boolean }
): Promise<MarketAnalytics> {
  const stressTest = Boolean(options?.stressTest);
  if (stressTest) {
    return buildFallbackAnalytics(market, true);
  }

  const cached = analyticsCache.get(market.id);
  if (!options?.forceRefresh && cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  // If market came from simulated fixtures, skip remote CLOB call
  if (market.yesTokenId.startsWith("sim-")) {
    return buildFallbackAnalytics(market, false);
  }

  const inFlight = !options?.forceRefresh ? inFlightAnalyticsPromises.get(market.id) : undefined;
  if (inFlight) {
    return inFlight;
  }

  const runAnalyticsFetch = async (): Promise<MarketAnalytics> => {
    try {
      const [bookJson, historyJson] = await Promise.all([
        fetchJsonWithTimeout(`${CLOB_API_BASE}/book?token_id=${encodeURIComponent(market.yesTokenId)}`),
        fetchJsonWithTimeout(
          `${CLOB_API_BASE}/prices-history?market=${encodeURIComponent(market.yesTokenId)}&interval=1d&fidelity=60`
        ),
      ]);

      const orderBook = normalizeOrderBook(market.yesTokenId, ClobBookSchema.parse(bookJson));
      const priceHistory = normalizePriceHistory(ClobHistorySchema.parse(historyJson), market);
      const realizedVolatilityPct = computeRealizedVolatilityPct(priceHistory);

      const analytics: MarketAnalytics = {
        market: {
          ...market,
          spreadBps: orderBook.spreadBps > 0 ? orderBook.spreadBps : market.spreadBps,
        },
        orderBook:
          orderBook.bids.length > 0 && orderBook.asks.length > 0
            ? orderBook
            : buildSyntheticOrderBook(market, false),
        priceHistory,
        realizedVolatilityPct,
        sourceMode: "live",
        fetchedAt: new Date().toISOString(),
      };

      setBoundedAnalyticsCache(market.id, {
        data: analytics,
        expiresAt: Date.now() + CACHE_TTL_MS,
      });
      return analytics;
    } catch {
      return buildFallbackAnalytics(market, false);
    } finally {
      inFlightAnalyticsPromises.delete(market.id);
    }
  };

  const promise = runAnalyticsFetch();
  inFlightAnalyticsPromises.set(market.id, promise);
  return promise;
}

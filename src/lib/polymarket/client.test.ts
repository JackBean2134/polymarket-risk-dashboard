import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearPolymarketCaches,
  computeRealizedVolatilityPct,
  fetchMarketAnalytics,
  fetchPolymarketMarkets,
} from "@/lib/polymarket/client";
import type { MarketSummary, PricePoint } from "@/lib/types";

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Polymarket API client", () => {
  beforeEach(() => {
    clearPolymarketCaches();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearPolymarketCaches();
  });

  it("parses and normalizes live Gamma markets with Zod and caches within TTL", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      makeJsonResponse([
        {
          id: 101,
          question: "Will ETH hit $5,000?",
          slug: "eth-5000",
          category: "Crypto",
          outcomePrices: '["0.65", "0.35"]',
          clobTokenIds: '["tok-yes-101", "tok-no-101"]',
          volume24hr: 500000,
          liquidityNum: 120000,
          spread: 0.015,
          oneHourPriceChange: 0.03,
          oneDayPriceChange: 0.08,
          active: true,
        },
        {
          id: 102,
          question: "Zero volume should be filtered",
          clobTokenIds: '["tok-yes-102", "tok-no-102"]',
          volume24hr: 0,
        },
        {
          id: 103,
          question: "Missing token pair should be filtered",
          clobTokenIds: '["only-one-token"]',
          volume24hr: 90000,
        },
      ])
    );

    const first = await fetchPolymarketMarkets();
    const second = await fetchPolymarketMarkets();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(first.sourceMode).toBe("live");
    expect(first.markets).toHaveLength(1);
    expect(first.markets[0]).toMatchObject({
      id: "101",
      yesPrice: 0.65,
      noPrice: 0.35,
      spreadBps: 150,
      change1hPct: 3,
      change24hPct: 8,
      yesTokenId: "tok-yes-101",
      noTokenId: "tok-no-101",
    });
    expect(second.markets[0].id).toBe("101");

    await fetchPolymarketMarkets({ forceRefresh: true });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("coalesces concurrent cold-cache market requests into a single upstream fetch", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(
      async () =>
        makeJsonResponse([
          {
            id: "201",
            question: "Concurrent test market",
            outcomePrices: ["0.52", "0.48"],
            clobTokenIds: ["tok-y", "tok-n"],
            volume24hr: 10000,
          },
        ])
    );

    const [a, b, c] = await Promise.all([
      fetchPolymarketMarkets(),
      fetchPolymarketMarkets(),
      fetchPolymarketMarkets(),
    ]);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(a.markets[0].id).toBe("201");
    expect(b.markets[0].id).toBe("201");
    expect(c.markets[0].id).toBe("201");
  });

  it("degrades gracefully to simulated fixtures when Gamma API errors or returns invalid schema", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("Upstream error", { status: 502 }));

    const res = await fetchPolymarketMarkets();
    expect(res.sourceMode).toBe("simulated");
    expect(res.markets.length).toBeGreaterThan(0);
    expect(res.markets[0].yesTokenId.startsWith("sim-")).toBe(true);
  });

  it("returns stress_test markets without hitting remote APIs", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const res = await fetchPolymarketMarkets({ stressTest: true });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(res.sourceMode).toBe("stress_test");
    expect(res.markets.some((m) => m.change1hPct <= -14)).toBe(true);
  });

  it("fetches and normalizes live CLOB orderbook and price history for real markets", async () => {
    const market: MarketSummary = {
      id: "live-1",
      question: "Live CLOB test",
      slug: "live-clob-test",
      category: "Macro",
      endDate: "",
      yesPrice: 0.5,
      noPrice: 0.5,
      change1hPct: 1,
      change24hPct: 2,
      volume24hr: 100000,
      liquidity: 50000,
      spreadBps: 100,
      yesTokenId: "clob-token-1",
      noTokenId: "clob-token-2",
      active: true,
    };

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/book")) {
        return makeJsonResponse({
          bids: [
            { price: "0.49", size: "1000" },
            { price: "0.48", size: "2000" },
          ],
          asks: [
            { price: "0.51", size: "1200" },
            { price: "0.53", size: "1500" },
          ],
        });
      }
      return makeJsonResponse({
        history: [
          { t: 1700000000, p: 0.45 },
          { t: 1700003600, p: 0.48 },
          { t: 1700007200, p: 0.5 },
          { t: 1700010800, p: 0.52 },
        ],
      });
    });

    const analytics = await fetchMarketAnalytics(market);

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(analytics.sourceMode).toBe("live");
    expect(analytics.orderBook.bestBid).toBe(0.49);
    expect(analytics.orderBook.bestAsk).toBe(0.51);
    expect(analytics.orderBook.spreadBps).toBe(400);
    expect(analytics.priceHistory).toHaveLength(4);
    expect(analytics.realizedVolatilityPct).toBeGreaterThan(0);
  });

  it("computes realized volatility percentage cleanly", () => {
    const flat: PricePoint[] = [
      { timestamp: 1, label: "00:00", price: 0.5, maFast: 0.5, volumeEstimate: 100 },
      { timestamp: 2, label: "01:00", price: 0.5, maFast: 0.5, volumeEstimate: 100 },
    ];
    expect(computeRealizedVolatilityPct(flat)).toBe(0);
    expect(computeRealizedVolatilityPct(flat.slice(0, 1))).toBe(0);
  });
});

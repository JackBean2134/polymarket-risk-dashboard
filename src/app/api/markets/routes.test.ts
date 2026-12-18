import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET as getMarketsRoute } from "@/app/api/markets/route";
import { GET as getAnalyticsRoute } from "@/app/api/markets/[id]/analytics/route";
import { clearPolymarketCaches } from "@/lib/polymarket/client";

describe("Polymarket API Route Handlers", () => {
  beforeEach(() => {
    clearPolymarketCaches();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearPolymarketCaches();
  });

  it("GET /api/markets?stress=1 returns stress-test markets and preloaded top 3 analytics", async () => {
    const req = new NextRequest("http://localhost:3000/api/markets?stress=1");
    const res = await getMarketsRoute(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.sourceMode).toBe("stress_test");
    expect(body.markets.length).toBeGreaterThanOrEqual(3);
    expect(Object.keys(body.initialAnalytics)).toHaveLength(3);
  });

  it("GET /api/markets/[id]/analytics returns 200 for known market and 404 for unknown id", async () => {
    const okReq = new NextRequest(
      "http://localhost:3000/api/markets/pm-fed-rate-cut/analytics?stress=1"
    );
    const okRes = await getAnalyticsRoute(okReq, {
      params: Promise.resolve({ id: "pm-fed-rate-cut" }),
    });
    const okBody = await okRes.json();

    expect(okRes.status).toBe(200);
    expect(okBody.sourceMode).toBe("stress_test");
    expect(okBody.market.id).toBe("pm-fed-rate-cut");

    const missingReq = new NextRequest(
      "http://localhost:3000/api/markets/non-existent/analytics?stress=1"
    );
    const missingRes = await getAnalyticsRoute(missingReq, {
      params: Promise.resolve({ id: "non-existent" }),
    });
    expect(missingRes.status).toBe(404);
  });
});

import { NextRequest, NextResponse } from "next/server";
import { fetchMarketAnalytics, fetchPolymarketMarkets } from "@/lib/polymarket/client";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const stressTest = searchParams.get("stress") === "1";
  const forceRefresh = searchParams.get("refresh") === "1";

  const { markets, sourceMode, fetchedAt } = await fetchPolymarketMarkets({
    stressTest,
    forceRefresh,
  });

  // Preload analytics for the top 3 markets so initial dashboard risk evaluation is immediate
  const topMarkets = markets.slice(0, 3);
  const analyticsEntries = await Promise.all(
    topMarkets.map(async (m) => {
      const data = await fetchMarketAnalytics(m, { stressTest, forceRefresh });
      return [m.id, data] as const;
    })
  );

  return NextResponse.json({
    markets,
    initialAnalytics: Object.fromEntries(analyticsEntries),
    sourceMode,
    fetchedAt,
  });
}

import { NextRequest, NextResponse } from "next/server";
import { fetchMarketAnalytics, fetchPolymarketMarkets } from "@/lib/polymarket/client";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { searchParams } = new URL(req.url);
  const stressTest = searchParams.get("stress") === "1";
  const forceRefresh = searchParams.get("refresh") === "1";

  const { markets } = await fetchPolymarketMarkets({ stressTest, forceRefresh: false });
  const target = markets.find((m) => m.id === id);

  if (!target) {
    return NextResponse.json({ error: "Market not found" }, { status: 404 });
  }

  const analytics = await fetchMarketAnalytics(target, { stressTest, forceRefresh });
  return NextResponse.json(analytics);
}

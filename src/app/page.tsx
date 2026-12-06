import { DashboardClient } from "@/components/DashboardClient";
import { fetchMarketAnalytics, fetchPolymarketMarkets } from "@/lib/polymarket/client";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { markets, sourceMode, fetchedAt } = await fetchPolymarketMarkets();
  const topMarkets = markets.slice(0, 3);
  const analyticsEntries = await Promise.all(
    topMarkets.map(async (m) => {
      const data = await fetchMarketAnalytics(m);
      return [m.id, data] as const;
    })
  );

  return (
    <DashboardClient
      initialMarkets={markets}
      initialAnalytics={Object.fromEntries(analyticsEntries)}
      initialSourceMode={sourceMode}
      initialFetchedAt={fetchedAt}
    />
  );
}

export type DataSourceMode = "live" | "simulated" | "stress_test";

export type OutcomeSide = "YES" | "NO";

export interface MarketSummary {
  id: string;
  question: string;
  slug: string;
  category: string;
  endDate: string;
  yesPrice: number;
  noPrice: number;
  change1hPct: number;
  change24hPct: number;
  volume24hr: number;
  liquidity: number;
  spreadBps: number;
  yesTokenId: string;
  noTokenId: string;
  active: boolean;
}

export interface OrderBookLevel {
  price: number;
  size: number;
  cumulativeUsd: number;
}

export interface OrderBookSnapshot {
  tokenId: string;
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
  bestBid: number;
  bestAsk: number;
  midPrice: number;
  spreadBps: number;
  bidDepthUsd: number;
  askDepthUsd: number;
  timestamp: string;
}

export interface PricePoint {
  timestamp: number;
  label: string;
  price: number;
  maFast: number;
  volumeEstimate: number;
}

export interface MarketAnalytics {
  market: MarketSummary;
  orderBook: OrderBookSnapshot;
  priceHistory: PricePoint[];
  realizedVolatilityPct: number;
  sourceMode: DataSourceMode;
  fetchedAt: string;
}

export interface PortfolioPosition {
  id: string;
  marketId: string;
  question: string;
  side: OutcomeSide;
  shares: number;
  avgEntryPrice: number;
  currentPrice: number;
  notionalUsd: number;
  unrealizedPnlUsd: number;
  unrealizedPnlPct: number;
}

export interface RiskRuleConfig {
  maxSingleMarketExposurePct: number;
  maxSinglePositionUsd: number;
  maxSpreadBps: number;
  minBookDepthUsd: number;
  maxHourlyMovePct: number;
  stopLossDrawdownPct: number;
  maxPreTradeSlippageBps: number;
  circuitBreakerScoreThreshold: number;
}

export type AlertSeverity = "CRITICAL" | "WARNING" | "INFO";

export type RiskRuleCode =
  | "EXPOSURE_LIMIT"
  | "SPREAD_TOO_WIDE"
  | "LOW_LIQUIDITY"
  | "VOLATILITY_SPIKE"
  | "STOP_LOSS_TRIGGERED"
  | "SLIPPAGE_EXCEEDED";

export type RiskAction =
  | "MONITOR"
  | "REDUCE_POSITION"
  | "STOP_LOSS_EXIT"
  | "HALT_NEW_ORDERS";

export interface RiskAlert {
  id: string;
  marketId: string;
  marketQuestion: string;
  code: RiskRuleCode;
  severity: AlertSeverity;
  title: string;
  detail: string;
  observedValue: number;
  thresholdValue: number;
  unit: "%" | "bps" | "USD";
  recommendedAction: RiskAction;
  triggeredAt: string;
}

export interface PortfolioRiskSummary {
  totalEquityUsd: number;
  cashReserveUsd: number;
  totalExposureUsd: number;
  totalUnrealizedPnlUsd: number;
  riskScore: number;
  circuitBreakerTripped: boolean;
  circuitBreakerReason: string | null;
  criticalCount: number;
  warningCount: number;
  alerts: RiskAlert[];
}

export interface PreTradeCheckInput {
  market: MarketSummary;
  orderBook: OrderBookSnapshot;
  side: OutcomeSide;
  action: "BUY" | "SELL";
  orderSizeUsd: number;
  currentPositions: PortfolioPosition[];
  totalEquityUsd: number;
  rules: RiskRuleConfig;
  circuitBreakerTripped: boolean;
}

export interface PreTradeCheckResult {
  allowed: boolean;
  estimatedFillPrice: number;
  estimatedSlippageBps: number;
  projectedExposurePct: number;
  reasons: string[];
  warnings: string[];
}

import type {
  MarketAnalytics,
  MarketSummary,
  OrderBookLevel,
  OrderBookSnapshot,
  PortfolioPosition,
  PortfolioRiskSummary,
  PreTradeCheckInput,
  PreTradeCheckResult,
  RiskAlert,
  RiskRuleConfig,
} from "@/lib/types";

/**
 * Estimates volume-weighted execution price and slippage (in bps)
 * for a hypothetical USD order walking an orderbook side.
 */
export function estimateOrderSlippage(
  levels: OrderBookLevel[],
  referencePrice: number,
  orderSizeUsd: number
): {
  estimatedFillPrice: number;
  slippageBps: number;
  insufficientLiquidity: boolean;
} {
  if (orderSizeUsd <= 0 || levels.length === 0 || referencePrice <= 0) {
    return {
      estimatedFillPrice: referencePrice,
      slippageBps: 0,
      insufficientLiquidity: levels.length === 0,
    };
  }

  let remainingUsd = orderSizeUsd;
  let totalShares = 0;
  let spentUsd = 0;

  for (const level of levels) {
    if (remainingUsd <= 0) break;
    if (level.price <= 0 || level.size <= 0) continue;

    const levelNotional = level.price * level.size;
    const takeUsd = Math.min(remainingUsd, levelNotional);
    const takeShares = takeUsd / level.price;

    spentUsd += takeUsd;
    totalShares += takeShares;
    remainingUsd -= takeUsd;
  }

  const insufficientLiquidity = remainingUsd > 0.01;
  const estimatedFillPrice =
    totalShares > 0 ? Number((spentUsd / totalShares).toFixed(4)) : referencePrice;
  const slippageBps = Math.round(
    (Math.abs(estimatedFillPrice - referencePrice) / referencePrice) * 10000
  );

  return {
    estimatedFillPrice,
    slippageBps,
    insufficientLiquidity,
  };
}

/**
 * Recalculates position notional & unrealized PnL against the latest market prices.
 */
export function markPositionsToMarket(
  positions: PortfolioPosition[],
  marketsById: Map<string, MarketSummary>
): PortfolioPosition[] {
  return positions.map((pos) => {
    const market = marketsById.get(pos.marketId);
    if (!market) return pos;

    const currentPrice = pos.side === "YES" ? market.yesPrice : market.noPrice;
    const notionalUsd = Number((pos.shares * currentPrice).toFixed(2));
    const costBasis = pos.shares * pos.avgEntryPrice;
    const unrealizedPnlUsd = Number((notionalUsd - costBasis).toFixed(2));
    const unrealizedPnlPct =
      costBasis > 0 ? Number(((unrealizedPnlUsd / costBasis) * 100).toFixed(2)) : 0;

    return {
      ...pos,
      question: market.question,
      currentPrice,
      notionalUsd,
      unrealizedPnlUsd,
      unrealizedPnlPct,
    };
  });
}

/**
 * Evaluates market microstructure & portfolio positions against automated risk rules.
 */
export function evaluatePortfolioRisk(params: {
  markets: MarketSummary[];
  analyticsByMarketId: Record<string, MarketAnalytics>;
  positions: PortfolioPosition[];
  cashReserveUsd: number;
  rules: RiskRuleConfig;
  nowIso?: string;
}): PortfolioRiskSummary {
  const { markets, analyticsByMarketId, positions, cashReserveUsd, rules } = params;
  const nowIso = params.nowIso ?? new Date().toISOString();

  const totalExposureUsd = Number(
    positions.reduce((sum, p) => sum + p.notionalUsd, 0).toFixed(2)
  );
  const totalEquityUsd = Number((cashReserveUsd + totalExposureUsd).toFixed(2));
  const totalUnrealizedPnlUsd = Number(
    positions.reduce((sum, p) => sum + p.unrealizedPnlUsd, 0).toFixed(2)
  );

  const alerts: RiskAlert[] = [];
  const marketMap = new Map(markets.map((m) => [m.id, m]));

  // 1. Position-level risk rules (concentration + stop-loss drawdown)
  for (const pos of positions) {
    const exposurePct =
      totalEquityUsd > 0 ? Number(((pos.notionalUsd / totalEquityUsd) * 100).toFixed(2)) : 0;

    if (
      exposurePct > rules.maxSingleMarketExposurePct ||
      pos.notionalUsd > rules.maxSinglePositionUsd
    ) {
      const overPct = exposurePct > rules.maxSingleMarketExposurePct;
      alerts.push({
        id: `exp-${pos.marketId}`,
        marketId: pos.marketId,
        marketQuestion: pos.question,
        code: "EXPOSURE_LIMIT",
        severity: exposurePct > rules.maxSingleMarketExposurePct * 1.25 ? "CRITICAL" : "WARNING",
        title: "单一市场仓位集中度超限",
        detail: `当前敞口 $${pos.notionalUsd.toFixed(0)} (${exposurePct}%) 超出风控上限 (${rules.maxSingleMarketExposurePct}% / $${rules.maxSinglePositionUsd})`,
        observedValue: overPct ? exposurePct : pos.notionalUsd,
        thresholdValue: overPct ? rules.maxSingleMarketExposurePct : rules.maxSinglePositionUsd,
        unit: overPct ? "%" : "USD",
        recommendedAction: "REDUCE_POSITION",
        triggeredAt: nowIso,
      });
    }

    if (pos.unrealizedPnlPct <= -Math.abs(rules.stopLossDrawdownPct)) {
      alerts.push({
        id: `sl-${pos.marketId}`,
        marketId: pos.marketId,
        marketQuestion: pos.question,
        code: "STOP_LOSS_TRIGGERED",
        severity: "CRITICAL",
        title: "触发自动止损回撤线",
        detail: `持仓浮亏 ${pos.unrealizedPnlPct.toFixed(2)}% ($${pos.unrealizedPnlUsd.toFixed(2)})，已跌破止损阈值 -${rules.stopLossDrawdownPct}%`,
        observedValue: Number(Math.abs(pos.unrealizedPnlPct).toFixed(2)),
        thresholdValue: rules.stopLossDrawdownPct,
        unit: "%",
        recommendedAction: "STOP_LOSS_EXIT",
        triggeredAt: nowIso,
      });
    }
  }

  // 2. Market microstructure & volatility rules (spread, book depth, hourly move)
  const watchedMarketIds = new Set<string>([
    ...positions.map((p) => p.marketId),
    ...Object.keys(analyticsByMarketId),
  ]);

  for (const marketId of watchedMarketIds) {
    const market = marketMap.get(marketId);
    if (!market) continue;

    const analytics = analyticsByMarketId[marketId];
    const spreadBps = analytics?.orderBook.spreadBps ?? market.spreadBps;
    const minSideDepthUsd = analytics
      ? Math.min(analytics.orderBook.bidDepthUsd, analytics.orderBook.askDepthUsd)
      : market.liquidity;

    if (spreadBps > rules.maxSpreadBps) {
      alerts.push({
        id: `spread-${market.id}`,
        marketId: market.id,
        marketQuestion: market.question,
        code: "SPREAD_TOO_WIDE",
        severity: spreadBps > rules.maxSpreadBps * 1.5 ? "CRITICAL" : "WARNING",
        title: "买卖价差过宽（滑点风险）",
        detail: `当前盘口 Spread ${spreadBps} bps 高于阈值 ${rules.maxSpreadBps} bps，建议暂停市价单`,
        observedValue: spreadBps,
        thresholdValue: rules.maxSpreadBps,
        unit: "bps",
        recommendedAction: "HALT_NEW_ORDERS",
        triggeredAt: nowIso,
      });
    }

    if (minSideDepthUsd < rules.minBookDepthUsd) {
      alerts.push({
        id: `liq-${market.id}`,
        marketId: market.id,
        marketQuestion: market.question,
        code: "LOW_LIQUIDITY",
        severity: "WARNING",
        title: "盘口深度不足",
        detail: `最小单边盘口深度仅 $${minSideDepthUsd.toFixed(0)}，低于安全阈值 $${rules.minBookDepthUsd}`,
        observedValue: Number(minSideDepthUsd.toFixed(0)),
        thresholdValue: rules.minBookDepthUsd,
        unit: "USD",
        recommendedAction: "REDUCE_POSITION",
        triggeredAt: nowIso,
      });
    }

    const abs1hMove = Math.abs(market.change1hPct);
    if (abs1hMove >= rules.maxHourlyMovePct) {
      alerts.push({
        id: `vol-${market.id}`,
        marketId: market.id,
        marketQuestion: market.question,
        code: "VOLATILITY_SPIKE",
        severity: abs1hMove >= rules.maxHourlyMovePct * 1.4 ? "CRITICAL" : "WARNING",
        title: "1 小时隐含概率剧烈波动",
        detail: `近 1 小时价格异动 ${market.change1hPct > 0 ? "+" : ""}${market.change1hPct.toFixed(2)}%，超过阈值 ±${rules.maxHourlyMovePct}%`,
        observedValue: Number(abs1hMove.toFixed(2)),
        thresholdValue: rules.maxHourlyMovePct,
        unit: "%",
        recommendedAction: "HALT_NEW_ORDERS",
        triggeredAt: nowIso,
      });
    }
  }

  // Sort CRITICAL alerts first
  alerts.sort((a, b) => {
    const rank = { CRITICAL: 0, WARNING: 1, INFO: 2 };
    return rank[a.severity] - rank[b.severity];
  });

  const criticalCount = alerts.filter((a) => a.severity === "CRITICAL").length;
  const warningCount = alerts.filter((a) => a.severity === "WARNING").length;

  // Deterministic portfolio risk score [0..100]
  const rawScore = criticalCount * 28 + warningCount * 12;
  const riskScore = Math.min(100, rawScore);
  const circuitBreakerTripped = riskScore >= rules.circuitBreakerScoreThreshold;

  const circuitBreakerReason = circuitBreakerTripped
    ? `组合风险分 ${riskScore}/100 已触及熔断阈值 ${rules.circuitBreakerScoreThreshold}（${criticalCount} 项严重告警 / ${warningCount} 项警告），系统已自动拦截高风险新增开仓。`
    : null;

  return {
    totalEquityUsd,
    cashReserveUsd,
    totalExposureUsd,
    totalUnrealizedPnlUsd,
    riskScore,
    circuitBreakerTripped,
    circuitBreakerReason,
    criticalCount,
    warningCount,
    alerts,
  };
}

function getSideExecutionBook(
  orderBook: OrderBookSnapshot,
  market: MarketSummary,
  side: "YES" | "NO",
  action: "BUY" | "SELL"
): { levels: OrderBookLevel[]; referencePrice: number } {
  if (side === "YES") {
    const levels = action === "BUY" ? orderBook.asks : orderBook.bids;
    const referencePrice =
      action === "BUY"
        ? orderBook.bestAsk || market.yesPrice
        : orderBook.bestBid || market.yesPrice;
    return { levels, referencePrice };
  }

  // Binary complement mapping: Buying NO matches against mirrored YES bids (price = 1 - yesBid)
  // Selling NO matches against mirrored YES asks (price = 1 - yesAsk)
  const sourceLevels = action === "BUY" ? orderBook.bids : orderBook.asks;
  let cumulativeUsd = 0;
  const mirroredLevels: OrderBookLevel[] = sourceLevels.map((lvl) => {
    const complementPrice = Math.min(0.99, Math.max(0.01, Number((1 - lvl.price).toFixed(4))));
    cumulativeUsd += complementPrice * lvl.size;
    return {
      price: complementPrice,
      size: lvl.size,
      cumulativeUsd: Number(cumulativeUsd.toFixed(2)),
    };
  });

  const referencePrice = mirroredLevels[0]?.price ?? market.noPrice;
  return { levels: mirroredLevels, referencePrice };
}

/**
 * Pre-trade risk gatekeeper that validates a proposed order before submission.
 */
export function checkPreTradeOrder(input: PreTradeCheckInput): PreTradeCheckResult {
  const {
    market,
    orderBook,
    side,
    action,
    orderSizeUsd,
    currentPositions,
    totalEquityUsd,
    rules,
    circuitBreakerTripped,
  } = input;

  const reasons: string[] = [];
  const warnings: string[] = [];

  if (orderSizeUsd <= 0) {
    return {
      allowed: false,
      estimatedFillPrice: side === "YES" ? market.yesPrice : market.noPrice,
      estimatedSlippageBps: 0,
      projectedExposurePct: 0,
      reasons: ["下单金额必须大于 0 USD"],
      warnings: [],
    };
  }

  // Only BUY increases exposure; SELL is always allowed for de-risking unless liquidity is empty
  if (action === "BUY" && circuitBreakerTripped) {
    reasons.push("组合风控熔断器已触发，已拦截一切新增开仓（仅允许减仓/平仓操作）");
  }

  const { levels, referencePrice: refPrice } = getSideExecutionBook(
    orderBook,
    market,
    side,
    action
  );

  const slippage = estimateOrderSlippage(levels, refPrice, orderSizeUsd);

  if (slippage.insufficientLiquidity) {
    reasons.push("当前盘口深度不足以完全成交该笔订单，存在高滑点穿仓风险");
  }
  if (slippage.slippageBps > rules.maxPreTradeSlippageBps) {
    reasons.push(
      `预估滑点 ${slippage.slippageBps} bps 超过上限 ${rules.maxPreTradeSlippageBps} bps`
    );
  }
  if (orderBook.spreadBps > rules.maxSpreadBps) {
    if (action === "BUY") {
      reasons.push(`当前市场价差 ${orderBook.spreadBps} bps 过高（阈值 ${rules.maxSpreadBps} bps）`);
    } else {
      warnings.push(`注意：当前价差 ${orderBook.spreadBps} bps 较宽，平仓建议使用限价单`);
    }
  }

  const existingNotional = currentPositions
    .filter((p) => p.marketId === market.id)
    .reduce((sum, p) => sum + p.notionalUsd, 0);

  const projectedNotional =
    action === "BUY"
      ? existingNotional + orderSizeUsd
      : Math.max(0, existingNotional - orderSizeUsd);

  const projectedExposurePct =
    totalEquityUsd > 0 ? Number(((projectedNotional / totalEquityUsd) * 100).toFixed(2)) : 0;

  if (action === "BUY") {
    if (projectedNotional > rules.maxSinglePositionUsd) {
      reasons.push(
        `成交后该市场总敞口将达 $${projectedNotional.toFixed(0)}，超出单市场上限 $${rules.maxSinglePositionUsd}`
      );
    }
    if (projectedExposurePct > rules.maxSingleMarketExposurePct) {
      reasons.push(
        `成交后单一市场仓位占比将达 ${projectedExposurePct}%，超出上限 ${rules.maxSingleMarketExposurePct}%`
      );
    }
  }

  if (Math.abs(market.change1hPct) >= rules.maxHourlyMovePct && action === "BUY") {
    warnings.push(`市场近 1 小时波动达 ${market.change1hPct.toFixed(2)}%，建议分批限价挂单`);
  }

  return {
    allowed: reasons.length === 0,
    estimatedFillPrice: slippage.estimatedFillPrice,
    estimatedSlippageBps: slippage.slippageBps,
    projectedExposurePct,
    reasons,
    warnings,
  };
}

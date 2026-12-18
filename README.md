# Polymarket Risk & Analytics Terminal

English | [简体中文](./README.zh-CN.md)

[![CI](https://github.com/JackBean2134/polymarket-risk-dashboard/actions/workflows/ci.yml/badge.svg)](https://github.com/JackBean2134/polymarket-risk-dashboard/actions/workflows/ci.yml)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-polymarket--risk--dashboard.jackbean2134.workers.dev-F38020)](https://polymarket-risk-dashboard.jackbean2134.workers.dev)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-black)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19-61DAFB)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6)](https://www.typescriptlang.org/)
[![Cloudflare Workers](https://img.shields.io/badge/Deploy-Cloudflare%20Workers-orange)](https://polymarket-risk-dashboard.jackbean2134.workers.dev)

A real-time **Polymarket prediction market monitoring and automated risk-control terminal** built with **Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, and Recharts**, and deployed to **Cloudflare Workers** with **vinext**.

> **Live Demo**: <https://polymarket-risk-dashboard.jackbean2134.workers.dev>
>
> The demo pulls live Polymarket Gamma/CLOB data by default. For offline or unstable networks, it automatically falls back to simulated data, and a built-in Stress Test mode demonstrates the circuit breaker deterministically.

---

## Why This Project

Prediction markets can swing violently within minutes, and order books are often thin and uneven — large orders suffer heavy slippage, and manual stop-losses are slow to react. This project closes the loop from **market data ingestion → order book slippage simulation → automated risk alerts & circuit breaking → audit export** in a single dashboard.

## Key Features

### 1. Real-Time Market Data with Resilience
- Server-side aggregation of the **Polymarket Gamma API** (active markets, 24h volume, 1h/24h price changes, spread) and the **CLOB API** (bid/ask book depth, historical implied-probability series).
- Strict runtime validation with **Zod** schemas.
- **15s TTL caches** for market lists and analytics (analytics cache bounded to 64 entries), **singleflight request coalescing** so concurrent requests share one upstream fetch, and a **6s timeout** per upstream request.
- Graceful degradation: on upstream failure the client switches to deterministic **simulated data (Fallback)**; a **Stress Test mode (`?stress=1`)** generates crash scenarios to exercise the risk engine.
- Three data source modes are surfaced in the UI: `live`, `simulated`, and `stress_test`.

### 2. Quantitative Charts & Order Book Depth Visualization
- **Implied probability chart** with a 5-period moving average (MA5), 24h probability change, and — when a position exists — the cost basis line and automatic stop-loss line.
- **Cumulative CLOB depth chart** comparing bid vs. ask capital depth and the bid-ask spread (bps).
- **Responsive order book ladder** showing every price level, size, and cumulative notional, with mobile-friendly layout.

### 3. Automated Risk Engine & Pre-Trade Gatekeeper
- Pure, side-effect-free risk engine (`src/lib/risk/engine.ts`) with **6 configurable rule codes** plus a composite risk score.
- **Portfolio risk score (0–100)** computed from alert severity; once it reaches the configurable threshold the **circuit breaker trips**, halting new positions while keeping reduce/stop-loss exits available.
- **Pre-trade order check** walks the real CLOB book level by level to estimate the volume-weighted fill price and slippage (bps); blocks or warns before the order is placed.
- **YES/NO complementary mapping**: prices and books for either outcome side are mapped via `1 - price`.
- **Mark-to-market portfolio**: add manual positions, live notional / unrealized PnL updates, and one-click reduce actions.

### 4. Risk Rules & Thresholds

| Rule Code | Trigger | Default Threshold |
| --- | --- | --- |
| `EXPOSURE_LIMIT` | Single-market exposure exceeds the share cap or max single-position notional | 25% of equity / $2,500 |
| `SPREAD_TOO_WIDE` | Bid-ask spread is wider than allowed | 250 bps |
| `LOW_LIQUIDITY` | Book depth on the relevant side is too thin | $1,500 |
| `VOLATILITY_SPIKE` | 1-hour implied-probability move is abnormally large | 12% |
| `STOP_LOSS_TRIGGERED` | Position drawdown reaches the stop-loss line | 15% |
| `SLIPPAGE_EXCEEDED` | Pre-trade estimated slippage exceeds the limit | 150 bps |
| Circuit breaker | Composite portfolio risk score reaches threshold | 70 / 100 |

All thresholds are editable at runtime in the **Risk Control Panel**.

### 5. Audit & Export
- Export active risk alerts as **UTF-8 BOM CSV** (Excel-friendly) or a complete **JSON risk snapshot** (positions, rules, alerts, summary).
- Manual position entry via an **Add Position** modal.

## API Reference

| Endpoint | Query Params | Description |
| --- | --- | --- |
| `GET /api/markets` | `stress=1`, `refresh=1` | Returns `{ markets, initialAnalytics, sourceMode, fetchedAt }`. Preloads analytics for the top 3 markets so the initial dashboard risk evaluation is immediate. |
| `GET /api/markets/:id/analytics` | `stress=1`, `refresh=1` | Returns `MarketAnalytics` (`market`, `orderBook`, `priceHistory`, `realizedVolatilityPct`, `sourceMode`, `fetchedAt`) for one market. Returns `400` for a blank id and `404` for an unknown market. |

- `stress=1` switches to deterministic stress-test fixtures.
- `refresh=1` bypasses the 15s TTL cache and forces an upstream refresh.

## Tech Stack

- **Framework**: Next.js 15 (App Router, Route Handlers, `force-dynamic` SSR) — also runs on **vinext** (Vite-based Next.js runtime) for Cloudflare Workers.
- **UI**: React 19, TypeScript (strict), Tailwind CSS v4, Recharts, lucide-react.
- **Validation**: Zod.
- **Testing**: Vitest (20 unit tests across 4 suites).
- **Deployment**: Cloudflare Workers via `@vinext/cloudflare`, `@cloudflare/vite-plugin`, and the `cf` CLI.
- **CI**: GitHub Actions (`typecheck` → `test` → `build`).

## Getting Started

Requires **Node.js 22+**.

```bash
npm install

npm run dev        # Next.js dev server -> http://localhost:3000
npm run test       # Vitest unit tests (20 tests)
npm run typecheck  # tsc --noEmit (strict)
npm run build      # Next.js production build
```

### Running on vinext (Vite runtime)

```bash
npm run dev:vinext    # vite dev --port 3001 -> http://localhost:3001
npm run build:vinext  # production build for Cloudflare Workers
npm run start:vinext  # preview the built Worker locally (vite preview)
```

### Deploying to Cloudflare Workers

```bash
npx cf auth login                 # OAuth login (or set CLOUDFLARE_API_TOKEN in CI)
npm run deploy:vinext             # validates, builds, and deploys the Worker
```

- Deployment configuration lives in `cloudflare.config.ts` (Worker name `polymarket-risk-dashboard`, `vinext/server/fetch-handler` entrypoint, static assets binding) and `vite.config.ts`.
- The account must have a `workers.dev` subdomain registered; set `CLOUDFLARE_ACCOUNT_ID` if your login has access to multiple accounts.
- Current cache/image options: no shared CDN cache (`--cdn-cache=none`), no data cache, no image optimizer (`--image-optimization=none`).
- Deployed URL: <https://polymarket-risk-dashboard.jackbean2134.workers.dev>

## Testing & CI

- `src/lib/risk/engine.test.ts` — risk engine, slippage simulation, circuit breaker.
- `src/lib/risk/export.test.ts` — CSV/JSON audit export formatting.
- `src/lib/polymarket/client.test.ts` — Zod normalization, TTL cache, singleflight coalescing, fallback behavior.
- `src/app/api/markets/routes.test.ts` — market list and analytics route handlers.

GitHub Actions workflow `.github/workflows/ci.yml` runs on every push and pull request: `npm ci` → `npm run typecheck` → `npm test` → `npm run build`.

## Project Structure

```text
src/
├── app/
│   ├── api/markets/route.ts              # Market list API (aggregation + cache + top-3 analytics preload)
│   ├── api/markets/[id]/analytics/route.ts # Single-market analytics API
│   ├── layout.tsx / page.tsx             # SSR entry (force-dynamic) and global styles
│   └── globals.css
├── components/
│   ├── DashboardClient.tsx               # Dashboard state, polling, stress-test & export orchestration
│   ├── MarketCharts.tsx                  # Implied probability + MA5 / stop-loss chart, cumulative depth chart
│   ├── MarketWatchlist.tsx               # Market list, source-mode badge, stress-test toggle
│   ├── OrderBookLadder.tsx               # Responsive CLOB price-level ladder
│   ├── PortfolioTable.tsx                # Mark-to-market positions and reduce actions
│   ├── AddPositionModal.tsx              # Manual position entry modal
│   └── RiskControlPanel.tsx              # Risk alerts, pre-trade gatekeeper, editable thresholds
└── lib/
    ├── types.ts                          # Shared domain types
    ├── polymarket/
    │   ├── client.ts                     # Gamma/CLOB client: Zod validation, TTL cache, singleflight, timeout, fallback
    │   ├── fixtures.ts                   # Simulated & stress-test market data
    │   └── client.test.ts
    └── risk/
        ├── engine.ts                     # Pure risk engine: slippage, rules, scoring, circuit breaker
        ├── export.ts                     # CSV (UTF-8 BOM) / JSON audit export
        ├── engine.test.ts
        └── export.test.ts
.github/workflows/ci.yml                  # GitHub Actions CI
cloudflare.config.ts                      # Cloudflare Worker deployment config
vite.config.ts                            # vinext + Cloudflare Vite plugin config
```

## Disclaimer

This project is built for learning, portfolio demonstration, and engineering practice. It is **not financial advice** and does not place real trades. Market data comes from Polymarket's public APIs; availability and accuracy depend on upstream services.

## Related Links

- **GitHub Repository**: <https://github.com/JackBean2134/polymarket-risk-dashboard>
- **Live Demo**: <https://polymarket-risk-dashboard.jackbean2134.workers.dev>
- **中文文档**: [README.zh-CN.md](./README.zh-CN.md)
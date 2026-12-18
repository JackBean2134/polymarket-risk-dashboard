# Polymarket 预测市场实时监控与自动风控终端

[English](./README.md) | 简体中文

[![CI](https://github.com/JackBean2134/polymarket-risk-dashboard/actions/workflows/ci.yml/badge.svg)](https://github.com/JackBean2134/polymarket-risk-dashboard/actions/workflows/ci.yml)
[![在线 Demo](https://img.shields.io/badge/%E5%9C%A8%E7%BA%BF%20Demo-polymarket--risk--dashboard.jackbean2134.workers.dev-F38020)](https://polymarket-risk-dashboard.jackbean2134.workers.dev)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-black)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19-61DAFB)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6)](https://www.typescriptlang.org/)
[![Cloudflare Workers](https://img.shields.io/badge/Deploy-Cloudflare%20Workers-orange)](https://polymarket-risk-dashboard.jackbean2134.workers.dev)

基于 **Next.js 15（App Router）+ React 19 + TypeScript + Tailwind CSS v4 + Recharts** 构建的 **Polymarket 预测市场实时监控与自动风控终端**，并通过 **vinext** 部署在 **Cloudflare Workers** 上。

> **在线 Demo**：<https://polymarket-risk-dashboard.jackbean2134.workers.dev>
>
> 默认实时拉取 Polymarket Gamma / CLOB 数据；网络异常时自动降级为本地模拟数据，并内置压力测试（Stress Test）模式，用于稳定演示风控熔断效果。

---

## 项目背景

预测市场概率波动剧烈，订单簿深度不均，大额下单滑点高，人工止损往往来不及。本项目将 **行情接入 → 盘口滑点测算 → 风控告警与自动熔断 → 审计导出** 打通为一条完整闭环。

## 核心功能

### 1. 多源行情聚合与高可用容错
- 服务端代理聚合 **Polymarket Gamma API**（活跃市场、24h 成交量、1h/24h 涨跌幅、Spread）与 **CLOB API**（盘口买卖深度、历史隐含概率序列）。
- 使用 **Zod** 做严格运行时响应校验。
- **15s TTL 缓存**（分析数据缓存上限 64 条）、**Singleflight 并发请求合并**（并发请求共享同一次上游拉取，防止冷缓存击穿）以及 **6s 超时控制**。
- 异常自动降级为确定性**本地模拟数据（Fallback）**；内置**极端行情压力测试模式（`?stress=1`）**，方便离线或网络不稳时演示熔断效果。
- 界面明确标识三种数据源模式：`live`、`simulated`、`stress_test`。

### 2. 量化图表与盘口深度可视化
- **隐含概率走势图**：展示 24h 概率变化、5 周期移动均线（MA5），有持仓时叠加持仓成本线与自动止损警戒线。
- **CLOB 盘口累计深度图**：直观对比买盘（Bid）与卖盘（Ask）累计资金深度与买卖价差（bps）。
- **响应式 CLOB 逐档挂单明细表**：展示每个价位的价格、数量与累计名义金额，适配移动端。

### 3. 自动风控引擎与 Pre-Trade 下单门禁
- 无副作用的纯函数风控引擎（`src/lib/risk/engine.ts`），内置 **6 类可配置风控规则** 与组合风险评分。
- **组合风险评分（0–100）**：按告警严重度实时计算，达到阈值自动触发**熔断**，禁止新增开仓，仅保留减仓/止损平仓通道。
- **下单前检查（Pre-Trade Risk Gatekeeper）**：基于真实 CLOB 盘口逐档吃单，估算加权成交均价与滑点（bps），下单前拦截或提示风险。
- **YES / NO 二元互补盘口映射**：通过 `1 - price` 在两个方向之间换算价格与盘口。
- **实时盯市（Mark-to-Market）持仓**：支持手动添加持仓，实时更新名义金额与未实现盈亏，并支持一键减仓。

### 4. 风控规则与阈值

| 规则代码 | 触发条件 | 默认阈值 |
| --- | --- | --- |
| `EXPOSURE_LIMIT` | 单市场仓位占比或单笔持仓名义金额超限 | 账户权益 25% / $2,500 |
| `SPREAD_TOO_WIDE` | 买卖价差过宽 | 250 bps |
| `LOW_LIQUIDITY` | 对应方向盘口深度不足 | $1,500 |
| `VOLATILITY_SPIKE` | 1 小时隐含概率剧烈异动 | 12% |
| `STOP_LOSS_TRIGGERED` | 持仓回撤触及止损线 | 15% |
| `SLIPPAGE_EXCEEDED` | 下单前预估滑点超限 | 150 bps |
| 自动熔断 | 组合风险分达到阈值 | 70 / 100 |

所有阈值均可在 **风控面板（Risk Control Panel）** 中实时调整。

### 5. 审计导出与持仓管理
- 支持将当前风控告警导出为 **UTF-8 BOM CSV**（Excel 可直接打开）或完整 **JSON 风控快照**（持仓、规则、告警、汇总）。
- 通过 **添加持仓** 弹窗手动录入持仓。

## API 说明

| 接口 | 查询参数 | 说明 |
| --- | --- | --- |
| `GET /api/markets` | `stress=1`、`refresh=1` | 返回 `{ markets, initialAnalytics, sourceMode, fetchedAt }`，并预加载 Top 3 市场的分析数据，首屏即可完成风控评估。 |
| `GET /api/markets/:id/analytics` | `stress=1`、`refresh=1` | 返回单个市场的 `MarketAnalytics`（`market`、`orderBook`、`priceHistory`、`realizedVolatilityPct`、`sourceMode`、`fetchedAt`）。空 id 返回 `400`，未知市场返回 `404`。 |

- `stress=1`：切换到确定性的压力测试数据。
- `refresh=1`：跳过 15s TTL 缓存，强制刷新上游数据。

## 技术栈

- **框架**：Next.js 15（App Router、Route Handlers、`force-dynamic` SSR）；同时支持通过 **vinext**（基于 Vite 的 Next.js 运行时）运行在 Cloudflare Workers 上。
- **界面**：React 19、TypeScript（strict）、Tailwind CSS v4、Recharts、lucide-react。
- **校验**：Zod。
- **测试**：Vitest（4 个测试套件，共 20 项单元测试）。
- **部署**：Cloudflare Workers（`@vinext/cloudflare`、`@cloudflare/vite-plugin`、`cf` CLI）。
- **CI**：GitHub Actions（`typecheck` → `test` → `build`）。

## 本地运行

需要 **Node.js 22+**。

```bash
npm install

npm run dev        # 启动 Next.js 开发服务 -> http://localhost:3000
npm run test       # 运行 Vitest 单元测试（20 项）
npm run typecheck  # tsc --noEmit 严格类型检查
npm run build      # Next.js 生产构建
```

### 使用 vinext（Vite 运行时）

```bash
npm run dev:vinext    # vite dev --port 3001 -> http://localhost:3001
npm run build:vinext  # 构建 Cloudflare Workers 生产产物
npm run start:vinext  # 本地预览构建后的 Worker 产物（vite preview）
```

### 部署到 Cloudflare Workers

```bash
npx cf auth login                 # OAuth 登录（CI 中可使用 CLOUDFLARE_API_TOKEN）
npm run deploy:vinext             # 校验、构建并部署 Worker
```

- 部署配置位于 `cloudflare.config.ts`（Worker 名称 `polymarket-risk-dashboard`、入口 `vinext/server/fetch-handler`、静态资源绑定）与 `vite.config.ts`。
- 账号需要先注册 `workers.dev` 子域；若登录账号可访问多个 Cloudflare 账号，请设置 `CLOUDFLARE_ACCOUNT_ID`。
- 当前缓存与图片优化选项：不启用共享 CDN 缓存（`--cdn-cache=none`）、不启用数据缓存、不启用图片优化（`--image-optimization=none`）。
- 线上地址：<https://polymarket-risk-dashboard.jackbean2134.workers.dev>

## 测试与 CI

- `src/lib/risk/engine.test.ts` — 风控引擎、滑点模拟、熔断逻辑。
- `src/lib/risk/export.test.ts` — CSV / JSON 审计导出格式。
- `src/lib/polymarket/client.test.ts` — Zod 归一化、TTL 缓存、Singleflight 合并、回退逻辑。
- `src/app/api/markets/routes.test.ts` — 市场列表与分析接口路由。

GitHub Actions 工作流 `.github/workflows/ci.yml` 在每次 push 与 pull request 时执行：`npm ci` → `npm run typecheck` → `npm test` → `npm run build`。

## 项目目录结构

```text
src/
├── app/
│   ├── api/markets/route.ts              # 市场列表 API（聚合 + 缓存 + Top 3 分析预加载）
│   ├── api/markets/[id]/analytics/route.ts # 单市场分析 API
│   ├── layout.tsx / page.tsx             # SSR 首屏入口（force-dynamic）与全局样式
│   └── globals.css
├── components/
│   ├── DashboardClient.tsx               # 主控台状态、轮询、压力测试与导出编排
│   ├── MarketCharts.tsx                  # 概率走势图（MA5 / 止损线）与累计深度图
│   ├── MarketWatchlist.tsx               # 市场监控列表、数据源标识、压力测试开关
│   ├── OrderBookLadder.tsx               # 响应式 CLOB 逐档挂单明细表
│   ├── PortfolioTable.tsx                # 实时盯市持仓与减仓操作
│   ├── AddPositionModal.tsx              # 手动添加持仓弹窗
│   └── RiskControlPanel.tsx              # 告警列表、下单拦截校验、阈值调节
└── lib/
    ├── types.ts                          # 共享领域类型
    ├── polymarket/
    │   ├── client.ts                     # Gamma/CLOB 客户端：Zod 校验、TTL 缓存、Singleflight、超时、降级
    │   ├── fixtures.ts                   # 模拟数据与压力测试数据
    │   └── client.test.ts
    └── risk/
        ├── engine.ts                     # 纯函数风控引擎：滑点、规则、评分、熔断
        ├── export.ts                     # CSV（UTF-8 BOM）/ JSON 审计导出
        ├── engine.test.ts
        └── export.test.ts
.github/workflows/ci.yml                  # GitHub Actions CI
cloudflare.config.ts                      # Cloudflare Worker 部署配置
vite.config.ts                            # vinext + Cloudflare Vite 插件配置
```

## 免责声明

本项目用于学习、作品展示与工程实践，**不构成任何投资建议**，也不会执行真实交易。行情数据来自 Polymarket 公开 API，可用性与准确性取决于上游服务。

## 相关链接

- **GitHub 仓库**：<https://github.com/JackBean2134/polymarket-risk-dashboard>
- **在线 Demo**：<https://polymarket-risk-dashboard.jackbean2134.workers.dev>
- **English README**: [README.md](./README.md)
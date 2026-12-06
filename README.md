# Polymarket Risk & Analytics Terminal

基于 **Next.js 15 + TypeScript + Tailwind CSS + Recharts** 构建的 Polymarket 预测市场实时监控与自动风控终端。

## 核心功能

1. **Polymarket 市场实时数据接入与降级容错**
   - 服务端代理聚合 Gamma API（活跃市场、24h 成交量、1h/24h 涨跌幅、Spread）与 CLOB API（盘口买卖深度、历史隐含概率序列）。
   - 使用 **Zod** 做严格运行时响应校验，配合 15s TTL 服务端缓存降低上游频控风险。
   - 内置**离线演示回退（Fallback）**与**极端行情压力测试模式（Stress Test）**，方便无外网环境下稳定演示熔断效果。

2. **量化图表与盘口深度可视化**
   - **隐含概率走势 & 均线 / 止损警戒线图**：展示 24h 概率变化、5 周期移动均线（MA5），并在有持仓时叠加显示持仓成本线与自动止损线。
   - **CLOB 盘口累计深度图**：直观对比买盘（Bid）与卖盘（Ask）累计资金深度与买卖价差（bps）。

3. **自动风控引擎与 Pre-Trade 下单拦截器**
   - **5 大可配置风控规则**：
     - 单市场最大仓位占比 & 最大名义敞口（`EXPOSURE_LIMIT`）
     - 盘口价差过宽拦截（`SPREAD_TOO_WIDE`）
     - 盘口最小深度检查（`LOW_LIQUIDITY`）
     - 1 小时隐含概率剧烈异动预警（`VOLATILITY_SPIKE`）
     - 持仓回撤自动止损触发（`STOP_LOSS_TRIGGERED`）
   - **组合风险评分与自动熔断器**：综合告警严重度实时计算 `0–100` 风险分，触及阈值自动熔断禁止新增开仓（仅保留减仓/止损通道）。
   - **下单前滑点模拟与拦截（Pre-Trade Risk Gatekeeper）**：按当前真实 CLOB 盘口逐档吃单模拟预估成交均价与滑点（bps），支持 YES / NO 互补盘口映射。

## 本地运行与测试

```bash
npm install
npm run test       # 运行 Vitest 风控引擎单元测试
npm run typecheck  # TypeScript 严格类型检查
npm run dev        # 启动本地开发服务 http://localhost:3000
```

## 项目目录结构

```text
src/
├── app/
│   ├── api/markets/           # Polymarket 数据聚合与缓存 API 路由
│   ├── layout.tsx / page.tsx  # SSR 首屏加载与全局样式
├── components/
│   ├── DashboardClient.tsx    # 主控台状态与交互逻辑
│   ├── MarketCharts.tsx       # 概率走势图与 CLOB 深度图
│   ├── MarketWatchlist.tsx    # 市场监控列表与状态筛选
│   ├── PortfolioTable.tsx     # 实时盯市持仓与减仓操作
│   └── RiskControlPanel.tsx   # 告警列表、下单拦截校验、风控阈值调节
└── lib/
    ├── polymarket/            # Gamma/CLOB API 客户端与压力测试数据生成
    └── risk/                  # 纯函数风控引擎与 Vitest 单元测试
```

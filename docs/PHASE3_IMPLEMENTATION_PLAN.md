# AdPilot — Phase 3 Implementation Plan: Real Unit Economics (Profit, POAS, AOV), CPM/CPC Visibility, Full GA4 Integration & Live-Mode Readiness

> **Status: COMPLETED (`M3-1` through `M3-6` implemented, followed by migrations `0008` & `0009`)**
> **Target Business Website:** `https://www.globalbrand.com.bd/`
> **Stack:** TypeScript (`strict`), NestJS + Prisma + PostgreSQL 16 (`apps/api`), React 18 + Vite + React Router 6 (`apps/web`), Zod (`packages/shared`)
> **Audience:** Historical implementation blueprint for Phase 3 (`M3-1` through `M3-6`)
> **Prerequisites to read before starting any milestone:**
> `AGENTS.MD`, `.agents/rules/backend.md`, `.agents/rules/frontend.md`, `docs/ARCHITECTURE.md`, `docs/DATA_MODEL.md`, and `docs/API.md`.

---

## 0. How to Execute This Plan (For Another Model)

**Execute one milestone per chat/PR in strict sequential order: `M3-1` → `M3-2` → `M3-3` → `M3-4` → `M3-5` → `M3-6`.** Do not attempt to implement multiple milestones in a single pass.

### Copy-Paste Prompt Template Per Milestone
> *"Read `AGENTS.MD`, `.agents/rules/backend.md`, `.agents/rules/frontend.md`, and `docs/PHASE3_IMPLEMENTATION_PLAN.md`. Implement **Milestone M3-X only**. Obey all Golden Rules (zero `any`, BigInt micros serialized as string, all external HTTP/SDK strictly inside `apps/api/src/adapters/`, all writes through `GuardedWriteExecutor` + `audit_log`, PAUSED-first creation, zero real network calls in tests, no new npm packages without asking). Run all verification gates before reporting done."*

### Required Workspace Shell Prefix
Node and `pnpm` require the NVM binary directory in `PATH` and Corepack download prompts disabled:
```bash
export PATH="/home/rumon/.nvm/versions/node/v24.19.0/bin:$PATH"
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
```

### Verification Gate After EVERY Milestone
```bash
export PATH="/home/rumon/.nvm/versions/node/v24.19.0/bin:$PATH" COREPACK_ENABLE_DOWNLOAD_PROMPT=0
pnpm --filter @adpilot/shared build
pnpm -r run typecheck
pnpm -r run lint
pnpm --filter @adpilot/shared run test
pnpm --filter @adpilot/api run test
pnpm --filter @adpilot/api run test:e2e
pnpm --filter @adpilot/web run build
```

And run the architectural hygiene checks:
```bash
grep -rn ": any\|as any" apps/api/src apps/web/src packages/shared/src   # must be empty
grep -rn "parseFloat\|Number(.*Micros" apps/web/src                      # must be empty
grep -rn "fetch(" apps/web/src --exclude-dir=api                         # must be empty
```

### Scope Matrix (In Scope Now vs. Explicitly Deferred)

| Area | Status in Phase 3 (`M3-1`–`M3-6`) | Notes |
| :--- | :--- | :--- |
| **Google Ads (`v26` configurable) & Meta Ads (`v26.0` configurable)** | **In Scope (`M3-2`)** | Harden live-mode startup & credential vault resolution, fix Meta multi-currency minor units, enable multi-currency FX (`USD` ads + `BDT` store orders), and ensure switching `MODE=live` with real credentials works seamlessly. (`MODE=demo` remains the safe default.) |
| **Google Analytics 4 (`GA4 Data API v1beta`)** | **In Scope (`M3-3`, `M3-6`)** | Full integration: encrypted credentials + connection diagnostics, daily traffic/acquisition sync, landing-page sync, 5-step funnel sync, 6-hour scheduler, and full GA4 frontend tab. |
| **Orders, SKU COGS & Unit Economics (`Profit`, `Net Margin`, `POAS`, `AOV`)** | **In Scope (`M3-1`, `M3-4`, `M3-5`, `M3-6`)** | WooCommerce-ready `products`, `orders`, and `order_items` schema, order `status` filtering (`CANCELLED` / `REFUNDED` / `FAILED` excluded from recognized revenue & CAPI), and full Unit Economics math & UI. |
| **Stack-wide `CPM`, `CPC`, `CTR`, `ROAS`, `CPA` Visibility** | **In Scope (`M3-1`, `M3-4`, `M3-5`)** | Add `cpmMicros` end-to-end; surface `CPM`, `CPC`, `ROAS`, `CTR`, `CPA`, `Conv. Value` across Overview, Channel tables, Search Terms, Meta Creatives, and `/campaigns/:id`. |
| **Fake AI / Recommendations & Approvals Inbox** | **Preserved + Labeled (`M3-2`, `M3-5`)** | **Do NOT remove.** Keep `/api/v1/ai/recommendations` and `/approvals` intact for the future AI agent phase. Fix `DraftPublisherService` so `BUDGET_CHANGE` and `STATUS_CHANGE` drafts actually execute when approved/published, and add clear UI banners stating Recommendations are currently a **Non-AI Rule-Based Demo Preview (`DETERMINISTIC_RULES_V1`)**. |
| **WooCommerce REST Pull Adapter** | **Deferred (Future Phase)** | Do **not** build `apps/api/src/adapters/woocommerce/` yet. The `products`, `orders`, and `order_items` tables added in `M3-1`/`M3-4` are designed so WooCommerce plugs in later with zero schema migration. |
| **Real LLM / Autonomous AI Agent** | **Deferred (Future Phase)** | Do **not** add LLM SDKs or autonomous execution loops now. Keep existing deterministic rules & approval pipeline intact with honest preview labeling. |

---

## 1. Architectural Rationale: Why `orders`, `products`, and `order_items` Are Needed Now

Even though WooCommerce pull sync is deferred, **PostgreSQL must store `orders`, `order_items`, and `products` (`unitCogsMicros`) right now** because:
1. **Ad platforms and GA4 lack unit-economics truth:** Meta Ads, Google Ads, and GA4 never know your wholesale/manufacturing product cost (COGS), courier/delivery expense, COD/payment gateway fees, coupon discounts, or whether a Cash-on-Delivery order was cancelled or returned 3 days later.
2. **Required metrics depend on first-party order lines:** `AOV`, `Net Revenue`, `Gross Profit`, `Net Profit (after Ad Spend)`, `Gross/Net Margin %`, `POAS (Profit on Ad Spend)`, and cancelled-order exclusion cannot be computed without these tables.
3. **Zero-rewrite path to WooCommerce later:**
   - **Today (`M3-1`–`M3-6`):** `seed-demo.ts` populates realistic tech/electronics SKUs and orders in `MODE=demo`. In `MODE=live`, orders and SKU costs enter via `POST /api/v1/webhooks/orders`, `PATCH /api/v1/webhooks/orders/:externalId`, and `PUT /api/v1/products/cogs` (plus the Settings UI).
   - **Later:** Adding `apps/api/src/adapters/woocommerce/` only pulls Woo orders and products into these **exact same tables** — zero database migration or analytics/UI rewrite required.

---

## 2. Milestone `M3-1` — PostgreSQL Schema (`0007_unit_economics_and_full_ga4`) & Shared Zod Schemas

**Goal:** Establish the database schema, check constraints, money helpers, and shared Zod contracts before writing service or UI logic.

### 2.1 Prisma Schema & Migration
Edit `apps/api/prisma/schema.prisma` and create `apps/api/prisma/migrations/20261204150000_0007_unit_economics_and_full_ga4/migration.sql`:

1. **New Enums:**
   - `OrderStatus`: `PENDING`, `PROCESSING`, `COMPLETED`, `CANCELLED`, `REFUNDED`, `FAILED`.
   - `MarketingProvider`: `GA4`, `GSC`. *(Keep `Platform` enum strictly `GOOGLE | META` so `PLATFORM_CAPABILITIES` and ad-adapter contracts remain clean.)*

2. **Extend `Order` (`@@map("orders")`):**
   - `status OrderStatus @default(COMPLETED)`
   - `grossRevenueMicros BigInt @default(0)` (`CHECK ("grossRevenueMicros" >= 0)`)
   - `discountMicros BigInt @default(0)` (`CHECK ("discountMicros" >= 0)`)
   - `shippingChargedMicros BigInt @default(0)` (`CHECK ("shippingChargedMicros" >= 0)`)
   - `taxMicros BigInt @default(0)` (`CHECK ("taxMicros" >= 0)`)
   - `refundedMicros BigInt @default(0)` (`CHECK ("refundedMicros" >= 0)`)
   - `revenueMicros BigInt` *(existing column kept for backward compatibility; stores Net Recognized Revenue = `MAX(0, grossRevenueMicros - discountMicros + shippingChargedMicros - refundedMicros)`)*
   - `cogsMicros BigInt @default(0)` (`CHECK ("cogsMicros" >= 0)`)
   - `isEstimatedCogs Boolean @default(false)`
   - `shippingCostMicros BigInt @default(0)` (`CHECK ("shippingCostMicros" >= 0)`)
   - `paymentFeeMicros BigInt @default(0)` (`CHECK ("paymentFeeMicros" >= 0)`)
   - `grossProfitMicros BigInt @default(0)` *(**signed** `BigInt`: `revenueMicros - cogsMicros - shippingCostMicros - paymentFeeMicros` — **DO NOT** add a `>= 0` CHECK constraint because orders with heavy discounts/refunds/shipping can have negative gross profit!)*
   - Index: `@@index([status, orderedAt])`

3. **New Model `Product` (`@@map("products")`):**
   - `id String @id @default(uuid())`
   - `sku String @unique`
   - `name String`
   - `currency String @default("USD")`
   - `priceMicros BigInt` (`CHECK ("priceMicros" >= 0)`)
   - `unitCogsMicros BigInt` (`CHECK ("unitCogsMicros" >= 0)`)
   - `isActive Boolean @default(true)`
   - `createdAt DateTime @default(now()) @db.Timestamptz(3)`
   - `updatedAt DateTime @updatedAt @db.Timestamptz(3)`

4. **New Model `OrderItem` (`@@map("order_items")`):**
   - `id String @id @default(uuid())`
   - `orderId String` (FK → `orders.id` `ON DELETE CASCADE`)
   - `productId String?` (FK → `products.id` `ON DELETE SET NULL`)
   - `sku String`
   - `name String`
   - `quantity Int` (`CHECK (quantity > 0)`)
   - `unitPriceMicros BigInt` (`CHECK >= 0`)
   - `unitCogsMicros BigInt` (`CHECK >= 0`)
   - `discountMicros BigInt @default(0)` (`CHECK >= 0`)
   - `lineNetMicros BigInt` (`CHECK >= 0`)
   - `lineCogsMicros BigInt` (`CHECK >= 0`)
   - Index: `@@index([orderId])`, `@@index([sku])`

5. **New Model `MarketingIntegration` (`@@map("marketing_integrations")`):**
   - `id String @id @default(uuid())`
   - `provider MarketingProvider @unique`
   - `label String`
   - `mode Mode @default(DEMO)`
   - `status ConnectionStatus @default(PENDING)`
   - `externalPropertyId String?` *(GA4 `propertyId` or GSC `siteUrl`)*
   - `encryptedCredentials String?` *(encrypted via `TokenVaultService`)*
   - `grantedScopes Json?`
   - `lastCheckedAt DateTime? @db.Timestamptz(3)`
   - `lastSyncedAt DateTime? @db.Timestamptz(3)`
   - `lastError String?`
   - `updatedAt DateTime @updatedAt @db.Timestamptz(3)`

6. **New Model `Ga4TrafficDaily` (`@@map("ga4_traffic_daily")`):**
   - `id String @id @default(uuid())`
   - `propertyId String`
   - `date DateTime @db.Date`
   - `sessionSource String`
   - `sessionMedium String`
   - `sessionCampaignName String`
   - `defaultChannelGroup String`
   - `deviceCategory String`
   - `sessions Int @default(0)`
   - `totalUsers Int @default(0)`
   - `newUsers Int @default(0)`
   - `engagedSessions Int @default(0)`
   - `bounceRate Decimal @default(0) @db.Decimal(6, 4)`
   - `avgSessionDurationSec Decimal @default(0) @db.Decimal(10, 2)`
   - `eventCount Int @default(0)`
   - `conversions Decimal @default(0) @db.Decimal(18, 4)`
   - `purchaseRevenueMicros BigInt @default(0)`
   - `currency String @default("USD")`
   - `syncedAt DateTime @default(now()) @db.Timestamptz(3)`
   - Unique: `@@unique([propertyId, date, sessionSource, sessionMedium, sessionCampaignName, deviceCategory])`
   - Index: `@@index([date])`

7. **New Model `Ga4LandingPageDaily` (`@@map("ga4_landing_pages_daily")`):**
   - `id String @id @default(uuid())`
   - `propertyId String`
   - `date DateTime @db.Date`
   - `landingPage String`
   - `sessionSourceMedium String`
   - `deviceCategory String`
   - `sessions Int @default(0)`
   - `totalUsers Int @default(0)`
   - `engagedSessions Int @default(0)`
   - `bounceRate Decimal @default(0) @db.Decimal(6, 4)`
   - `avgSessionDurationSec Decimal @default(0) @db.Decimal(10, 2)`
   - `conversions Decimal @default(0) @db.Decimal(18, 4)`
   - `purchaseRevenueMicros BigInt @default(0)`
   - `currency String @default("USD")`
   - `syncedAt DateTime @default(now()) @db.Timestamptz(3)`
   - Unique: `@@unique([propertyId, date, landingPage, sessionSourceMedium, deviceCategory])`
   - Index: `@@index([date])`

8. **New Model `ExchangeRate` (`@@map("exchange_rates")`):**
   - `id String @id @default(uuid())`
   - `fromCurrency String`
   - `toCurrency String`
   - `rateMicros BigInt` *(value of 1 unit of `fromCurrency` in `toCurrency` micros, e.g., `1 USD = 120_000_000n BDT`; `CHECK ("rateMicros" > 0)`)*
   - `updatedAt DateTime @updatedAt @db.Timestamptz(3)`
   - Unique: `@@unique([fromCurrency, toCurrency])`

### 2.2 Shared Schemas & Money Utilities (`packages/shared/src/`)
1. **`schemas.ts` & `money.ts` (+ `money.spec.ts`):**
   - Add `SignedMicrosStringSchema = z.string().regex(/^-?\d+$/, 'Signed money micros must be an integer string')`.
   - Add `parseSignedMicros(raw: string): bigint` and `formatSignedMoney(micros: bigint, currency: string): string` (formats negative profit as `-$142.50` rather than `$-142.50`).
   - Add `OrderStatusSchema` and `MarketingProviderSchema`.
2. **`analytics.schemas.ts`:**
   - Add `cpmMicros: MicrosStringSchema` to: `MetricTotalsSchema`, `OverviewResponseSchema.byPlatform`, `CampaignTableRowSchema.metrics`, `TimeseriesPointSchema`, `BreakdownRowSchema`, `CreativeItemSchema.metrics`, and `CampaignsAnalyticsQuerySchema.sortBy` (`'cpmMicros'`).
   - Enrich `SearchTermsResponseSchema`: add top-level `currency: CurrencyCodeSchema` and per-row `conversionValueMicros`, `ctr`, `cpcMicros`, `cpmMicros`, `cpaMicros`, `roas`.
   - Enrich `CreativeFatigueResponseSchema`: add top-level `currency: CurrencyCodeSchema`.
   - Add `UnitEconomicsSummarySchema`:
     - `validOrders`, `cancelledOrders`, `refundedOrders` (`int`), `cancellationRatePct` (`number`)
     - `grossRevenueMicros`, `discountMicros`, `shippingChargedMicros`, `refundedMicros`, `netRevenueMicros` (`MicrosStringSchema`)
     - `cogsMicros`, `shippingCostMicros`, `paymentFeeMicros`, `adSpendMicros`, `aovMicros`, `ncacMicros` (`MicrosStringSchema`)
     - `grossProfitMicros`, `netProfitMicros` (`SignedMicrosStringSchema`)
     - `grossMarginPct`, `netMarginPct`, `mer`, `poas` (`number`)
     - `newCustomers` (`int`), `hasEstimatedCogs` (`boolean`)
   - Attach optional/required `unitEconomics: UnitEconomicsSummarySchema` to `OverviewResponseSchema` and `CrossChannelResponseSchema`.
   - Add `grossProfitMicros: SignedMicrosStringSchema` and `poas: z.number()` to `AttributionResponseSchema.channels`.
3. **`ingestion.schemas.ts`:**
   - Add `IngestOrderLineItemSchema` (`sku`, `name`, `quantity`, `unitPriceMicros`, `unitCogsMicros?`, `discountMicros?`).
   - Extend `IngestOrderItemSchema` (keep all new fields optional with safe defaults so existing tests/webhooks remain 100% compatible): `status?`, `grossRevenueMicros?`, `discountMicros?`, `shippingChargedMicros?`, `taxMicros?`, `refundedMicros?`, `cogsMicros?`, `shippingCostMicros?`, `paymentFeeMicros?`, `items?: IngestOrderLineItemSchema[]`.
   - Add `UpdateOrderStatusRequestSchema`, `ProductCogsItemSchema`, `UpsertProductsCogsRequestSchema`, `ProductsListResponseSchema`.
4. **`phase2.schemas.ts`:**
   - **Keep all existing `Recommendation*` schemas untouched.**
   - Add `Ga4OverviewQuerySchema`, `Ga4OverviewResponseSchema`, `Ga4LandingPagesQuerySchema`, `Ga4LandingPagesResponseSchema`, `SyncGa4FullRequestSchema`, `SyncGa4FullResponseSchema`.
   - Add `MarketingIntegrationItemSchema`, `UpsertMarketingIntegrationRequestSchema`, `MarketingConnectionDiagnosticSchema`, `ExchangeRateItemSchema`, `UpsertExchangeRateRequestSchema`.
5. **Milestone `M3-1` Verification:**
   - Run `prisma migrate deploy && prisma generate`.
   - Add tests in `apps/api/test/prisma-invariants.integration-spec.ts` proving negative `grossProfitMicros` inserts cleanly while negative `cogsMicros` is rejected by DB constraints.

---

## 3. Milestone `M3-2` — Live-Mode Hardening (Google & Meta), Multi-Currency FX & Complete Draft Execution

**Goal:** Guarantee that switching `MODE=live` with real Google Ads & Meta Ads credentials works without hidden boot errors, currency bugs, or dead-end draft kinds.

### 3.1 Environment & Live-Mode Security (`apps/api/src/common/config/env.config.ts` & `app.setup.ts`)
1. Add env keys in `env.config.ts`:
   - `WORKSPACE_CURRENCY` (default `'USD'`)
   - `DEFAULT_COGS_PCT` (`0..100`, default `60`)
   - `GA4_CLIENT_ID`, `GA4_CLIENT_SECRET` (optional)
   - `CORS_ORIGINS` (optional comma-separated list; in `app.setup.ts`, if `CORS_ORIGINS` is set use that allowlist, otherwise reflect origin in `demo`/`sandbox` and keep safe fallback).
2. Fix `validateEnvConfig` for `MODE=live`:
   - Require `ENCRYPTION_KEY` (32-byte base64) and `JWT_SECRET` (min 32 chars).
   - Default `AUTH_ALLOW_STATIC_API_TOKEN` to `'false'` when `MODE=live` and unset (explicit `'true'` still works for automated scripts if configured).
   - **Remove the boot-time error when `GOOGLE_ADS_*` / `META_*` env vars are empty in `MODE=live`:** encrypted credentials can be stored per-connection in PostgreSQL (`connections.encryptedCredentials` via `TokenVaultService`) and entered from the UI (`/ops/connections`). `AdapterFactory.resolveGoogleCredentials` / `resolveMetaCredentials` continue to throw `ConnectionUnavailableError` at call time if neither DB credentials nor `.env` credentials exist.
   - Update `apps/api/src/common/config/env.config.spec.ts` accordingly.

### 3.2 Meta Currency Minor-Unit Precision (`apps/api/src/adapters/meta/`)
- In `meta.normalizer.ts`: update `metaMinorUnitsToMicros(minorUnitsStr, currency)` and `microsToMetaMinorUnits(micros, currency)` to respect currency decimal exponents:
  - 0-decimal currencies (`JPY`, `KRW`, `VND`, etc.): multiplier `1_000_000n`
  - 2-decimal currencies (`USD`, `BDT`, `EUR`, `GBP`, etc.): multiplier `10_000n`
  - 3-decimal currencies (`BHD`, `KWD`, `OMR`, `JOD`): multiplier `1_000n`
- Pass `account.currency` in `meta.adapter.ts` wherever budgets are normalized or mutated. Add contract tests in `apps/api/test/adapters-contract.spec.ts`.

### 3.3 Complete Draft Publisher for `BUDGET_CHANGE` & `STATUS_CHANGE`
- In `apps/api/src/modules/campaigns/draft-publisher.service.ts`:
  - Currently `publish()` throws `Unsupported draft kind for publish` for `BUDGET_CHANGE` and `STATUS_CHANGE` (the exact draft kinds created by `/api/v1/ai/recommendations/:id/create-draft`).
  - Implement inside `GuardedWriteExecutor.run`:
    - `publishBudgetChangeDraft`: verifies target campaign exists on the draft's account, runs `GuardrailsService` max daily budget & max `%` change check, calls `adapter.updateCampaignBudget`, updates `campaigns.dailyBudgetMicros`, and marks draft `PUBLISHED`.
    - `publishStatusChangeDraft`:
      - If `payload.action === 'ADD_NEGATIVE_KEYWORDS'`, calls `adapter.addNegativeKeywords` and upserts `negative_keywords`, then marks draft `PUBLISHED`.
      - If `payload.keywordText` is present on Google, pauses/updates the keyword status (or records clear validation error if missing).
      - Otherwise updates campaign/ad-group/ad status (`adapter.updateCampaignStatus` / `updateAdGroupStatus` / `updateAdStatus`) and updates local DB + draft status `PUBLISHED`.
  - Add e2e assertions in `apps/api/test/draft-publish.e2e-spec.ts` for publishing `BUDGET_CHANGE` and `STATUS_CHANGE` drafts (including guardrail block on oversized budget change).

### 3.4 Exchange Rates API (`apps/api/src/modules/connections/` or `guardrails/`)
- Add `GET /api/v1/settings/exchange-rates` and `PUT /api/v1/settings/exchange-rates` (`@Roles('ADMIN')`, audited via `AuditService`) backed by `exchange_rates`.
- Seed default `USD <-> BDT` rate (`1 USD = 120.00 BDT` = `120_000_000n` micros) in `seed-demo.ts`.

---

## 4. Milestone `M3-3` — Full GA4 Data API v1beta Integration (`apps/api`)

**Goal:** Upgrade GA4 from funnel-only counts to full traffic acquisition, engagement, landing page, and connection diagnostics support in both `DEMO` and `LIVE` modes.

### 4.1 Expand `Ga4DataClient` (`apps/api/src/adapters/google-marketing/`)
1. Update `WebAnalyticsSource` in `marketing-sources.ts` and `Ga4DataClient` in `ga4.client.ts` (all HTTP calls strictly inside `adapters/google-marketing/` using `PlatformHttpClient`, `TokenBucketRateLimiter`, `CircuitBreaker`, `withRetry`, and `ApiCallLogWriter`):
   - `checkConnection(propertyIdOverride?)`: refreshes OAuth2 token, calls `properties/{propertyId}:runReport` (`dateRanges: [{ startDate: 'yesterday', endDate: 'yesterday' }]`, `metrics: [{ name: 'sessions' }]`, `limit: 1`), and returns `{ ok, propertyId, grantedScopes, tokenExpiresAt, whatToFix }`.
   - `fetchTrafficAcquisition(from, to, propertyIdOverride?)`: queries `:runReport` with dimensions `['date', 'sessionSource', 'sessionMedium', 'sessionCampaignName', 'sessionDefaultChannelGroup', 'deviceCategory']` and metrics `['sessions', 'totalUsers', 'newUsers', 'engagedSessions', 'bounceRate', 'averageSessionDuration', 'eventCount', 'conversions', 'purchaseRevenue']`. Paginate using `limit: 10000` + `offset` until `rows.length < pageSize`. Convert `purchaseRevenue` via `decimalStringToMicros`.
   - `fetchLandingPages(from, to, propertyIdOverride?)`: queries `:runReport` with dimensions `['date', 'landingPagePlusQueryString', 'sessionSourceMedium', 'deviceCategory']` and metrics `['sessions', 'totalUsers', 'engagedSessions', 'bounceRate', 'averageSessionDuration', 'conversions', 'purchaseRevenue']` (paginated).
   - Keep `fetchFunnelSteps(from, to, propertyIdOverride?)` unchanged.
2. Add zero-network contract tests for `checkConnection`, `fetchTrafficAcquisition`, and `fetchLandingPages` (including pagination and 401/403 mapping) in `apps/api/test/phase2-clients-contract.spec.ts`.

### 4.2 Deterministic Demo Generators (`apps/api/src/adapters/mock/generator/phase2-mock.generator.ts`)
- Add `generateDemoGa4Traffic(from, to, campaigns)` and `generateDemoGa4LandingPages(from, to)`:
  - Correlate paid `google / cpc` and `meta / paid_social` campaigns with existing mock campaign names, plus `google / organic`, `(direct) / (none)`, and `referral`.
  - Include realistic `globalbrand.com.bd` URLs (`/`, `/laptops/asus-vivobook-15`, `/networking/tp-link-archer-ax55`, `/monitors/lg-ultragear-27`, `/checkout`).

### 4.3 Marketing Connections Endpoints (`apps/api/src/modules/connections/`)
- `GET /api/v1/connections/marketing` — list `GA4` and `GSC` rows from `marketing_integrations` (auto-creating default `DEMO` entries if missing when `MODE=demo`).
- `PUT /api/v1/connections/marketing/:provider` (`@Roles('ADMIN')`, audited) — save `mode`, `externalPropertyId`, and `TokenVaultService`-encrypted `{ clientId, clientSecret, refreshToken }`.
- `POST /api/v1/connections/marketing/:provider/test` (`@Roles('ADMIN')`, audited) — run `Ga4DataClient.checkConnection()` / `SearchConsoleClient` probe (or healthy mock report in `DEMO`), persist `status`, `lastCheckedAt`, `lastError`.

### 4.4 GA4 Sync, Repository, Endpoints & Scheduler (`phase2-analytics.*` & `sync.scheduler.ts`)
- Add raw SQL `ON CONFLICT (...) DO UPDATE` bulk upserts in `Phase2AnalyticsRepository`: `bulkUpsertGa4Traffic` and `bulkUpsertGa4LandingPages`.
- Credential resolution priority in `Phase2AnalyticsService`:
  1. Encrypted `marketing_integrations` (`provider = 'GA4'`) DB record (`mode` + credentials + `externalPropertyId`), else
  2. `.env` (`GA4_CLIENT_ID ?? GOOGLE_ADS_CLIENT_ID`, `GA4_CLIENT_SECRET ?? GOOGLE_ADS_CLIENT_SECRET`, `GA4_REFRESH_TOKEN`, `GA4_PROPERTY_ID`).
- Add endpoints in `Phase2AnalyticsController`:
  - `POST /api/v1/analytics/ga4/sync` — syncs traffic acquisition + landing pages + 5-step funnel in one audited call (`ga4.sync_full`) and updates `marketing_integrations.lastSyncedAt`.
  - `GET /api/v1/analytics/ga4/overview` — returns totals (`sessions`, `totalUsers`, `newUsers`, `engagedSessions`, `engagementRate = engagedSessions / sessions`, session-weighted `bounceRate` & `avgSessionDurationSec`, `eventCount`, `conversions`, `purchaseRevenueMicros`), previous-period deltas, daily timeseries, `byChannelGroup`, `bySourceMedium`, and `byDevice`.
  - `GET /api/v1/analytics/ga4/landing-pages` — cursor-paginated table with `q`, `device`, and `sourceMedium` filters.
- Update `SyncScheduler.scheduledPhase2Ga4AndGscSync` to run full GA4 sync every 6 hours (`canAutoSyncGa4()` checks DB `marketing_integrations` as well as `.env`).
- Add e2e tests in `apps/api/test/phase2-3.e2e-spec.ts`.

---

## 5. Milestone `M3-4` — Backend Math Engine: `CPM`, `AOV`, `Profit / Margin / POAS`, Order Filtering & Seed (`apps/api`)

**Goal:** Implement exact BigInt unit-economics and `CPM` math, order-status filtering, SKU COGS resolution, and realistic demo seed data.

### 5.1 Pure Math Helpers (`apps/api/src/modules/analytics/analytics.math.ts` + `analytics.math.spec.ts`)
Add and unit-test:
- `computeCpmMicros(costMicros: bigint, impressions: number): bigint` → `impressions <= 0 ? 0n : (costMicros * 1000n) / BigInt(impressions)`
- `computeAovMicros(netRevenueMicros: bigint, validOrders: number): bigint` → `validOrders <= 0 ? 0n : netRevenueMicros / BigInt(validOrders)`
- `computeGrossProfitMicros(input: { netRevenueMicros: bigint; cogsMicros: bigint; shippingCostMicros: bigint; paymentFeeMicros: bigint }): bigint` → `netRevenueMicros - cogsMicros - shippingCostMicros - paymentFeeMicros`
- `computeNetProfitMicros(grossProfitMicros: bigint, adSpendMicros: bigint): bigint` → `grossProfitMicros - adSpendMicros`
- `computeMarginPct(profitMicros: bigint, netRevenueMicros: bigint): number` → `netRevenueMicros <= 0n ? 0 : roundTo((Number(profitMicros) / Number(netRevenueMicros)) * 100, 2)`
- `computePoas(grossProfitMicros: bigint, adSpendMicros: bigint): number` → `adSpendMicros <= 0n ? 0 : roundTo(Number(grossProfitMicros) / Number(adSpendMicros), 2)`
- `convertMicrosFx(amountMicros: bigint, rateMicros: bigint): bigint` → `(amountMicros * rateMicros) / 1_000_000n`
- `compareBigIntDesc(a: bigint, b: bigint): number` → `b > a ? 1 : b < a ? -1 : 0` *(replace all `Number(b.costMicros) - Number(a.costMicros)` sorts in `analytics.service.ts` with `compareBigIntDesc` to strictly honor Golden Rule #3)*.

### 5.2 Order & SKU COGS Ingestion (`apps/api/src/modules/ingestion/`)
1. Upgrade `IngestionService.ingestOrders`:
   - Determine `status` (default `'COMPLETED'` if omitted by legacy webhooks).
   - Compute `netRevenueMicros`: if `grossRevenueMicros` is provided, `max(0n, grossRevenueMicros - discountMicros + shippingChargedMicros - refundedMicros)`; otherwise preserve backward compatibility using `revenueMicros` minus `refundedMicros`.
   - Resolve COGS priority:
     1. Sum of `order_items.lineCogsMicros` (looking up `products.unitCogsMicros` by `sku` whenever `item.unitCogsMicros` is omitted).
     2. Explicit `order.cogsMicros` if provided without `items`.
     3. Fallback `(netRevenueMicros * BigInt(DEFAULT_COGS_PCT)) / 100n` with `isEstimatedCogs = true`.
   - Compute signed `grossProfitMicros = computeGrossProfitMicros(...)`.
   - **Cancelled/Failed Order Guard for CAPI:** Only forward server-side Google Enhanced Conversions / Meta CAPI events when `status === 'COMPLETED' || status === 'PROCESSING'`. Never forward `CANCELLED`, `REFUNDED`, or `FAILED` orders.
2. Add endpoints in `IngestionController`:
   - `PATCH /api/v1/webhooks/orders/:externalId` (dual webhook/admin auth, updates `status` & `refundedMicros`, recalculates `revenueMicros` and `grossProfitMicros`, records `audit_log`).
   - `GET /api/v1/products` & `PUT /api/v1/products/cogs` (`@Roles('ADMIN')`, audited upsert of SKU `name`, `currency`, `priceMicros`, `unitCogsMicros`).

### 5.3 Demo Dataset & Seed (`business.generator.ts`, `mock-dataset.ts`, `seed-demo.ts`)
- Generate ~25 `globalbrand.com.bd` SKUs (laptops, routers, monitors, peripherals) with realistic `priceMicros` and `unitCogsMicros` (55%–72% COGS).
- Generate `order_items`, shipping cost, payment/COD gateway fees, discounts, and realistic statuses (`~82% COMPLETED`, `~6% PROCESSING`, `~8% CANCELLED`, `~4% REFUNDED`).
- Update `seed-demo.ts` to seed `products`, `orders`, `order_items`, `ga4_traffic_daily`, `ga4_landing_pages_daily`, `funnel_steps_daily`, `organic_keywords_daily`, and `exchange_rates`.
- When running outside Jest (`JEST_WORKER_ID === undefined`), ensure `mock-dataset.ts` / `seed-demo.ts` anchors its rolling window end date up through **yesterday UTC** (instead of freezing on a static past date like `2026-11-29`) so default "Last 30 Days" filters in the browser always show rich data, while keeping test runs deterministic.

### 5.4 Analytics Service & Repository (`analytics.service.ts` & `analytics.repository.ts`)
- Compute and return `cpmMicros` everywhere metrics are aggregated (`getOverview`, `getCampaigns`, `getTimeseries`, `getBreakdown`, `getCreatives`, `getSearchTerms`).
- Enrich `getSearchTerms` with `currency`, `conversionValueMicros`, `ctr`, `cpcMicros`, `cpmMicros`, `cpaMicros`, `roas`; enrich `getCreativeFatigue` with `currency`.
- Normalize mixed currencies via `exchange_rates` to `WORKSPACE_CURRENCY` (1:1 no-op when single currency; throw `CurrencyMismatchError` only if a needed FX rate is missing).
- Compute `unitEconomics` on `getOverview` and `getCrossChannel`:
  - **Recognized revenue, AOV, Gross Profit, Net Profit, MER, POAS, and nCAC ONLY count orders where `status IN ('COMPLETED', 'PROCESSING')`.**
  - Report `cancelledOrders`, `refundedOrders`, and `cancellationRatePct` alongside them.
- Add attributed `grossProfitMicros` and `poas` per channel in `getAttribution`.
- **Note on Meta reach:** When summing multi-day Meta rows, avoid misrepresenting additive daily `reach` as unique multi-day reach if exposed, or document clearly.
- Add assertions in `apps/api/test/analytics.e2e-spec.ts` and `apps/api/test/ingestion-and-phase-b.e2e-spec.ts` verifying `cpmMicros`, `aovMicros`, `grossProfitMicros`, `netProfitMicros`, `poas`, and exclusion of `CANCELLED` orders.

---

## 6. Milestone `M3-5` — Frontend: Complete Metrics (`CPM`, `CPC`, `ROAS`, `CTR`), Unit Economics UI & AI-Preview Banner (`apps/web`)

**Goal:** Make every requested metric visible in the right places, display full Profit/POAS/AOV unit economics, and label the preserved AI Recommendations preview honestly.

### 6.1 Shared Metric Metadata & Signed Formatting (`apps/web/src/shared/`)
1. `utils/metrics.ts`: Add `cpmMicros`, `aovMicros`, `grossProfitMicros`, `netProfitMicros`, `grossMarginPct`, `netMarginPct`, `poas` definitions with clear tooltips and polarity.
2. `utils/format.ts` & `patterns/MoneyCell.tsx`:
   - Add `fmtSignedMoney`, `fmtSignedMoneyCompact`, and `SignedMoneyCell` (renders negative micros cleanly as `-$...` in `text-rose-500`, positive profit in `text-emerald-500`).
   - Add `fmtDurationSec(seconds: number)` for GA4 session duration (`2m 14s`).
3. `charts/TimeseriesChart.tsx`: Add `'cpcMicros'` and `'cpmMicros'` to `TimeseriesMetricKey`.

### 6.2 Executive Overview (`apps/web/src/features/overview/`)
1. `OverviewKpiGrid.tsx`: Render dedicated cards for **Ad Spend**, **Impressions**, **Clicks**, **CTR**, **CPC** *(standalone card instead of tiny subtitle)*, **CPM** *(new card)*, **Conversions**, **CPA**, **Conv. Value**, **Platform ROAS**.
2. Create `UnitEconomicsStrip.tsx` and render on `OverviewView.tsx`:
   - **Net Revenue (Ex-Cancelled)**, **Valid Orders** *(subtitle: `X cancelled · Y% cancel rate`)*, **AOV**, **Gross Profit** *(subtitle: `Gross Margin X%`)*, **Net Profit after Ads** *(subtitle: `Net Margin X%`)*, **MER (Real ROAS)**, **POAS (Profit on Ad Spend)** *(warning badge if `< 1.00x`)*.
3. Add **CPC** and **CPM** to the `OverviewView.tsx` chart dropdown and `PlatformComparisonCard.tsx`.

### 6.3 Google Ads & Meta Ads Workspaces (`apps/web/src/features/channels/`)
1. `ChannelWorkspaceView.tsx`: Expand top KPI strip from 4 to 8 cards (**Spend**, **Impressions**, **Clicks**, **CTR**, **CPC**, **CPM**, **Conversions** [with `CPA` subValue], **ROAS**) and add `CPC` + `CPM` to the trend chart dropdown.
2. `ChannelCampaignsTab.tsx` (Campaign, Ad Group/Ad Set, and Ad/Keyword drill-down levels) & `ChannelBreakdownsTab.tsx`: Add **CPC**, **CPM**, and **Conv. Value** columns alongside Spend, Impr., Clicks, CTR, Conv., CPA, ROAS.
3. `SearchTermsTab.tsx`: Replace hardcoded `currency="USD"` with API `currency`, and add **CTR**, **CPC**, **CPM**, **CPA**, and **ROAS** columns.
4. `CreativesTab.tsx` & `CreativeFatigueTab.tsx`: Add **CPM** and **CPC** to creative cards, and replace hardcoded `currency="USD"` in `CreativeFatigueTab.tsx` with `query.data?.currency`.

### 6.4 Campaign Detail Page (`apps/web/src/features/campaigns/views/CampaignDetailView.tsx`)
- Fetch campaign-level performance (`useCampaigns(campaign.platform, filters, 'campaign')`) and ad-group performance (`useCampaigns(campaign.platform, filters, 'ad_group', campaign.id)`).
- Render an 8-card **Campaign Performance KPI Grid** (`Ad Spend`, `ROAS`, `Conversions`, `CPA`, `CTR`, `CPC`, `CPM`, `Impressions / Clicks`) above a compact configuration strip (`Daily Budget`, `Lifetime Budget`, `Bidding Strategy`, `Negative Keywords`).
- Add `CPC`, `CPM`, and `CPA` to the Campaign Trend dropdown.
- Add performance columns (`Spend`, `Impr.`, `Clicks`, `CTR`, `CPC`, `CPM`, `Conv.`, `CPA`, `ROAS`) to the Ad Groups / Ad Sets `DataTable`.

### 6.5 Cross-Channel & Attribution (`apps/web/src/features/intelligence/`)
- Update `CrossChannelView.tsx`: Add a **Unit Economics & P&L Waterfall** section (`Gross Revenue` → `- Discounts & Refunds` → `= Net Revenue` → `- COGS / Shipping / Payment Fees` → `= Gross Profit` → `- Blended Ad Spend` → `= Net Profit`) alongside **AOV**, **POAS**, **Gross Margin %**, **Net Margin %**, **MER**, **nCAC**, and **Cancellation Rate %** (plus an informational badge when `hasEstimatedCogs === true`).
- Update `AttributionTab.tsx`: Add attributed **Gross Profit** and **POAS** columns.

### 6.6 Keep Fake AI / Approvals UI Intact — Label Clearly as Non-AI Demo Preview (`features/approvals/` & `core/config/navigation.ts`)
- **Do NOT remove** `/approvals`, `ApprovalsInboxView.tsx`, `RecommendationsTab.tsx`, or `/api/v1/ai/recommendations`.
- In `core/config/navigation.ts`: Update `/approvals` description to `'Draft review queue & rule-based optimization preview (AI agent coming soon)'`.
- In `ApprovalsInboxView.tsx`: Rename tab label from `'AI Recommendations'` to `'AI Recommendations (Preview)'`.
- In `RecommendationsTab.tsx`: Add a prominent amber notice banner at the top of the tab:
  - **Heading:** `Demo / Rule-Based Preview — No AI Agent Active Yet`
  - **Copy:** `These suggestions are generated by deterministic SQL threshold rules (DETERMINISTIC_RULES_V1), not an LLM or autonomous AI agent. This queue and approval workflow are kept in place for the upcoming AI agent phase.`
  - Display an `'Advisory Only (UX Fix)'` badge on items where `suggestedDraftKind === null` (`FUNNEL_DROP_OFF`).
- In `DraftDetailView.tsx`: Update `isPublishableKind` to include `'BUDGET_CHANGE'` and `'STATUS_CHANGE'` so drafts created from Recommendations or manual proposals can be validated, approved, and published end-to-end (completing `M3-2`).

---

## 7. Milestone `M3-6` — Frontend: Full GA4 Workspace, Marketing Connections, SKU COGS Settings, Offline Banner & Docs

**Goal:** Deliver the complete GA4 UI, credential setup for GA4/GSC, SKU COGS & FX admin controls, clear offline feedback, and updated documentation.

### 7.1 Full GA4 Tab (`apps/web/src/features/intelligence/`)
- Create `components/Ga4TrafficTab.tsx` and mount it as the default first tab (`traffic`) in `WebsiteIntelligenceView.tsx` (`GA4 Traffic & Acquisition` | `Conversion Funnel` | `SEO & Cannibalization` | `Multi-Touch Attribution`).
- Connect to `GET /analytics/ga4/overview`, `GET /analytics/ga4/landing-pages`, and `POST /analytics/ga4/sync` via a **`Sync GA4`** modal.
- Render:
  - 8 KPI cards with period deltas: **Sessions**, **Total Users**, **New Users**, **Engaged Sessions**, **Engagement Rate**, **Bounce Rate**, **Avg Session Duration**, **GA4 Revenue / Key Events**.
  - Daily GA4 Trend Chart (`Sessions`, `Total Users`, `Engaged Sessions`, `Conversions`, `Purchase Revenue`).
  - **Acquisition by Channel Group & Source/Medium** `DataTable` + **Device Category** breakdown bar chart.
  - **Top Landing Pages** `DataTable` with search, device, and source filters.

### 7.2 GA4 & GSC Connection Cards (`apps/web/src/features/ops/connections/ConnectionsView.tsx`)
- Add a **Website & Search Integrations** section above/below Ad Accounts displaying `GA4` and `GSC` integration cards (`GET /connections/marketing`):
  - Status badge, Mode badge (`DEMO | LIVE`), `externalPropertyId`, `lastSyncedAt`, `lastError`.
  - **Configure** modal (`PUT /connections/marketing/:provider` — Mode, Property ID / Site URL, OAuth Client ID, Client Secret, Refresh Token).
  - **Test Connection** action (`POST /connections/marketing/:provider/test`) showing `whatToFix` checklist if misconfigured.

### 7.3 SKU COGS & Exchange Rates Settings (`apps/web/src/features/ops/settings/`)
- Add a **Unit Economics & FX** tab in `SettingsView.tsx`:
  - Editable SKU COGS table (`GET /products`, `PUT /products/cogs`) so operators can set real `unitCogsMicros` and `priceMicros` per SKU (even before WooCommerce is connected).
  - Workspace FX rates table (`GET /settings/exchange-rates`, `PUT /settings/exchange-rates`) for `USD <-> BDT` or other currency pairs.

### 7.4 API-Offline Banner, Cleanup & Docs
1. **API-Offline Banner (`apps/web/src/core/shell/AppShell.tsx` & `AuthProvider.tsx`):**
   - If `/health` or initial `/auth/status` fails due to unreachable API (`http://localhost:4000/api/v1`), render a prominent top red/amber banner in `AppShell` (`"Backend API (localhost:4000) is offline — start @adpilot/api to load metrics"`) with a **Retry** button so the user is never left wondering why widgets show errors or empty placeholders.
2. **Hygiene Cleanup:**
   - Delete stale leftover `apps/web/.next/` directory and unused `apps/web/src/shared/patterns/PhasePlaceholderView.tsx`.
3. **API & Data Model Documentation:**
   - Run `pnpm --filter @adpilot/api run openapi:export` to refresh `docs/openapi.json`.
   - Update `docs/API.md` and `docs/DATA_MODEL.md` with the new tables, endpoints, and unit-economics / `CPM` / GA4 contracts.

### 7.5 Final End-to-End QA Checklist (Against `MODE=demo` & `MODE=live` Config)
1. Start Postgres, run migrations & demo seed (`make db-up && make db-migrate && pnpm --filter @adpilot/api run seed:demo`), start API (`:4000`) and Vite (`:3000`).
2. **Overview (`/`):** Confirm **CPC**, **CPM**, **CTR**, **ROAS**, **AOV**, **Gross Profit**, **Net Profit**, **Net Margin %**, **MER**, and **POAS** render with non-zero demo data and exclude `CANCELLED`/`REFUNDED` orders from recognized revenue.
3. **Google Ads & Meta Ads (`/channels/google`, `/channels/meta`, `/campaigns/:id`):** Confirm `CPC` and `CPM` appear in KPI grids, campaign/ad-set/ad/keyword/search-term tables, creative cards, and trend dropdowns; confirm `/campaigns/:id` displays full campaign KPIs and ad-group performance metrics.
4. **Full GA4 (`/intelligence/website` & `/ops/connections`):** Trigger `Sync GA4` -> verify Traffic, Channel Group, Device, Landing Pages, and Funnel tabs populate; verify `Test Connection` works on GA4 & GSC cards.
5. **AI Recommendations Preview & Executable Drafts (`/approvals`):** Confirm the **"Demo / Rule-Based Preview — No AI Agent Active Yet"** banner is clearly visible; click **Create Draft** on a `BUDGET_CHANGE` recommendation -> Validate -> Approve -> **Publish** -> verify campaign daily budget actually updates and logs to `/ops/audit`.
6. **API Offline Handling:** Stop `:4000` -> confirm top offline banner appears immediately with Retry; restart `:4000` -> click Retry and confirm recovery.

---

## 8. Post-Phase-3 Evolution Summary (`0008`, `0009`, & Entity Performance)

After `M3-1`–`M3-6`, the codebase added:
- **Migration `0008_complete_metrics_and_agent_foundation`:** Added `products` stock/category, `touchpoints.adId`, `ad_product_links`, `budgets` (`BudgetPlan` with VAT & margin targets), `feed_status` (`FeedHealthSnapshot`), and Phase 4 guarded agent foundation tables (`agent_rules`, `agent_runs`, `proposals`, `action_outcomes`), alongside `GET/PUT /settings/budgets`, `GET /analytics/products-profitability`, `GET /analytics/budget-forecast`, `GET /analytics/cohorts`, and campaign/ad `trueMetrics` (`trueRoas`, `truePoas`, `breakEvenRoas`).
- **Migration `0009_provider_reporting_and_publish_safety`:** Added atomic `DraftStatus.PUBLISHING` state and scoped `funnel_steps_daily` (`propertyId`) and `organic_keywords_daily` (`siteUrl`) by property/site.
- **Entity Performance Views:** Added `GET /analytics/entities/:type/:id` and `AdPerformanceView` (`/analytics/ads/:id`, `/analytics/ad-groups/:id`) plus `META_GRAPH_API_VERSION` defaulting to `v26.0` and configurable `SYNC_INCREMENTAL_LOOKBACK_DAYS` (7) / `SYNC_ATTRIBUTION_REFRESH_DAYS` (28).

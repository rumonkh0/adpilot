# AdPilot — Data Model

> Place at `docs/DATA_MODEL.md`. The source of truth for exact types is `apps/api/prisma/schema.prisma`. This document explains **why** the model looks the way it does, how tables relate, and which invariants must hold.
> Companion: `docs/ARCHITECTURE.md`.

---

## 1. Design principles

| # | Principle | Consequence |
|---|---|---|
| 1 | **Money is never a float** | Integer micros (`BigInt`) + ISO currency code. 1 unit = 1,000,000 micros (same as Google) |
| 2 | **Counts are `Int`, money is `BigInt`** | Daily per-entity impressions/clicks fit in 32 bits; only money needs 64 bits |
| 3 | **UTC everywhere, account-timezone days for metrics** | `timestamptz` for events; `date` columns hold the *account-local* day; timezone lives on `ad_accounts` |
| 4 | **Facts are idempotent** | Natural unique keys + `INSERT ... ON CONFLICT DO UPDATE`. Re-running a sync can never duplicate rows |
| 5 | **We own the history** | Platforms truncate or restrict history (Meta limits hourly/unique/frequency breakdowns). Our DB is the permanent store |
| 6 | **Platform-neutral schema** | Google and Meta both map into one hierarchy: Account → Campaign → AdGroup (Google Ad Group / Meta Ad Set) → Ad |
| 7 | **Writes are auditable** | Every change goes through `drafts` + `audit_log` with before/after snapshots |
| 8 | **Natural keys come from the platform** | `(platform, externalId)` identifies an entity; our `uuid` is only the internal handle |

## 2. Entity relationship diagram

```mermaid
erDiagram
    CONNECTION ||--o{ AD_ACCOUNT : "has"
    CONNECTION ||--o{ SYNC_RUN : "logs"
    CONNECTION ||--o{ SYNC_CURSOR : "tracks"

    AD_ACCOUNT ||--o{ CAMPAIGN : "owns"
    AD_ACCOUNT ||--o{ CREATIVE : "owns"
    AD_ACCOUNT ||--o{ METRIC_DAILY : "facts"
    AD_ACCOUNT ||--o{ METRIC_BREAKDOWN : "facts"
    AD_ACCOUNT ||--o{ DRAFT : "targets"
    AD_ACCOUNT ||--o{ GUARDRAIL_POLICY : "may scope"
    AD_ACCOUNT ||--o{ BUDGET_PLAN : "may scope"
    AD_ACCOUNT ||--o{ FEED_STATUS : "monitors"
    AD_ACCOUNT ||--o| AGENT_RULE : "configures"
    AD_ACCOUNT ||--o{ MEDIA_ASSET : "stores"
    AD_ACCOUNT ||--o{ AUDIENCE : "owns"
    AD_ACCOUNT ||--o{ CONVERSION_TRACKER : "owns"
    AD_ACCOUNT ||--o{ AD_EXTENSION : "owns"
    AD_ACCOUNT ||--o{ PRODUCT_CATALOG : "owns"
    AD_ACCOUNT ||--o{ EXPERIMENT : "runs"

    CAMPAIGN ||--o{ AD_GROUP : "contains"
    CAMPAIGN ||--o{ SEARCH_TERM : "triggers"
    CAMPAIGN ||--o{ NEGATIVE_KEYWORD : "excludes"
    CAMPAIGN ||--o{ AUCTION_INSIGHT : "compares"
    CAMPAIGN ||--o{ AD_EXTENSION : "attaches"

    AD_GROUP ||--o{ AD : "contains"
    AD_GROUP ||--o{ KEYWORD : "targets"
    AD_GROUP ||--o{ SEARCH_TERM : "matched"

    CREATIVE ||--o{ AD : "used by"
    AD ||--o{ AD_PRODUCT_LINK : "promotes"
    PRODUCT ||--o{ AD_PRODUCT_LINK : "linked in"
    PRODUCT ||--o{ ORDER_ITEM : "sold in"

    CUSTOMER ||--o{ ORDER : "places"
    ORDER ||--o{ ORDER_ITEM : "contains"
    ORDER ||--o{ TOUCHPOINT : "journey"

    CONVERSION_TRACKER ||--o{ CONVERSION_EVENT_LOG : "logs"
    AD_EXTENSION ||--o{ LEAD : "captures"

    USER ||--o{ AUTH_SESSION : "holds"
    USER ||--o{ DRAFT : "creates/approves"

    AGENT_RUN ||--o{ PROPOSAL : "produces"
    PROPOSAL ||--o{ ACTION_OUTCOME : "evaluates"
```

Standalone tables (no FKs by design): `audit_log`, `api_call_log`, `alerts`, `annotations`, `marketing_integrations`, `website_leads`, `exchange_rates`, `ga4_traffic_daily`, `ga4_landing_pages_daily`, `funnel_steps_daily`, `organic_keywords_daily`.

`metrics_daily` and `metrics_breakdown` reference their entity **polymorphically** (`entityType` + `entityId`), not by foreign key. See §5.

## 3. Domain areas

```
┌─ Connections & Integrations ─┐   ┌─ Structure ─────────────────────────────────┐
│ connections · ad_accounts    │   │ campaigns · ad_groups · ads · creatives     │
│ marketing_integrations       │   │ keywords · negative_keywords                │
└──────────────────────────────┘   └─────────────────────────────────────────────┘
┌─ Facts ──────────────────────┐   ┌─ Business & Unit Economics ─────────────────┐
│ metrics_daily                │   │ customers · orders · products · order_items │
│ metrics_breakdown            │   │ ad_product_links · touchpoints · website_leads│
│ search_terms                 │   └─────────────────────────────────────────────┘
│ auction_insights             │   ┌─ Write path, Budgets & FX ──────────────────┐
└──────────────────────────────┘   │ drafts · guardrail_policies · budgets       │
                                   │ exchange_rates · audit_log                  │
                                   └─────────────────────────────────────────────┘
┌─ Platform Ops (M7.5) ──────────────────────────────────────────────────────────┐
│ media_assets · audiences · conversion_trackers · conversion_event_logs         │
│ ad_extensions · leads · product_catalogs · experiments                         │
└────────────────────────────────────────────────────────────────────────────────┘
┌─ Website, GA4, SEO & Feed ─────────────────────────────────────────────────────┐
│ ga4_traffic_daily · ga4_landing_pages_daily · funnel_steps_daily               │
│ organic_keywords_daily · feed_status                                           │
└────────────────────────────────────────────────────────────────────────────────┘
┌─ Ops ──────────────────────────────────────────────────────────────────────────┐
│ sync_runs · sync_cursors · api_call_log · alerts · annotations                 │
└────────────────────────────────────────────────────────────────────────────────┘
┌─ Auth & Guarded Agent Foundation ──────────────────────────────────────────────┐
│ users · auth_sessions (UserRole: ADMIN)                                        │
│ agent_rules · agent_runs · proposals · action_outcomes                         │
└────────────────────────────────────────────────────────────────────────────────┘
```

## 4. Table reference

### 4.1 Connections

**`connections`** — one row per configured platform connection.

| Field | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `platform` | enum `GOOGLE`/`META` | |
| `mode` | enum `DEMO`/`SANDBOX`/`LIVE` | Per-connection, overrides global default |
| `label` | text | Human name. **Unique with `platform`** |
| `encryptedCredentials` | text, null | AES-256-GCM payload (base64). Null in DEMO |
| `keyVersion` | int | Supports encryption-key rotation |
| `status` | enum | `PENDING` · `HEALTHY` · `DEGRADED` · `FAILED` · `EXPIRED` |
| `grantedScopes` | jsonb | e.g. `["ads_read","ads_management"]`, used by diagnostics |
| `accessLevel` | text | Google: TEST / BASIC / STANDARD |
| `lastCheckedAt`, `lastError`, `tokenExpiresAt` | | Diagnostics fields |

**`ad_accounts`** — a platform ad account discovered through a connection.

| Field | Type | Notes |
|---|---|---|
| `connectionId` | FK → connections | `ON DELETE CASCADE` (see §9 warning) |
| `platform`, `externalId` | | **Unique together.** Google customer id / Meta `act_...` |
| `currency` | char(3) | ISO 4217. All money for this account uses it |
| `timezone` | text | IANA (e.g. `Asia/Dhaka`). Defines the metric "day" |
| `managerId` | text, null | Google MCC id |

**`marketing_integrations`** — GA4 and Google Search Console OAuth/property connections.
- `provider`: enum `MarketingProvider` (`GA4` | `GSC`), unique.
- `mode`: enum `Mode` (`DEMO` | `SANDBOX` | `LIVE`), `status`: `ConnectionStatus`.
- `externalPropertyId`: GA4 Property ID or GSC Site URL (`sc-domain:...`).
- `encryptedCredentials`: AES-256-GCM encrypted `{ clientId, clientSecret, refreshToken }`.
- `grantedScopes`, `lastCheckedAt`, `lastSyncedAt`, `lastError`.

### 4.2 Structure (mirrors the platform hierarchy)

**`campaigns`**
- Key: unique `(accountId, externalId)`. Index `(accountId, status)`.
- `dailyBudgetMicros` BigInt nullable; `lifetimeBudgetMicros` BigInt nullable (for lifetime-budgeted campaigns).
- `adSchedule` jsonb: dayparting windows (`[{ dayOfWeek, startHour, endHour, bidModifier? }]`).
- `platformConfig` jsonb: Shopping `merchantId` / feed label, Advantage+ Shopping settings, PMax signals, `catalogId`.
- `objective` holds Meta objective or Google channel type; `channelType` is finer (SEARCH, PERFORMANCE_MAX, SHOPPING, VIDEO, DISPLAY, ...).
- `raw` jsonb: small slice of the original payload for debugging. Do not rely on it for logic.

**`ad_groups`** — Google *Ad Group* **and** Meta *Ad Set* share this table.
- `targeting` jsonb (audience, geo, age, placements). Flexible because the two platforms differ.
- `dailyBudgetMicros` and `lifetimeBudgetMicros` BigInt nullable (Meta ad set budgets); `bidAmountMicros` BigInt nullable.
- `adSchedule` jsonb (Meta `adset_schedule` / Google ad group schedule); `platformConfig` jsonb (DPA `product_set_id`, `promoted_object`, PMax asset group metadata).
- `learningStatus` is Meta-specific (`LEARNING_LIMITED` etc.).
- Unique `(campaignId, externalId)`.

**`creatives`** and **`ads`**
- `CreativeType` enum: `RSA`, `PMAX_ASSET_GROUP`, `IMAGE`, `VIDEO`, `CAROUSEL`, `YOUTUBE_VIDEO`, `SHOPPING_PRODUCT`, `DYNAMIC_CATALOG`, `RESPONSIVE_DISPLAY`.
- `creatives.assets` jsonb for RSA assets: `[{ text, pinned, performanceLabel: "BEST|GOOD|LOW" }]`.
- `ads` links ad group ↔ creative (`creativeId` nullable, `ON DELETE SET NULL`).
- Meta quality rankings (`qualityRanking`, `engagementRanking`, `conversionRanking`) are stored **on the ad as the latest snapshot**. For history, add a snapshot table later.

**`keywords`** (Google) — carries Quality Score and its 3 components (`expectedCtr`, `adRelevance`, `landingPageExperience`) as the latest snapshot. Unique `(adGroupId, externalId)`.

**`negative_keywords`** — unique `(campaignId, text, matchType)`; `source` records whether it came from the search-term report ("one-click negative") or manual entry.

### 4.3 Fact tables

**`metrics_daily`** — the central fact table. One row = one entity, one day.

| Field | Type | Notes |
|---|---|---|
| `accountId` | FK | |
| `platform`, `entityType`, `entityId`, `date` | | **Unique key (idempotency)** |
| `entityType` | enum | `ACCOUNT` · `CAMPAIGN` · `AD_GROUP` · `AD` · `KEYWORD` |
| `campaignId` | text, null | Denormalized for fast filtering |
| `currency` | char(3) | Copied from the account at write time |
| `impressions`, `clicks` | int | |
| `costMicros`, `conversionValueMicros` | bigint | |
| `conversions` | decimal(18,4) | Fractional conversions exist (data-driven attribution) |
| `reach`, `frequency`, `videoViews3s`, `thruPlays`, `videoP25..P100` | nullable | Meta-centric |
| `impressionShare`, `lostIsBudget`, `lostIsRank` | decimal(6,4), null | Google-centric, range 0–1 |

Indexes: `(accountId, date)`, `(campaignId, date)`, `(entityType, entityId, date)`.

**`metrics_breakdown`** — same measures, split by one dimension.
- `breakdownType` enum: `DEVICE`, `PLACEMENT`, `AGE_GENDER`, `COUNTRY`, `REGION`, `HOUR_OF_DAY`, `DAY_OF_WEEK`, `HOUR_X_DAY`, `NETWORK`.
- `breakdownValue` is a canonical string. Conventions:

| Type | Example value |
|---|---|
| `DEVICE` | `mobile`, `desktop`, `tablet` |
| `PLACEMENT` | `facebook_feed`, `instagram_reels` |
| `AGE_GENDER` | `25-34\|female` |
| `COUNTRY` / `REGION` | `BD`, `BD-C` (ISO 3166) |
| `HOUR_OF_DAY` | `14` |
| `HOUR_X_DAY` | `mon\|14` |

- Unique `(platform, entityType, entityId, date, breakdownType, breakdownValue)`.

**`search_terms`** (Google) — what people actually searched.
- Unique `(adGroupId, term, matchType, date)`. Index `(campaignId, date)` and `(term)`.
- "Waste" is a *query*, not a column: `SUM(costMicros) >= threshold AND SUM(conversions) = 0`.

**`auction_insights`** — competitor overlap per campaign/day. Unique `(campaignId, date, competitorDomain)`.

### 4.4 Business & unit economics data (our own source of truth)

Why it exists: platforms over-claim conversions and lack product COGS, courier costs, gateway fees, and post-order cancellations/refunds. Blended ROAS (MER), POAS, AOV, new-customer CAC, and SKU ad profitability need **our** orders and products.

- **`customers`**: `externalId` unique, `firstOrderAt`, `acquisitionChannel`, `country`, `sha256Email`, `sha256Phone` (hashed only, zero raw PII).
- **`orders`**:
  - `externalId` unique; `status` (`OrderStatus`: `PENDING | PROCESSING | COMPLETED | CANCELLED | REFUNDED | FAILED`, default `COMPLETED`). Index `(status, orderedAt)` and `(orderedAt)`.
  - Financial & COGS fields: `grossRevenueMicros`, `discountMicros`, `shippingChargedMicros`, `taxMicros`, `refundedMicros`, `revenueMicros` (recognized net revenue = `max(0, grossRevenueMicros - discountMicros + shippingChargedMicros - refundedMicros)`), `cogsMicros`, `isEstimatedCogs`, `shippingCostMicros`, `paymentFeeMicros`, and **signed** `grossProfitMicros` (`revenueMicros - cogsMicros - shippingCostMicros - paymentFeeMicros` — intentionally has no `>= 0` constraint).
  - Attribution fields: `isNewCustomer`, `utmSource`, `utmMedium`, `utmCampaign`, `utmContent`, `utmTerm`, `gclid`, `fbclid`, `landingPage`.
- **`products`**: `sku` unique, `name`, `currency`, `priceMicros`, `unitCogsMicros`, `stockQuantity` (`>= 0`), `category`, `isActive`.
- **`order_items`**: line items (`orderId` FK cascade, `productId` FK set null, `sku`, `name`, `quantity > 0`, `unitPriceMicros`, `unitCogsMicros`, `discountMicros`, `lineNetMicros`, `lineCogsMicros`). Indexes on `(orderId)` and `(sku)`.
- **`ad_product_links`**: maps `ads` ↔ `products` (`sku`, `isPrimary`, `autoPausedByStock`), unique `(adId, productId)`. Powers SKU-level ad profitability and out-of-stock ad protection.
- **`touchpoints`**: ordered journey per order (`position`), `channel`, optional `platform` + `campaignId` + `adId` (indexed), `touchType` (`CLICK`/`VIEW`). Indexes `(orderId, position)`, `(platform, touchedAt)`, `(campaignId)`, `(adId)`. Feeds attribution model comparison and ad/campaign true performance.
- **`website_leads`**: `externalId` unique, first-party website form submissions (`submittedAt`, `formName`, `source`, optional `platform` + `campaignId`, `estimatedValueMicros`, `currency`, UTMs, `gclid`/`fbclid`, `sha256Email`/`sha256Phone`, non-PII `attributes`).

### 4.5 Write path, budgets & FX

**`drafts`**
- `createdByUserId`, `approvedByUserId` (nullable FK → `users`) alongside `createdBy`/`approvedBy` strings.
- `kind`: `CAMPAIGN` · `AD_GROUP` · `AD` · `BUDGET_CHANGE` · `STATUS_CHANGE`.
- `payload` jsonb: validated by a zod schema in `packages/shared`. `validationResult`, `guardrailResult` jsonb hold the outcomes.
- `version` int: optimistic locking (`UPDATE ... WHERE id = ? AND version = ?`).
- `externalRef`: platform id after publish.
- **State machine:**

```
DRAFT → VALIDATED → (PENDING_APPROVAL → APPROVED) → PUBLISHING → PUBLISHED → ACTIVATED
   │         │                  │                        │
   └─────────┴──────────────────┴────────────────────────┴──► REJECTED | FAILED
```

Allowed transitions are enforced in `DraftsService` and `DraftPublisherService`, never ad hoc elsewhere. `PUBLISHING` is the atomic claim state preventing concurrent duplicate publishes; `PUBLISHED` means "exists on the platform, still PAUSED" (for creations) or "executed" (for `BUDGET_CHANGE`/`STATUS_CHANGE`).

**`guardrail_policies`**
- `scope` `GLOBAL` / `PLATFORM` / `ACCOUNT`; resolution order: **ACCOUNT > PLATFORM > GLOBAL**.
- Fields: `maxDailyBudgetMicros`, `maxLifetimeBudgetMicros` (nullable), `maxChangePct`, `requireApproval`, `requireActivateConfirm`, `enabled`, `currency`.
- Unique `(scope, platform, accountId)` plus partial unique index enforcing at most one `GLOBAL` row.

**`budgets`** (`BudgetPlan`)
- Monthly budget & unit-economics defaults per `yearMonth` (`YYYY-MM`), optional `platform` and `accountId`: `monthlyBudgetMicros` (`> 0`), `currency`, `targetMarginPct`, `vatTaxPct` (`0..100`), `defaultShippingCostMicros`, `paymentGatewayFeePct`.
- Unique `(yearMonth, platform, accountId)` plus partial unique indexes `uq_budgets_workspace_month` and `uq_budgets_platform_month`.

**`exchange_rates`** (`ExchangeRate`)
- Currency conversion pairs `(fromCurrency, toCurrency)` unique, storing `rateMicros` (`> 0`, e.g., `1 USD = 120_000_000n BDT`).

**`audit_log`** — append-only.
- `actor` string + `actorUserId` (indexed nullable uuid, no FK cascade by design).
- `action` naming: `draft.create`, `draft.validate`, `draft.publish`, `campaign.activate`, `budget.update`, `status.update`, `negative_keyword.add`, etc.
- `outcome`: `SUCCESS` · `BLOCKED` (guardrail refused, `reason` says which) · `FAILED`.
- `before` / `after` jsonb snapshots, plus `requestId` and `mode`.
- **Never updated or deleted by application code.** `UPDATE` and `DELETE` are revoked on `audit_log` in migration `0002_constraints`.

### 4.6 Sync and operations

- **`sync_runs`**: one row per job execution (rows upserted, duration, attempts, status `RUNNING`/`SUCCESS`/`PARTIAL`/`FAILED`, error). Index `(connectionId, job, startedAt)`.
- **`sync_cursors`**: unique `(connectionId, job)`; `lastSuccessfulDate` drives incremental sync (`start = lastSuccessfulDate − SYNC_INCREMENTAL_LOOKBACK_DAYS`, default `7` days).
- **`api_call_log`**: every outbound platform call (endpoint, status, latency, retries). Index `(platform, createdAt)`.
- **`alerts`**: `dedupeKey` **unique** so one underlying problem produces one alert. Types: `CREATIVE_FATIGUE`, `BUDGET_LIMITED`, `TRACKING_BROKEN`, `ANOMALY`, `SPEND_PACING`.
- **`annotations`**: chart markers like "Eid sale starts".

### 4.7 Website analytics, full GA4, GSC & feed diagnostics

- **`ga4_traffic_daily`**: `(propertyId, date, sessionSource, sessionMedium, sessionCampaignName, deviceCategory)` unique → `sessions`, `totalUsers`, `newUsers`, `engagedSessions`, `bounceRate`, `avgSessionDurationSec`, `eventCount`, `conversions`, `purchaseRevenueMicros`, `currency`.
- **`ga4_landing_pages_daily`**: `(propertyId, date, landingPage, sessionSourceMedium, deviceCategory)` unique → `sessions`, `totalUsers`, `engagedSessions`, `bounceRate`, `avgSessionDurationSec`, `conversions`, `purchaseRevenueMicros`, `currency`.
- **`funnel_steps_daily`**: `(propertyId, date, step, source, device, landingPage)` unique → `count`. Steps: `VISIT`, `VIEW_PRODUCT`, `ADD_TO_CART`, `CHECKOUT`, `PURCHASE`.
- **`organic_keywords_daily`**: Search Console style `(siteUrl, date, query, page)` unique → `clicks`, `impressions`, `position`.
- **`feed_status`** (`FeedHealthSnapshot`): `(platform, catalogExternalId, date)` unique → `accountId`, `name`, `totalItems`, `approvedItems`, `disapprovedItems`, `approvalPct`, `emqScore`, `capiDedupRatePct`, `issues` jsonb.

### 4.8 Advanced platform capabilities (M7.5)

- **`media_assets`**: uploaded images/videos (`accountId`, `externalId` unique, `kind` `IMAGE | VIDEO`, `sha256`, `sizeBytes`, `url`, `thumbnailUrl`).
- **`audiences`**: Custom, Website Remarketing, and Lookalike audiences (`AudienceKind`, `memberCount`, `lookalikeSpec`, `status`).
- **`conversion_trackers`** & **`conversion_event_logs`**: Meta Pixels / Custom Conversions and Google Conversion Actions (`ConversionTrackerKind`), with server-side CAPI / Enhanced Click Conversion logs deduplicated on `dedupeKey`.
- **`ad_extensions`** & **`leads`**: Google `SITELINK`/`CALLOUT`/`GOOGLE_LEAD_FORM` and Meta `META_INSTANT_FORM` definitions + synced lead submissions (`(extensionId, externalId)` unique).
- **`product_catalogs`** & **`experiments`**: Merchant Center / Meta Catalog metadata and paused-first A/B split tests (`ExperimentStatus`: `SETUP | PAUSED | RUNNING | ENDED`).

### 4.9 Authentication & sessions

- **`users`**: `email` unique, `name`, `passwordHash` (scrypt), `role` (`UserRole`: `ADMIN`), `isActive`, `lastLoginAt`.
- **`auth_sessions`**: `userId` FK cascade, `refreshTokenHash` unique, `previousRefreshHashes` (`String[]` with GIN index for refresh token replay detection), `userAgent`, `ipAddress`, `expiresAt`, `revokedAt`, `lastUsedAt`.

### 4.10 Guarded AI agent foundation (`0008`)

- **`agent_rules`** (`AgentRuleConfig`): `scope` (`GLOBAL` | `ACCOUNT`), `killSwitch`, `executionMode` (`OFF | SHADOW | APPROVAL_REQUIRED | AUTO_SAFE`), `workspaceDailySpendCapMicros`, `minCampaignAgeDays`, `minClicksForDecision`, `minConversionsForScale`, `attributionLagHoldoutDays`, `actionCooldownHours`.
- **`agent_runs`** (`AgentRun`): execution log (`trigger`, `executionMode`, `llmProvider`, `status`, entity/proposal counts, `summary`, `error`).
- **`proposals`** (`AgentProposal`): `agentRunId` FK cascade, `dedupeKey`, `autonomyTier` (`TIER_A_AUTO | TIER_B_APPROVAL | TIER_C_ALERT`), `status` (`SHADOW_LOGGED | PENDING_REVIEW | APPROVED | REJECTED | AUTO_EXECUTED | BLOCKED | EXPIRED`), `actionType`, `proposedPayload`, `evidence`, `rationale`, `llmExplanation`, `confidence` (`0..1`), `riskLevel`, `draftId`, `auditLogId`.
- **`action_outcomes`** (`ActionOutcome`): post-execution evaluation (`evalWindowDays`, `status` `PENDING | IMPROVED | NEUTRAL | DEGRADED`, `baselineMetrics`, `postMetrics`, `trueRoasDelta`, `poasDelta`).

## 5. Key design decisions

### 5.1 Polymorphic `entityId` in fact tables
**Decision:** one `metrics_daily` table for all entity levels, keyed by `(entityType, entityId)` with no FK.
**Why:** one set of analytics code, one sync upsert path, easy cross-level queries.
**Cost:** no database-enforced referential integrity.
**Mitigations:** `campaignId` denormalized and indexed; sync layer resolves ids before insert; an integrity test asserts that every `entityId` resolves to a row in the matching structure table.

### 5.2 Why breakdowns are a separate table
A breakdown multiplies row count by the number of dimension values (e.g., 24 hours × 7 days). Keeping it separate keeps `metrics_daily` small and fast for the dashboard's main queries.

### 5.3 Latest-snapshot vs. history
Quality Score components, Meta rankings, and `learningStatus` are stored as the **latest value** on the entity. This is enough for the MVP. If trend analysis is needed later, add `*_snapshots` tables keyed by `(entityId, date)`.

### 5.4 Currency
Each `ad_account` has one currency. Fact rows copy it (`currency`) so analytics can detect mixed-currency aggregation. Multi-currency accounts and storefront orders normalize into `WORKSPACE_CURRENCY` (default `USD`) using `exchange_rates`; if a required FX pair is missing, analytics returns `422 CURRENCY_MISMATCH`.

### 5.5 Account-timezone days
Platforms report "yesterday" in the account's timezone. We store that date as-is and never re-bucket it into UTC. Cross-account views group by this local date; this is a known, documented approximation. Orders (`orders.orderedAt`, UTC) are bucketed into the same account day via `AT TIME ZONE` when joined.

## 6. Constraints and invariants (must be tested)

| # | Invariant |
|---|---|
| I1 | `(platform, entityType, entityId, date)` is unique in `metrics_daily` — running sync twice yields identical row counts |
| I2 | No money column is floating point; all money columns are `BIGINT` |
| I3 | `clicks <= impressions` for every fact row (platform data can violate this briefly; normalizer must reject or flag) |
| I4 | Fact `costMicros >= 0` & `conversionValueMicros >= 0`, and order/product revenue, COGS, shipping, & fee columns `>= 0` (`orders.grossProfitMicros` is intentionally a **signed** `BigInt` with no `>= 0` check, since heavy discounts or refunds can yield negative profit) |
| I5 | Every `metrics_daily.entityId` resolves to a structure row for its `entityType` |
| I6 | A `drafts` row only moves along allowed transitions |
| I7 | Anything created through `createCampaign` has `status = PAUSED` |
| I8 | Every successful write has a matching `audit_log` row with `outcome = SUCCESS` and `before`/`after` |
| I9 | Every blocked write has an `audit_log` row with `outcome = BLOCKED` and a `reason` |
| I10 | `fact.currency = ad_account.currency` |
| I11 | Impression-share fields are within `[0, 1]` |
| I12 | `audit_log` rows are never modified |

Add database `CHECK` constraints for I3, I4, I11 in a raw SQL migration (Prisma does not model `CHECK` constraints natively).

## 7. Indexing strategy

| Query pattern | Index |
|---|---|
| Dashboard KPIs for an account over a date range | `metrics_daily (accountId, date)` |
| Campaign detail / time series | `metrics_daily (campaignId, date)` |
| Entity time series | `metrics_daily (entityType, entityId, date)` |
| Breakdown charts | `metrics_breakdown (accountId, breakdownType, date)` |
| Search-term report | `search_terms (campaignId, date)`, `(term)` |
| Audit browsing | `audit_log (occurredAt)`, `(entityType, entityId)`, `(action, occurredAt)` |
| Sync history | `sync_runs (connectionId, job, startedAt)` |
| Open alerts | `alerts (status, severity)` |

Scale note: at 10 campaigns × ~hundreds of ads × 365 days the MVP is small. If `metrics_daily` grows past tens of millions of rows, partition by `date` (monthly) in a raw migration.

## 8. Example queries (reference for services)

**Overview KPIs (per platform, period):**
```sql
SELECT platform,
       SUM("costMicros")             AS cost_micros,
       SUM(impressions)              AS impressions,
       SUM(clicks)                   AS clicks,
       SUM(conversions)              AS conversions,
       SUM("conversionValueMicros")  AS value_micros
FROM metrics_daily
WHERE "accountId" = ANY($1)
  AND "entityType" = 'CAMPAIGN'
  AND date BETWEEN $2 AND $3
GROUP BY platform;
```
Always filter on one `entityType` when summing; otherwise levels double-count. **Rule: aggregate at `CAMPAIGN` level for totals.**

**Wasted search terms:**
```sql
SELECT term, SUM("costMicros") AS cost, SUM(clicks) AS clicks, SUM(conversions) AS conv
FROM search_terms
WHERE "campaignId" = $1 AND date BETWEEN $2 AND $3
GROUP BY term
HAVING SUM("costMicros") >= $4 AND SUM(conversions) = 0
ORDER BY cost DESC;
```

**Bulk idempotent upsert (sync):**
```sql
INSERT INTO metrics_daily (id, "accountId", platform, "entityType", "entityId", "campaignId",
                           date, currency, impressions, clicks, "costMicros",
                           conversions, "conversionValueMicros", "syncedAt")
VALUES ...
ON CONFLICT (platform, "entityType", "entityId", date)
DO UPDATE SET impressions = EXCLUDED.impressions,
              clicks = EXCLUDED.clicks,
              "costMicros" = EXCLUDED."costMicros",
              conversions = EXCLUDED.conversions,
              "conversionValueMicros" = EXCLUDED."conversionValueMicros",
              "syncedAt" = now();
```

**Blended ROAS:**
```sql
SELECT (SELECT SUM("revenueMicros") FROM orders WHERE "orderedAt" >= $1 AND "orderedAt" < $2)::numeric
     / NULLIF((SELECT SUM("costMicros") FROM metrics_daily
               WHERE "entityType" = 'CAMPAIGN' AND date BETWEEN $3 AND $4), 0) AS blended_roas;
```
(Currencies must match; see §5.4.)

## 9. Lifecycle and retention

| Data | Retention | Notes |
|---|---|---|
| `metrics_daily`, `metrics_breakdown`, `search_terms` | **Forever** | This is the product's long-term value |
| `audit_log` | Forever (or per compliance policy) | Append-only |
| `api_call_log` | 30–90 days | Prune with a scheduled job |
| `sync_runs` | 12 months | |
| `alerts` | Keep resolved for 12 months | |
| `drafts` | Forever | Part of the audit story |

> ⚠️ **Cascade warning.** `ad_accounts → connections` and structure → facts use `ON DELETE CASCADE`. Deleting a connection would erase its entire metric history. The service layer must **soft-disable** connections (`status = FAILED`/a disabled flag) and require an explicit `purge=true` confirmation (audited) for hard deletes. If you prefer safety by default, change the facts' relations to `onDelete: Restrict` in a later migration.

## 10. Mock data and the model

The generator (`adapters/mock/generator`) writes through the **same sync pipeline** into these tables. It must produce:
- 12 months of `metrics_daily` at CAMPAIGN, AD_GROUP, AD (and KEYWORD for Google) levels, with I1–I11 satisfied.
- Breakdowns for all `BreakdownType`s.
- ~2,000 `search_terms` with a planted block of high-cost zero-conversion terms.
- `customers`/`orders`/`touchpoints` where Google and Meta both claim overlapping orders.
- Planted stories queryable from the model: creative fatigue (frequency ↑, CTR ↓), budget-limited campaign (`lostIsBudget` high), a zero-conversion day with normal clicks, plus matching `alerts` and `annotations`.

## 11. Migration plan

| Migration | Content | Milestone |
|---|---|---|
| `0001_core` | Enums, connections, ad_accounts, structure, facts, business data, write path, ops | M1 |
| `0002_constraints` | Raw SQL: `CHECK` constraints (I3, I4, I11), partial unique index for GLOBAL guardrail policy, revoke `UPDATE/DELETE` on `audit_log` | M1 |
| `0003_advanced_ads` | `lifetimeBudgetMicros`, `adSchedule`, `platformConfig`, `maxLifetimeBudgetMicros`, plus `media_assets`, `audiences`, `conversion_trackers`, `conversion_event_logs`, `ad_extensions`, `leads`, `product_catalogs`, `experiments` & SQL `CHECK` constraints | M7.5 |
| `0004_ingestion_and_phase_b` | `CreativeType.RESPONSIVE_DISPLAY`, `Customer` hash fields, `Order` attribution fields, and `website_leads` table | Phase A/B |
| `0005_auth_admin_foundation` | `UserRole` (`ADMIN`), `users`, `auth_sessions`, and optional user ID attribution on `drafts` & `audit_log` | Auth |
| `0006_refresh_token_reuse_history` | `previousRefreshHashes` + GIN index on `auth_sessions` for refresh token replay detection | Auth |
| `0007_unit_economics_and_full_ga4` | `OrderStatus`, `MarketingProvider`, `orders` financial/COGS/signed `grossProfitMicros` columns, `products`, `order_items`, `marketing_integrations`, `ga4_traffic_daily`, `ga4_landing_pages_daily`, `exchange_rates` | Phase 3 |
| `0008_complete_metrics_and_agent_foundation` | `products` stock/category, `touchpoints.adId`, `ad_product_links`, `budgets` (with VAT & margin targets), `feed_status`, and `agent_rules` / `agent_runs` / `proposals` / `action_outcomes` | Phase 4 (M4-3 / M4-5 foundation) |
| `0009_provider_reporting_and_publish_safety` | `DraftStatus.PUBLISHING` atomic lock state; `propertyId` scoping on `funnel_steps_daily` and `siteUrl` scoping on `organic_keywords_daily` | Publish safety & multi-property GA4/GSC |

Rules: migrations are additive and reviewed; never edit an applied migration; every migration runs in CI against a fresh database.

## 12. Serialization contract (DB → API)

| DB type | JSON |
|---|---|
| `BigInt` micros | string, e.g. `"1250000"` (plus a sibling `currency`) |
| `Decimal` | string (avoid JS float rounding) |
| `date` | `"YYYY-MM-DD"` |
| `timestamptz` | ISO 8601 UTC |
| `jsonb` | object |

A global interceptor in the API converts `BigInt` and `Decimal`. The web app only formats for display.

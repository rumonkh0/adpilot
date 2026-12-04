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

    CAMPAIGN ||--o{ AD_GROUP : "contains"
    CAMPAIGN ||--o{ SEARCH_TERM : "triggers"
    CAMPAIGN ||--o{ NEGATIVE_KEYWORD : "excludes"
    CAMPAIGN ||--o{ AUCTION_INSIGHT : "compares"

    AD_GROUP ||--o{ AD : "contains"
    AD_GROUP ||--o{ KEYWORD : "targets"
    AD_GROUP ||--o{ SEARCH_TERM : "matched"

    CREATIVE ||--o{ AD : "used by"

    CUSTOMER ||--o{ ORDER : "places"
    ORDER ||--o{ TOUCHPOINT : "journey"
```

Standalone tables (no FKs by design): `audit_log`, `api_call_log`, `alerts`, `annotations`, `funnel_steps_daily`, `organic_keywords_daily`.

`metrics_daily` and `metrics_breakdown` reference their entity **polymorphically** (`entityType` + `entityId`), not by foreign key. See §5.

## 3. Domain areas

```
┌─ Connections ────────────┐   ┌─ Structure ─────────────────────────────┐
│ connections              │   │ campaigns · ad_groups · ads · creatives │
│ ad_accounts              │   │ keywords · negative_keywords            │
└──────────────────────────┘   └─────────────────────────────────────────┘
┌─ Facts ──────────────────┐   ┌─ Business data ─────────────────────────┐
│ metrics_daily            │   │ customers · orders · touchpoints        │
│ metrics_breakdown        │   └─────────────────────────────────────────┘
│ search_terms             │   ┌─ Write path ────────────────────────────┐
│ auction_insights         │   │ drafts · guardrail_policies · audit_log │
└──────────────────────────┘   └─────────────────────────────────────────┘
┌─ Ops ────────────────────────────────────────────────────────────────┐
│ sync_runs · sync_cursors · api_call_log · alerts · annotations        │
└───────────────────────────────────────────────────────────────────────┘
Phase 2: funnel_steps_daily · organic_keywords_daily
Auth: users · auth_sessions (UserRole: ADMIN)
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

### 4.2 Structure (mirrors the platform hierarchy)

**`campaigns`**
- Key: unique `(accountId, externalId)`. Index `(accountId, status)`.
- `dailyBudgetMicros` BigInt nullable (some campaigns use shared/ad-set budgets).
- `objective` holds Meta objective or Google channel type; `channelType` is finer (SEARCH, PERFORMANCE_MAX, ...).
- `raw` jsonb: small slice of the original payload for debugging. Do not rely on it for logic.

**`ad_groups`** — Google *Ad Group* **and** Meta *Ad Set* share this table.
- `targeting` jsonb (audience, geo, age, placements). Flexible because the two platforms differ.
- `learningStatus` is Meta-specific (`LEARNING_LIMITED` etc.).
- Unique `(campaignId, externalId)`.

**`creatives`** and **`ads`**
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

### 4.4 Business data (our own source of truth)

Why it exists: platforms over-claim conversions. Blended ROAS, new-customer CAC and double-claim detection need **our** orders.

- **`customers`**: `externalId` unique, `firstOrderAt`, `acquisitionChannel`, `sha256Email`, `sha256Phone` (hashed only, zero raw PII).
- **`orders`**: `externalId` unique, `revenueMicros`, `currency`, `isNewCustomer`, `utmSource`, `utmMedium`, `utmCampaign`, `utmContent`, `utmTerm`, `gclid`, `fbclid`, `landingPage`. Index on `orderedAt`.
- **`touchpoints`**: ordered journey per order (`position`), `channel`, optional `platform` + `campaignId`, `touchType` (`CLICK`/`VIEW`). Index `(orderId, position)`. Feeds attribution model comparison (Phase 2 UI).
- **`website_leads`**: `externalId` unique, first-party website form submissions (`submittedAt`, `formName`, `source`, optional `platform` + `campaignId`, `estimatedValueMicros`, `currency`, UTMs, `gclid`/`fbclid`, `sha256Email`/`sha256Phone`, non-PII `attributes`).

### 4.5 Write path

**`drafts`**
- `createdByUserId`, `approvedByUserId` (nullable FK → `users`) alongside `createdBy`/`approvedBy` strings.
- `kind`: `CAMPAIGN` · `AD_GROUP` · `AD` · `BUDGET_CHANGE` · `STATUS_CHANGE`.
- `payload` jsonb: validated by a zod schema in `packages/shared`. `validationResult`, `guardrailResult` jsonb hold the outcomes.
- `version` int: optimistic locking (`UPDATE ... WHERE id = ? AND version = ?`).
- `externalRef`: platform id after publish.
- **State machine:**

```
DRAFT → VALIDATED → (PENDING_APPROVAL → APPROVED) → PUBLISHED → ACTIVATED
   │         │                  │
   └─────────┴──────────────────┴──► REJECTED | FAILED
```

Allowed transitions are enforced in `CampaignsService`, never ad hoc elsewhere. `PUBLISHED` means "exists on the platform, still PAUSED".

**`guardrail_policies`**
- `scope` `GLOBAL` / `PLATFORM` / `ACCOUNT`; resolution order: **ACCOUNT > PLATFORM > GLOBAL**.
- Fields: `maxDailyBudgetMicros`, `maxChangePct`, `requireApproval`, `requireActivateConfirm`, `enabled`, `currency`.
- Unique `(scope, platform, accountId)`. Note: Postgres treats NULLs as distinct in unique indexes, so the service must also prevent duplicate GLOBAL rows (or add a partial unique index in a raw migration).

**`audit_log`** — append-only.
- `actor` string + `actorUserId` (indexed nullable uuid, no FK cascade by design).
- `action` naming: `draft.create`, `draft.validate`, `draft.publish`, `campaign.activate`, `budget.update`, `status.update`, `negative_keyword.add`.
- `outcome`: `SUCCESS` · `BLOCKED` (guardrail refused, `reason` says which) · `FAILED`.
- `before` / `after` jsonb snapshots, plus `requestId` and `mode`.
- **Never updated or deleted by application code.** Consider revoking `UPDATE/DELETE` on this table for the app DB role.

### 4.6 Sync and operations

- **`sync_runs`**: one row per job execution (rows upserted, duration, attempts, status `RUNNING`/`SUCCESS`/`PARTIAL`/`FAILED`, error). Index `(connectionId, job, startedAt)`.
- **`sync_cursors`**: unique `(connectionId, job)`; `lastSuccessfulDate` drives incremental sync (`start = lastSuccessfulDate − 3 days`).
- **`api_call_log`**: every outbound platform call (endpoint, status, latency, retries). Index `(platform, createdAt)`.
- **`alerts`**: `dedupeKey` **unique** so one underlying problem produces one alert. Types: `CREATIVE_FATIGUE`, `BUDGET_LIMITED`, `TRACKING_BROKEN`, `ANOMALY`, `SPEND_PACING`.
- **`annotations`**: chart markers like "Eid sale starts".

### 4.7 Phase 2 tables

- **`funnel_steps_daily`**: `(date, step, source, device, landingPage)` unique → `count`. Steps: `VISIT`, `VIEW_PRODUCT`, `ADD_TO_CART`, `CHECKOUT`, `PURCHASE`.
- **`organic_keywords_daily`**: Search Console style `(date, query, page)` → clicks, impressions, avg position.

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
Each `ad_account` has one currency. Fact rows copy it (`currency`) so analytics can detect mixed-currency aggregation. **Cross-channel analytics must not sum across currencies.** MVP rule: if currencies differ, convert with a stored daily FX table (Phase 2) or refuse the aggregation with a clear error.

### 5.5 Account-timezone days
Platforms report "yesterday" in the account's timezone. We store that date as-is and never re-bucket it into UTC. Cross-account views group by this local date; this is a known, documented approximation. Orders (`orders.orderedAt`, UTC) are bucketed into the same account day via `AT TIME ZONE` when joined.

## 6. Constraints and invariants (must be tested)

| # | Invariant |
|---|---|
| I1 | `(platform, entityType, entityId, date)` is unique in `metrics_daily` — running sync twice yields identical row counts |
| I2 | No money column is floating point; all money columns are `BIGINT` |
| I3 | `clicks <= impressions` for every fact row (platform data can violate this briefly; normalizer must reject or flag) |
| I4 | `costMicros >= 0` and `conversionValueMicros >= 0` |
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

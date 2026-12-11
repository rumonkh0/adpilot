# AdPilot — Architecture

> Place at `docs/ARCHITECTURE.md`. Companion files: `apps/api/prisma/schema.prisma` (data model), `docs/API.md` (endpoint reference & §4 "Connect real or test accounts"), `docs/DATA_MODEL.md` (tables), `docs/FRONTEND_PLAN.md` (frontend architecture), and `docs/MASTER_PLAN.md` (product & system overview).
> Coding agents (Antigravity): read this file fully before any task. Rules in §6 and §21 are non-negotiable.

---

## 1. Overview

AdPilot is a backend-centric platform for managing **Google Ads (`v26`)** and **Meta Ads (`v26.0`)** from one place, alongside **Google Analytics 4 (`GA4 Data API v1beta`)**, **Google Search Console (`GSC API v3`)**, and first-party storefront order/lead webhooks (`/webhooks/orders`, `/webhooks/leads`). It:

1. **Reads** performance, funnel, SEO, and first-party commerce data and stores it permanently in its own PostgreSQL database.
2. **Serves** that data through a REST API for deep analytics (`CPM`/`CPC`/`CTR`/`ROAS`/`CPA`, breakdowns, search-term waste, creative fatigue, cross-channel recognized unit economics—Net Revenue, SKU COGS, Gross/Net Profit, POAS, AOV, MER, nCAC, Cohort LTV, Monthly Budget Plans & VAT forecasts—and budget simulation).
3. **Writes** to the platforms (nested campaign tree publishing, media uploads, audiences/Customer Match/Lookalikes, CAPI/Enhanced Conversions, Keyword Planner & targeting discovery, extensions, lead forms, catalogs, A/B experiments, budget/bidding/schedule/status updates) through a guarded **Draft → Validate → Approve → Publish (PAUSED) → Activate** flow with an immutable audit trail.

The platform runs on **mock data** (`MODE=demo`). Real integrations are implemented behind the same interfaces (`GoogleAdapter`, `MetaAdapter`, `Ga4DataClient`, `SearchConsoleClient`), so going live is a configuration change (encrypted connection credentials or env vars + `MODE`), not a rewrite.

### Core claim (what the MVP must demonstrate)

> A credential-driven, modular backend that pulls, stores, analyzes and (safely) writes ad data for two platforms. It runs on demo data today and is ready for real accounts by supplying credentials. If a connection fails, the system says exactly what is wrong.

We deliberately do **not** claim "works 100% the first time on a real account". Real accounts always surface small issues; the connection diagnostics (§13) exist to make those issues fast to fix.

## 2. Goals and Non-goals

**Goals**
- Clean, replaceable platform integrations (adapter pattern).
- Idempotent, resumable, observable data sync.
- Safe-by-default write path (guardrails, audit, PAUSED-first).
- Rich analytics API driven by a realistic, story-driven mock dataset.
- Deep, testable backend engineering: tokens, rate limits, retries, normalization.

**Non-goals (MVP)**
- Other platforms (TikTok, LinkedIn).
- Multi-tenant SaaS concerns (billing, orgs). Single workspace only.
- Complex multi-role RBAC (Auth supports `ADMIN` accounts + revocable sessions now; extra roles extend `UserRole` later).
- Live LLM / autonomous agent execution: deterministic rule-based recommendations (`/ai/recommendations`, `DETERMINISTIC_RULES_V1`) and Phase 4 guarded agent DB foundations (`agent_rules`, `agent_runs`, `proposals`, `action_outcomes`) are present, while autonomous LLM execution remains deferred.
- WooCommerce REST pull adapter (storefront orders and SKU COGS currently ingest via webhooks and settings APIs; pull sync is deferred).

## 3. Architecture at a glance

```
┌────────────────────────────────────────────────────────────────┐
│  apps/web  (React 18 + Vite 6 + React Router 6 SPA)             │
│  UI only. Talks to the API over REST. No business logic, no DB. │
└───────────────────────────────┬────────────────────────────────┘
                                │ HTTPS / JSON  (/api/v1)
┌───────────────────────────────▼────────────────────────────────┐
│  apps/api  (NestJS)                                             │
│                                                                 │
│  Controllers      validation (zod), DTO mapping, auth/role guard│
│       │                                                         │
│  Services         analytics · campaigns · guardrails · audit    │
│       │           alerts · annotations · auth · connections     │
│       │           ingestion · platform-ops · recommendations    │
│       │           sync · health                                 │
│       │                                                         │
│  GuardedWriteExecutor ──► GuardrailsService + AuditService      │
│       │                                                         │
│  AdapterFactory ──► PlatformAdapter (9 role interfaces)         │
│       │               ├─ MockAdapter    (MODE=demo)             │
│       │               ├─ GoogleAdapter  (sandbox | live, v26)   │
│       │               └─ MetaAdapter    (sandbox | live, v26.0) │
│       │                                                         │
│  MarketingSourceFactory ──► Ga4DataClient (v1beta) / GSC (v3)   │
│       │                                                         │
│  Repositories (Prisma + raw SQL for bulk upsert)                │
└───────────────────────────────┬────────────────────────────────┘
                                │
                         PostgreSQL
                                ▲
              Sync workers (scheduler → adapter → normalizer → upsert)
```

The one idea that holds the design together: **platform HTTP/API clients live only inside `adapters/`.** Everything else speaks the common domain model.

## 4. Tech stack

| Layer | Choice | Notes |
|---|---|---|
| Language | TypeScript (`strict`) | One language across api, web, shared |
| API | NestJS | Modules + DI map cleanly onto the adapter pattern |
| ORM | Prisma | Migrations + typed client. **Bulk writes use raw SQL** (`ON CONFLICT`) |
| DB | PostgreSQL 16 (Docker) | Exposed on host port `5433` via `POSTGRES_PORT=5433` |
| Validation | zod (shared schemas) | `packages/shared` |
| Scheduling | `@nestjs/schedule` | Hourly/6h/nightly syncs + Phase 2 GA4/GSC cron |
| Google Ads | Direct typed REST client (`v26`) | Zero third-party SDK; uses `PlatformHttpClient` + `GOOGLE_ADS_API_VERSION` |
| Meta Ads | Direct typed Graph API client (`v26.0`) | Zero third-party SDK; uses `PlatformHttpClient`, `appsecret_proof`, `META_GRAPH_API_VERSION` |
| GA4 / GSC | Direct typed REST clients | `Ga4DataClient` (Data API `v1beta`) & `SearchConsoleClient` (GSC `v3`) |
| Tests | Jest + supertest | No real network calls in tests |
| Lint/format | ESLint, Prettier, `tsc --strict` | `any` is forbidden; `.eslintrc.cjs` enforces module boundaries |
| Frontend | React 18 + Vite 6 + React Router 6 | Tailwind CSS, Radix/shadcn UI, Recharts, TanStack Query v5 + Table v9, `react-hook-form`, `cmdk`, `sonner` |
| Monorepo | pnpm workspaces | `apps/api`, `apps/web`, `packages/shared` |
| Local infra | Docker Compose, Makefile | `make up` brings up Postgres, migrates, and builds |

## 5. Repository layout

```
adpilot/
├── AGENTS.MD
├── .agents/rules/  .agents/skills/
├── docker-compose.yml  Makefile  .env.example
├── docs/
│   ├── ARCHITECTURE.md  API.md  DATA_MODEL.md  MASTER_PLAN.md
│   ├── FRONTEND_PLAN.md  FRONTEND_PHASE2_PLAN.md  PHASE3_IMPLEMENTATION_PLAN.md
│   └── openapi.json
├── apps/
│   ├── api/
│   │   ├── prisma/schema.prisma
│   │   ├── src/
│   │   │   ├── modules/
│   │   │   │   ├── alerts/             # anomaly, fatigue, pacing alert detectors
│   │   │   │   ├── analytics/          # core analytics + phase2-analytics (GA4/GSC)
│   │   │   │   ├── annotations/        # chart annotations
│   │   │   │   ├── audit/              # immutable audit trail queries
│   │   │   │   ├── auth/               # admin users, scrypt, JWT, refresh sessions
│   │   │   │   ├── campaigns/          # drafts, publish, campaigns, ad-groups, ads, creatives, keywords
│   │   │   │   ├── connections/        # ad & marketing credentials, token vault, diagnostics
│   │   │   │   ├── guardrails/         # policies, monthly budgets, exchange rates
│   │   │   │   ├── health/             # liveness, connection diagnostics, auth check
│   │   │   │   ├── ingestion/          # order/lead webhooks, SKU COGS products
│   │   │   │   ├── platform-ops/       # media, audiences, CAPI, discovery, extensions, catalogs, experiments
│   │   │   │   ├── recommendations/    # deterministic rules preview (DETERMINISTIC_RULES_V1)
│   │   │   │   └── sync/               # scheduler, jobs, bulk upsert, backfill
│   │   │   ├── adapters/
│   │   │   │   ├── platform-adapter.interface.ts
│   │   │   │   ├── platform-capabilities.ts
│   │   │   │   ├── adapter.factory.ts
│   │   │   │   ├── breakdown-aggregator.ts
│   │   │   │   ├── mock/               # MockAdapter + deterministic generator/
│   │   │   │   ├── google/             # client, adapter, campaign-plan, normalizer, types
│   │   │   │   ├── meta/               # client, adapter, normalizer, types
│   │   │   │   └── google-marketing/   # ga4.client, gsc.client, marketing-source.factory
│   │   │   ├── domain/                 # Campaign, MetricRow, Money, ... (pure types)
│   │   │   ├── common/                 # auth, config, crypto, dates, errors, request-id, resilience, serialization, write-pipeline
│   │   │   └── prisma/
│   │   └── test/                       # unit/ contract/ integration/ e2e/ fixtures/
│   └── web/                            # React 18 + Vite 6 + React Router 6 SPA
│       └── src/
│           ├── app/                    # router, providers, ErrorBoundary, thin route pages
│           ├── core/                   # api client, auth, config registries, shell, theme, workspace contexts
│           ├── shared/                 # ui primitives, patterns, charts, writes, utils
│           └── features/               # overview, channels, campaigns, intelligence, approvals, builder, alerts, ops
└── packages/
    └── shared/                         # money.ts + zod schemas (schemas, analytics, write, connections, advanced, phase2, ingestion, auth, agent)
```

## 6. Layering and dependency rules

```
Controller → Service → (AdapterFactory → PlatformAdapter) | Repository
```

1. **Controllers** validate input, call one service method, map output. No business logic, no Prisma.
2. **Services** hold business logic. They never import a platform adapter/client or `PrismaService` directly (`.eslintrc.cjs` forbids `prisma.service` in `*.service.ts` and `*.controller.ts`; all DB access lives in `*.repository.ts`).
3. **Platform HTTP/API clients** (`google/`, `meta/`, `google-marketing/`, `mock/`) are imported **only** under `src/adapters/`. Feature modules depend only on `PlatformAdapter` / `AdapterFactory` / `MarketingSourceFactory`.
4. **`analytics` reads only from the database.** It never calls an ad adapter directly. Data arrives through sync or webhook ingestion.
5. **Every write** to a platform or draft executes through `GuardedWriteExecutor.run` (`GuardrailsService` checks → execution → `AuditService.record()`). No exceptions, no shortcuts.
6. **`apps/web` contains no business logic and no database access.** ESLint enforces unidirectional imports: `app/ -> features/ -> shared/ + core/`.
7. `domain/` has no framework or external client imports.

## 7. Operating modes

`MODE` is set via environment variable and selects the default adapter implementation. **Default is `demo`. Never default to `live`.**

| Mode | Adapter | Data source | Writes |
|---|---|---|---|
| `demo` | `MockAdapter` | Seeded generator (deterministic) | Local DB only |
| `sandbox` | `GoogleAdapter` / `MetaAdapter` | Google test account / Meta sandbox ad account | Real API calls, no real spend |
| `live` | `GoogleAdapter` / `MetaAdapter` | Real accounts | Real API calls, guardrails enforced, PAUSED-first |

Notes:
- Google test accounts and Meta sandbox accounts **do not serve ads**, so they produce no impressions/spend. Read paths in `sandbox` are covered by **contract tests against fixtures** built from official response shapes; write paths are verified with real calls.
- `AdapterFactory` and `ConnectionAdapterResolver` resolve the adapter per `Connection` using NestJS DI (`PLATFORM_ADAPTERS` token) and decrypted DB vault credentials (with `.env` fallback). `MarketingSourceFactory` similarly resolves `Ga4DataClient` and `SearchConsoleClient` for `MarketingIntegration` `DEMO | LIVE` modes.
- Each `Connection` stores its own `mode`. The global `MODE` is the default for new connections.

## 8. Platform adapter contract

Defined in `apps/api/src/adapters/platform-adapter.interface.ts` as **9 role-segregated interfaces** composed into `PlatformAdapter`:

| Role Interface | Methods |
|---|---|
| `AdapterHealth` | `platform`, `checkConnection()` |
| `PlatformReader` | `listAccounts()`, `listStructure()`, `fetchMetrics()`, `fetchBreakdown()`, `fetchSearchTerms()`, `fetchAuctionInsights()`, `fetchQuality()` |
| `CampaignWriter` | `validateDraft()`, `createCampaign()`, `publishCampaignTree()`, `createAdGroup()`, `createAd()`, `setStatus()`, `updateBudget()`, `updateCampaignBidding()`, `updateAdGroupBid()`, `updateSchedule()`, `updateTargeting()` |
| `KeywordWriter` | `addKeywords()`, `addNegativeKeywords()`, `removeNegativeKeyword()` |
| `MediaPublisher` | `uploadMediaAsset()`, `publishCreative()` |
| `AudienceManager` | `listAudiences()`, `createCustomAudience()`, `uploadAudienceMembers()`, `createLookalikeAudience()` |
| `ConversionManager` | `listConversionTrackers()`, `createConversionTracker()`, `sendConversionEvents()` |
| `DiscoveryProvider` | `searchTargetingOptions()`, `generateKeywordIdeas()`, `listPromotablePages()` |
| `AdvancedFormatsManager` | `createExtension()`, `fetchLeads()`, `listProductCatalogs()`, `createExperiment()` |

Platform-specific capabilities (such as `SEARCH_TERMS`, `AUCTION_INSIGHTS`, `QUALITY_SCORE`, `KEYWORD_IDEAS`, `LOOKALIKE_AUDIENCES`, `PROMOTABLE_PAGES`) are declared in `apps/api/src/adapters/platform-capabilities.ts` and checked via `supportsCapability(...)`.

Contract rules:
- All methods return **normalized domain types**, never raw external API objects.
- `createCampaign`, `publishCampaignTree`, `createAdGroup`, `createAd`, and `createExperiment` must create resources in `PAUSED`/`SETUP`; an adapter that cannot guarantee this must throw.
- Unsupported features throw `NotSupportedError` (typed), not return empty data.
- Adapters throw typed errors (§15). They never leak raw upstream exceptions.
- `Money = { amountMicros: bigint; currency: string }`.

### Normalizer responsibilities
- Convert Google `cost_micros` and Meta currency minor units (0-, 2-, and 3-decimal currencies via `metaMinorUnitsToMicros`) into `amountMicros` (`BigInt`) with ISO currency.
- Map platform statuses to `EntityStatus`.
- Map Meta `action_values` / `actions` to `conversions` and `conversionValueMicros` using the account's configured conversion action.
- Convert timestamps to UTC, and map metric days to the **account timezone** date.
- Map Google/Meta hierarchy: Campaign → (Ad Group | Ad Set) → Ad.

## 9. Data model

Authoritative definition: `apps/api/prisma/schema.prisma` (36 models across migrations `0001`–`0009`). Summary:

| Area | Tables |
|---|---|
| Connections | `connections`, `ad_accounts`, `marketing_integrations` |
| Structure | `campaigns`, `ad_groups`, `ads`, `creatives`, `keywords`, `negative_keywords` |
| Facts | `metrics_daily`, `metrics_breakdown`, `search_terms`, `auction_insights` |
| Business & unit economics | `customers`, `orders`, `products`, `order_items`, `ad_product_links`, `touchpoints`, `website_leads` |
| Write path & governance | `drafts`, `guardrail_policies`, `budgets`, `exchange_rates`, `audit_log` |
| Platform ops (M7.5) | `media_assets`, `audiences`, `conversion_trackers`, `conversion_event_logs`, `ad_extensions`, `leads`, `product_catalogs`, `experiments` |
| Website / GA4 / SEO / Feed | `ga4_traffic_daily`, `ga4_landing_pages_daily`, `funnel_steps_daily`, `organic_keywords_daily`, `feed_status` |
| Sync / ops | `sync_runs`, `sync_cursors`, `api_call_log`, `alerts`, `annotations` |
| Auth | `users`, `auth_sessions` |
| Guarded agent foundation (Phase 4) | `agent_rules`, `agent_runs`, `proposals`, `action_outcomes` |

### Data conventions (rules)
1. **Money is never a float.** Integer micros (`BigInt`) + ISO currency code. Counts (`impressions`, `clicks`) are `Int`.
2. **JSON serialization:** `BigInt` → **string** via a global interceptor. Never `number`. The frontend formats display values.
3. **Time:** store UTC (`timestamptz`). Metric `date` is the **account-timezone day** (`@db.Date`), with `timezone` stored on `ad_accounts`.
4. **Idempotency:** `metrics_daily` unique key `(platform, entityType, entityId, date)`. All fact writes use `INSERT ... ON CONFLICT DO UPDATE`.
5. **`MetricDaily.entityId` is polymorphic** (no FK); `campaignId` is denormalized and indexed for fast filtering. Integrity is enforced by the sync layer and tests.
6. **History is retained forever.** Meta truncates detailed history (hourly/unique/frequency breakdowns); our database is the long-term store.

## 10. Sync engine

Flow: `Scheduler → SyncJob → Adapter → Normalizer → Bulk upsert → SyncRun/SyncCursor`

| Job | Cadence | Window |
|---|---|---|
| `ACCOUNTS`, `STRUCTURE` | every 6h + on connect | full |
| `METRICS_DAILY`, `BREAKDOWNS`, `SEARCH_TERMS`, `QUALITY` | hourly (incremental) | **re-pull the last 7 days** (`SYNC_INCREMENTAL_LOOKBACK_DAYS`, default `7`) + alert detection |
| `GA4` (`syncFullFromGa4`), `GSC` (`syncSeoFromGsc`) | every 6h (`ENABLE_PHASE2_CRON`) | GA4 3-day & GSC 5-day rolling lookback |
| Nightly attribution refresh | `02:00 Asia/Dhaka` | last **28 days** (`SYNC_ATTRIBUTION_REFRESH_DAYS`, default `28`) for `METRICS_DAILY` (+ `SEARCH_TERMS` on Google) + alert detection |
| Backfill | on first connect / on demand | full history, in 14-day chunks |

Rules:
- **Incremental start** = `SyncCursor.lastSuccessfulDate − SYNC_INCREMENTAL_LOOKBACK_DAYS` (default `7` days).
- **Bulk upsert** with raw SQL in batches (e.g., 1,000 rows). Do not loop Prisma `upsert`.
- Each run writes a `SyncRun` (rows, duration, status, error). Partial failures set `PARTIAL` and do **not** advance the cursor past the failed window.
- **Meta reports are async:** create report run → poll with backoff → fetch results.
- **Concurrency:** one running job per `(connection, job)`; use an advisory lock.
- Retry with exponential backoff + jitter; honor platform rate-limit headers/errors (§15).
- In `demo` mode, `MockAdapter` serves from the generator; the same pipeline runs end to end (so the demo exercises the real sync code).

## 11. Write path and guardrails

```
POST /drafts                 → status DRAFT
POST /drafts/:id/validate    → adapter.validateDraft + GuardrailsService.check → VALIDATED
POST /drafts/:id/approve     → APPROVED   (if policy.requireApproval)
POST /drafts/:id/publish     → atomic claim PUBLISHING → adapter publish/execute (PAUSED for creations) → PUBLISHED
POST /campaigns/:id/activate → explicit confirmation → ACTIVE
```

Supports all 5 `DraftKind`s (`CAMPAIGN`, `AD_GROUP`, `AD`, `BUDGET_CHANGE`, `STATUS_CHANGE`), executing through `GuardedWriteExecutor.run`:
- **Guardrail checks** (`guardrail_policies`, resolved by most specific scope: ACCOUNT > PLATFORM > GLOBAL):
  - `maxDailyBudgetMicros` & `maxLifetimeBudgetMicros` per campaign/ad set.
  - `maxChangePct` per single budget change.
  - Bidding bounds (`maxBidCap`, `maxBidChangePct`, `targetRoasBounds`).
  - `requireApproval` before publish.
  - `requireActivateConfirm` before anything goes ACTIVE.
  - Currency must match the account currency.

**Audit:** every attempt (SUCCESS, BLOCKED, FAILED) writes `audit_log` with actor, action, entity, `before`/`after`, mode, `requestId`, and the blocking reason.

**Idempotency & concurrency:** publish is idempotent per draft — a draft already `PUBLISHED` returns its existing `externalRef`, while in-flight claims atomically transition to `PUBLISHING` so concurrent publish calls cannot double-create campaigns. Concurrent edits are protected by `Draft.version` (optimistic lock).

**Platform policy:** disapprovals and Special Ad Categories (credit, employment, housing, etc.) are surfaced as validation errors/warnings, not silently ignored.

## 12. Analytics layer

All analytics read from the DB. Each core endpoint accepts `from`, `to`, `platform`, `accountId`, `campaignId`, `adGroupId`, and `compareTo=previous|none`.

| Capability | Definition |
|---|---|
| **Overview KPIs** | spend, impressions, clicks, CTR, CPC, CPM (`cpmMicros`), conversions, CPA, ROAS, with deltas vs. previous period; sparklines; recognized `unitEconomics` |
| **Entity drill-down** | `GET /analytics/entities/:type/:id` for single Ad (`AD`) or Ad Group / Ad Set (`AD_GROUP`) series & totals |
| **Search-term waste** | terms with `cost ≥ threshold` and `conversions = 0`; surface as negative-keyword candidates |
| **Lost impression share** | `lostIsBudget` vs `lostIsRank` → "raise budget" vs "fix rank" recommendation |
| **Creative fatigue** | per creative: rising `frequency` and falling CTR over a trailing window (slope of both, thresholded); emits an `Alert` |
| **Breakdowns** | device, placement, age×gender, country/region, hour, day-of-week, hour×day heatmap, network |
| **Recognized Unit Economics** | `AOV`, `Gross Profit` (after COGS, shipping, payment fees), `Net Profit` (after Ad Spend), `Gross/Net Margin %`, `POAS`, `Blended ROAS (MER)`, `nCAC`, excluding `CANCELLED | REFUNDED | FAILED` orders and normalizing currencies via `exchange_rates` |
| **True Performance & SKU Ads** | Campaign/Ad `trueMetrics` (`trueRoas`, `truePoas`, `breakEvenRoas`) and SKU-level `GET /analytics/products-profitability` |
| **Budget Forecast & Cohorts** | Monthly `BudgetPlan` + VAT pacing & 3/7/14d moving averages (`/analytics/budget-forecast`); Cohort LTV & retention (`/analytics/cohorts`) |
| **Marginal ROAS & Simulator** | diminishing-returns curve (spend → revenue) per campaign; interactive reallocation scenario (`/analytics/budget-simulator`) |
| **GA4, SEO & Attribution** | Full GA4 traffic acquisition & landing pages, 5-step GA4 funnel, GSC SEO vs. Paid cannibalization, and Multi-Touch Attribution (`FIRST_TOUCH`, `LAST_TOUCH`, `LINEAR`, `TIME_DECAY`) |
| **Discrepancy / dedup** | platform-claimed conversions vs. actual orders; flag double-claimed sales |
| **Anomaly detection** | z-score on daily spend/conversions vs. trailing same-weekday baseline; "tracking broken" when conversions = 0 with normal clicks |

Alerts are generated by detectors in `modules/alerts`, deduplicated by `Alert.dedupeKey`.

## 13. Connections, auth and secrets

### API User Authentication (`AuthModule`)
- First `ADMIN` account is provisioned via `ADMIN_EMAIL` + `ADMIN_PASSWORD` at boot or one-time `POST /auth/setup` (`Bearer <API_TOKEN>` + advisory lock).
- `POST /auth/login` verifies scrypt hashes, records `auth_sessions`, and issues signed HS256 JWT access tokens (`JWT_SECRET`) + rotatable SHA-256 hashed refresh tokens (with stale refresh replay detection via `previousRefreshHashes`).
- `ApiTokenGuard` + `RolesGuard` enforce authentication globally (`AUTH_ALLOW_STATIC_API_TOKEN=false` disables legacy static `API_TOKEN`; defaults to `'false'` in `MODE=live`), bind verified `actor`/`actorUserId`, and check `@Roles('ADMIN')`.

### Credential model: bring-your-own credentials (BYO)
All platform credentials come from environment variables or are stored encrypted per `Connection` / `MarketingIntegration`. Nothing is hard-coded.

| Platform | Required (optional fields noted) |
|---|---|
| Google Ads | OAuth client ID/secret, refresh token, `customerId` (`developerToken` and `loginCustomerId` are optional in schema; diagnostics report tier/MCC requirements) |
| Meta Ads | App ID/secret, **System User** access token (long-lived), `adAccountId` (optional `conversionActionType`) |
| GA4 / GSC (`marketing_integrations`) | OAuth client ID/secret, refresh token, `externalPropertyId` (GA4 Property ID or GSC Site URL / `sc-domain:...`) |

### Token handling
- Credentials encrypted at rest with **AES-256-GCM** (`ENCRYPTION_KEY`, `keyVersion` for rotation) in `connections.encryptedCredentials` and `marketing_integrations.encryptedCredentials`.
- Google access tokens refreshed automatically; refresh failures mark the connection `EXPIRED` and raise an alert.
- Meta uses a System User token (long-lived) with `appsecret_proof`. Track `tokenExpiresAt` where available.
- Secrets are never logged. Logger redacts known secret fields.

### Connection diagnostics (`GET /health/connections`)
For each connection, report:
- token valid / expired
- granted scopes vs. required scopes (e.g., "Meta: `ads_read` missing")
- ad account visible / not visible
- API access level (Google: test / basic / standard)
- last sync status and last error
- a human-readable "what to fix" message

This is the answer to "what if it doesn't work the first time on a real account?"

## 14. API conventions

- Base path `/api/v1`; OpenAPI served at `/docs` (Swagger) and exported to `docs/openapi.json`.
- **Filters:** `from`, `to` (ISO date), `platform`, `accountId`, `campaignId`, `adGroupId`, `compareTo`.
- **Pagination:** cursor-based — `?limit=50&cursor=...`; response `{ data, nextCursor }`.
- **Money:** string micros + `currency` (e.g., `{"costMicros":"1250000","currency":"USD"}`; signed profit uses `SignedMicrosStringSchema`).
- **Errors:** `{ code, message, details?, requestId }` with stable `code` values.
- **Request ID:** every request gets `x-request-id` (generated if absent), propagated to logs, audit, and `api_call_log`.

### Endpoint catalogue (high-level summary — see `docs/API.md` §8 for all endpoints)

| Group | Representative Endpoints | Purpose |
|---|---|---|
| Auth & Users | `POST /auth/setup`, `/auth/login`, `/auth/refresh`, `/auth/logout` · `GET/POST/PATCH /auth/users` | Admin auth, session rotation, user management |
| Analytics | `GET /analytics/overview`, `/timeseries`, `/campaigns`, `/entities/:type/:id`, `/breakdown`, `/search-terms`, `/quality-score`, `/auction-insights`, `/creatives`, `/creative-fatigue`, `/cross-channel`, `/attribution`, `/products-profitability`, `/budget-forecast`, `/cohorts`, `/funnel`, `/ga4/overview`, `/ga4/landing-pages`, `/seo/keywords`, `POST /analytics/budget-simulator`, `/ga4/sync`, `/funnel/sync`, `/seo/sync` | Full paid ads, unit economics, GA4, GSC, cohort & attribution analytics |
| Campaigns & Drafts | `GET/POST/PATCH /drafts`, `POST /drafts/:id/validate\|approve\|reject\|publish` · `/campaigns/:id/*`, `/ad-groups/:id/*`, `/ads/:id/*`, `/creatives`, `/keywords/:id/status` | Guarded campaign/ad-group/ad/creative/keyword creation & mutations |
| Platform Ops | `/media`, `/media/upload`, `/creatives/:id/publish` · `/audiences/*` · `/conversions/*` · `/discovery/*` · `/extensions/*`, `/leads`, `/catalogs`, `/experiments` | M7.5 media, Customer Match/Lookalikes, CAPI, Keyword Planner, lead forms, catalogs, split tests |
| Ingestion & SKUs | `POST/PATCH /webhooks/orders`, `POST/GET /webhooks/leads` · `GET/PUT /products/cogs` | Storefront order/lead ingestion (HMAC/Bearer) & SKU COGS |
| Connections & Sync | `GET/POST/PATCH /connections`, `/connections/marketing/:provider`, `/connections/*/test`, `/accounts`, `/health`, `/health/connections`, `/health/auth-check`, `POST /sync/run`, `GET /sync/runs`, `/sync/cursors` | Ad & marketing connections, diagnostics, sync jobs |
| Governance & AI Preview | `GET/POST/PATCH /alerts`, `/alerts/detect` · `GET /audit-log` · `/guardrails`, `/settings/budgets`, `/settings/exchange-rates` · `/annotations` · `GET/POST /ai/recommendations` | Alerts, audit log, guardrails, monthly budgets/FX, annotations, rule-based recommendations |

## 15. Error handling and resilience

Typed errors (extend a base `AdPilotError` with `code`, `httpStatus`, `retryable`, `details` in `apps/api/src/common/errors/adpilot.error.ts`):

| Error | `code` (HTTP) | Retry? | Meaning |
|---|---|---|---|
| `ValidationError` | `VALIDATION_ERROR` (400) | no | Bad body/query payload; returned to caller |
| `AuthError` | `AUTH_REQUIRED` (401) | no | Missing/invalid/expired token → connection `EXPIRED` |
| `PermissionError` | `PERMISSION_DENIED` (403) | no | Missing scope/role; message names the missing permission |
| `NotFoundError` | `NOT_FOUND` (404) | no | Entity not found |
| `VersionConflictError` | `VERSION_CONFLICT` (409) | no | Stale draft `version`; reload and retry |
| `InvalidStateError` | `INVALID_STATE` (409) | no | Invalid draft state transition or sync already running |
| `GuardrailBlockedError` | `GUARDRAIL_BLOCKED` (422) | no | Policy refusal; audited as `BLOCKED` |
| `PlatformValidationError` | `PLATFORM_VALIDATION_FAILED` (422) | no | Upstream validate-only or event validation rejection |
| `NotSupportedError` | `NOT_SUPPORTED` (422) | no | Feature not available on this platform |
| `CurrencyMismatchError` | `CURRENCY_MISMATCH` (422) | no | Multi-currency aggregation missing an FX rate pair |
| `RateLimitError` | `RATE_LIMITED` (429) | yes | Back off using platform hints (`Retry-After`), then retry |
| `TransientError` | `PLATFORM_ERROR` (502) | yes | Upstream 5xx/timeouts; exponential backoff + jitter |
| `ConnectionUnavailableError` | `CONNECTION_UNAVAILABLE` (503) | no | Connection missing credentials or `EXPIRED`/`FAILED`/circuit open |

Resilience:
- Central retry helper (`common/resilience/retry.ts`): max attempts, exponential backoff, jitter.
- Per-platform rate limiter (token bucket in `rate-limiter.ts`) in front of each adapter client.
- **Circuit breaker** per platform (`circuit-breaker.ts`): after N consecutive failures, short-circuit and mark the connection `DEGRADED`.
- Google micro-unit amounts and Meta async report polling are handled inside adapters, covered by tests.

## 16. Observability

- Structured NestJS `Logger` + `httpLoggerMiddleware` logging HTTP method, URL, status, duration, and `requestId` (without headers or bodies that could hold secrets).
- Vite dev-mode client error reporter (`apps/web/src/core/api/dev-error-reporter.ts` -> `/__dev/client-error`) forwards client runtime/contract errors to the `pnpm dev` terminal.
- Every outbound platform call logs to `api_call_log` (endpoint, status, latency, retries, error).
- `sync_runs` is the source of truth for sync health.
- `/health` (public liveness), `/health/connections` (connection diagnostics), and `/health/auth-check` (bearer verification).

## 17. Testing strategy

| Level | What | Notes |
|---|---|---|
| Unit | services, normalizers, money, guardrails, detectors | Pure and fast |
| Contract | adapters vs. **fixtures** built from official response shapes | Catches normalization bugs; no network |
| Integration | API + Postgres (Docker), sync idempotency | Run sync twice → no duplicates |
| Sandbox | real write calls against Google test account / Meta sandbox | Manual/CI-optional, behind env flag |
| E2E (light) | draft → validate → block → publish → audit | Mock mode |

Hard rules: **no real network calls in automated tests.** Money code and guardrails need explicit edge-case tests (rounding, currency mismatch, change-% boundary).

## 18. Mock data generator

Location: `adapters/mock/generator/`. **Seeded and deterministic** — same seed, same data.

Volume: 12 months of daily data; ~8 Google campaigns, ~10 Meta campaigns; ~2,000 search terms; ~30 creatives; 5–6 countries/regions; ~20k orders with touchpoints.

Realism:
- Weekday seasonality, gradual growth, event spikes (e.g., Eid/sales).
- Correlations: spend ↑ → clicks ↑; frequency ↑ → CTR ↓; **diminishing returns** (2× budget ≠ 2× sales).

Planted stories (each must be provable in a test):
1. A Meta creative that fatigues over ~2 weeks (frequency ↑, CTR ↓).
2. A Google campaign losing impression share because of budget.
3. A batch of irrelevant search terms burning spend.
4. One day where conversions drop to zero while clicks are normal (tracking broke).
5. Google and Meta both claiming the same orders (dedup discrepancy).

## 19. Frontend architecture

- **React 18 + Vite 6 + React Router 6 SPA** + Tailwind CSS + Radix/shadcn UI + Recharts (`apps/web`). See `docs/FRONTEND_PLAN.md` for full directory and boundary details.
- Typed API client (`core/api/client.ts`) validating responses against `packages/shared` zod schemas and managed by TanStack Query v5. **No business logic or DB access** in the web app.
- Global filter bar (date range, platform, account, campaign, compare-to) stored in URL query params (`GlobalFilterContext`), responsive desktop/mobile navigation (`Sidebar` + `MobileSidebar`), `CommandPalette` (`⌘K`) + keyboard chords, `RightPanelDrawer` inspector slot, and `LiveModeBanner` (live-mode warning + API-offline banner with retry).

Implemented views: **Overview · Google Ads · Meta Ads · Campaign Detail · Ad / Ad Group Performance · Cross-Channel (Blended P&L, Budget Forecast & VAT, Cohorts & LTV, SKU Profitability) · Approvals Inbox & Draft Detail · Ad Builder Wizard · Alerts · Website & SEO (GA4 Traffic, Funnel, GSC SEO, Multi-Touch Attribution) · Connections · Sync Engine · Audit Log · Settings (Guardrails, Unit Economics & FX, Users, Sessions).**

## 20. Configuration

```
MODE=demo                       # demo | sandbox | live  (default: demo)
APP_PORT=4000
API_TOKEN=adpilot-demo-token
DATABASE_URL=postgresql://adpilot:adpilot@localhost:5433/adpilot?schema=public
ENCRYPTION_KEY=                 # 32-byte base64 (required in MODE=live)
WORKSPACE_CURRENCY=USD
WORKSPACE_TIMEZONE=Asia/Dhaka
DEFAULT_COGS_PCT=60
SYNC_INCREMENTAL_LOOKBACK_DAYS=7
SYNC_ATTRIBUTION_REFRESH_DAYS=28
CORS_ORIGINS=

# Google Ads
GOOGLE_ADS_API_VERSION=v26
GOOGLE_ADS_CLIENT_ID=
GOOGLE_ADS_CLIENT_SECRET=
GOOGLE_ADS_REFRESH_TOKEN=
GOOGLE_ADS_DEVELOPER_TOKEN=
GOOGLE_ADS_LOGIN_CUSTOMER_ID=   # MCC
GOOGLE_ADS_CUSTOMER_ID=

# Meta Ads
META_GRAPH_API_VERSION=v26.0
META_APP_ID=
META_APP_SECRET=
META_SYSTEM_USER_TOKEN=
META_AD_ACCOUNT_ID=

# Optional GA4 & GSC + Webhooks
GA4_CLIENT_ID=
GA4_CLIENT_SECRET=
GA4_PROPERTY_ID=
GA4_REFRESH_TOKEN=
GSC_CLIENT_ID=
GSC_CLIENT_SECRET=
GSC_SITE_URL=
GSC_REFRESH_TOKEN=
ENABLE_PHASE2_CRON=true
WEBHOOK_SECRET=

# Auth & Admin Bootstrap
JWT_SECRET=                     # min 32 chars (required in MODE=live)
ACCESS_TOKEN_TTL_SECONDS=900
REFRESH_TOKEN_TTL_DAYS=30
AUTH_ALLOW_STATIC_API_TOKEN=    # defaults to 'false' in MODE=live, 'true' otherwise
ADMIN_EMAIL=
ADMIN_PASSWORD=
ADMIN_NAME=AdPilot Admin

# Guardrails (defaults; per-account policies override)
GUARDRAIL_MAX_DAILY_BUDGET_MICROS=50000000
GUARDRAIL_MAX_CHANGE_PCT=20
```

`.env` is git-ignored; only `.env.example` is committed. Config is validated at boot (`env.config.ts`); `MODE=live` requires `ENCRYPTION_KEY` and `JWT_SECRET` at boot, while platform credentials may live either in the encrypted DB vault (`connections.encryptedCredentials`) or in `.env` (checked at adapter resolution time).

## 21. Non-negotiable rules (security and safety)

1. Platform HTTP/API clients only under `src/adapters/`.
2. Every platform call goes through `PlatformAdapter`.
3. Money is `BigInt` micros + currency. Never `number`/float. JSON → string.
4. Time is UTC; account timezone is stored separately.
5. Sync and fact writes are idempotent (`ON CONFLICT`).
6. New campaigns are always created **PAUSED**. Never directly ACTIVE.
7. Every write: `GuardedWriteExecutor` (validate → guardrails → audit). No bypass.
8. No secrets in code, logs, or git. Environment/DB vault only; encrypted at rest.
9. No real network calls in tests.
10. `MODE` defaults to `demo`; `live` requires explicit config.
11. Ask before adding a new dependency.
12. Agents never receive real credentials in development.

## 22. Risks and open questions

| ID | Risk / question | Mitigation |
|---|---|---|
| R1 | **Google Ads has no official Node.js client library** | Resolved via a direct typed REST client (`GoogleAdsClient`, API `v26`) behind `GoogleAdapter` with zero third-party SDK dependencies |
| R2 | Read-path response shapes are inferred (sandbox/test accounts return no performance data) | Build fixtures from official docs; contract tests; connection diagnostics |
| R3 | Google OAuth app in "Testing" mode may expire refresh tokens quickly | Documented in `docs/API.md` §4 ("Connect real or test accounts") |
| R4 | Meta sandbox restricts some creation calls | Documented in `docs/API.md` §4; covered by validate-only + fixture contract tests |
| R5 | A third party connecting their own account needs access to our app (roles) or BYO credentials | Support BYO credentials in encrypted vault + `ADMIN` auth sessions |
| R6 | Meta changes attribution windows / history limits | Persist data early; keep attribution settings explicit in normalizer |
| R7 | Prisma bulk upsert performance | Raw SQL `ON CONFLICT` in batches (§10) |

## 23. Milestones

| # | Milestone | Done when | Status |
|---|---|---|---|
| M0 | Scaffold: pnpm, NestJS, React + Vite SPA, Docker Compose, config, `/health` | `make up` runs the stack | Done |
| M1 | Prisma schema + migrations, BigInt serialization interceptor | Migration runs; model tests pass | Done |
| M2 | Adapter interface + domain types + MockAdapter + generator | Deterministic 12-month data; planted stories proven by tests | Done |
| M3 | Sync service (bulk upsert, backfill, SyncRun/Cursor) | Running twice yields no duplicates | Done |
| M4 | Analytics endpoints with filters | Every endpoint has tests | Done |
| M5 | Google + Meta read adapters + normalizers + contract tests | Fixture normalization tests pass | Done |
| M6 | Write path: drafts, validate, guardrails, audit (Mock first) | Violations are blocked; everything audited | Done |
| M7 | Token vault, OAuth, diagnostics; sandbox write calls; M7.5 platform ops | `/health/connections` gives precise messages | Done |
| M8 | Frontend MVP & Phase 2–3 workspace pages | All workspace views work end-to-end | Done |
| M9 | Docs (`ARCHITECTURE.md`, `API.md`, `DATA_MODEL.md`), OpenAPI export, demo seed | A newcomer runs it cleanly | Done |

## 24. Decision records (short)

| Decision | Choice | Rationale |
|---|---|---|
| Backend framework | NestJS over Express | DI fits the adapter pattern; enforced structure; agents follow conventions |
| Frontend/back split | React 18 + Vite SPA (`apps/web`) is UI-only | Keeps backend ownership clear and testable |
| ORM | Prisma + raw SQL for bulk | Typed migrations; upsert performance where it matters |
| Money type | BigInt micros | Matches Google; avoids float errors |
| Facts table | Polymorphic `entityId` | One table for all levels; denormalized `campaignId` for speed |
| Sync window | Re-pull last 7 days (`SYNC_INCREMENTAL_LOOKBACK_DAYS`) + 28d nightly refresh | Handles late conversions and attribution |
| Demo strategy | Deterministic mock behind the real interface | Same code path for demo and live |
| Write safety | PAUSED-first + guardrails + audit via `GuardedWriteExecutor` | Real money is at stake |

## 25. Demo script (10 minutes)

1. Architecture diagram (§3) and the role-segregated adapter interfaces in code.
2. `MODE=demo` dashboard → Overview (KPIs + Recognized Unit Economics strip).
3. Meta: creative fatigue detected → alert.
4. Google: search-term waste → add negative keywords.
5. Cross-channel: blended ROAS/MER, P&L waterfall, marginal ROAS, budget simulator, forecast/VAT, cohorts, and SKU ad profitability.
6. Ad builder: draft → validate → **guardrail blocks** an oversized budget → fix → publish (PAUSED).
7. Audit log shows every step with before/after.
8. `/health/connections` and `/ops/connections`: what happens when real credentials are supplied; see `docs/API.md` §4.

# AdPilot — Master Product & Engineering Plan

> **A Centralized Marketing Operating System**
> Internal-first Marketing Operations, Analytics, Campaign Execution, and Future AI Automation Platform.
> **Target Business Website:** https://www.globalbrand.com.bd/

---

## 1. Core Problem & Objective

Modern digital marketing operations for a business are fragmented across disconnected platforms:
- **Google Ads** for search, display, video, and PMax campaigns.
- **Meta Ads Manager** for Facebook and Instagram campaigns.
- **Google Analytics 4 (GA4)** for website visitor behavior and session analytics.
- **Google Search Console (GSC)** for organic search performance.
- **Website / CRM / Internal Databases** for actual leads, customers, orders, and revenue.
- **Manual Spreadsheets & Reports** for cross-channel comparison and budget decisions.

### Key Business Questions AdPilot Solves
When a business spends money across Google and Meta, stakeholders need one place to answer:
1. How much total budget was spent across all channels?
2. How many leads, customers, and sales came from each platform?
3. Which campaigns and ad groups/ad sets generated real revenue vs. wasted spend?
4. Which creatives and audiences are performing best (or suffering from fatigue)?
5. Which campaign budgets should be scaled up or paused?
6. Which website pages drive the highest conversion rates?
7. What should the next marketing action or strategy be?

**AdPilot** brings marketing data ingestion, cross-channel analytics, campaign execution with safety guardrails, website/revenue attribution, and future AI-driven optimization into one unified system.

---

## 2. What Kind of Product is AdPilot?

AdPilot is a unified platform composed of three interconnected systems:

### System 01: Marketing Data & Analytics Platform
Collects, normalizes, and stores historical and daily data from Google Ads, Meta Ads, website tracking, GA4, and Search Console in PostgreSQL for fast, unified analysis.

### System 02: Marketing Management & Execution Platform
Allows operators to create campaigns, edit budgets, pause/enable ads, manage creatives, and publish changes directly from a single dashboard through a strict safety pipeline.

### System 03: AI Marketing Automation Platform (Future Phase)
Continuously analyzes cross-channel performance, detects anomalies/opportunities, recommends actions (budget shifts, creative rotation, SEO improvements), requests human approval, and executes approved actions via safe backend tools.

---

## 3. Business Website vs. AdPilot Dashboard

A critical architectural distinction exists between two separate web applications:

| Aspect | Business Website (`https://www.globalbrand.com.bd/`) | AdPilot Dashboard (`apps/web`) |
| :--- | :--- | :--- |
| **Audience** | External visitors, leads, and customers | Internal marketing team & leadership |
| **Purpose** | Product/service pages, landing pages, lead forms, checkout/purchase flow | Marketing control panel for analytics, campaign execution, and diagnostics |
| **Role in Data Flow** | Generates visitor events, leads, orders, and conversion data | Consumes normalized analytics and executes marketing operations via `apps/api` |

AdPilot is **not** a public storefront; it integrates with the business website (`https://www.globalbrand.com.bd/`) tracking and backend order/customer data to close the attribution loop.

---

## 4. Tracking & Attribution Architecture (Phase 2 Integration)

Seeing ad platform metrics alone is not enough to understand true ROI. AdPilot connects ad spend to the full customer journey using:

- **Google Tag Manager (GTM):** Manages website tags and triggers for events (`purchase`, `generate_lead`, `add_to_cart`, button clicks).
- **Google Analytics 4 (GA4):** Tracks traffic sources, page views, session engagement, and on-site conversion events.
- **Meta Pixel:** Client-side browser tracking for Meta ad visitors and conversion events.
- **Meta Conversions API (CAPI):** Server-side conversion event delivery from the backend to Meta for resilient attribution.
- **Google Search Console (GSC):** Organic search queries, clicks, impressions, CTR, and average position.
- **Click & UTM Identifiers:** Captures `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `utm_term`, `gclid`, and `fbclid` on customer touchpoints.

> **Important Principle:** Raw tracking events, GA4 reports, and ad-platform conversion counts are distinct signals. AdPilot reconciles and deduplicates them against internal `Customer`, `Order`, and `TouchPoint` records.

---

## 5. High-Level System Architecture

```text
+-------------------------------------------------------------------+
|                   External Marketing Platforms                    |
|     Google Ads  |  Meta Ads  |  GA4  |  GSC  |  Future Channels   |
+-------------------------------------------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
|             Integration / Platform Adapter Layer                  |
|      GoogleAdapter  |  MetaAdapter  |  MockAdapter (Seeded)       |
|       (Strictly isolated in apps/api/src/adapters/)               |
+-------------------------------------------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
|            Data Ingestion & Normalization Engine                  |
|     Fetch -> Validate -> Transform -> Deduplicate -> Upsert       |
+-------------------------------------------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
|                  PostgreSQL + Prisma Database                     |
|   Campaigns | Metrics | Customers | Orders | Sync | Audit | Draft |
+-------------------------------------------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
|                 NestJS Backend Engine (apps/api)                  |
|   Analytics | Campaign Ops | Guardrails | Diagnostics | REST API  |
+-------------------------------------------------------------------+
                |                                   |
                v                                   v
+-------------------------------+   +-------------------------------+
| React 18 + Vite SPA (apps/web)|   |   AI Agent Layer (Foundation) |
| Overview, Google, Meta,       |   |   Deterministic Rules Preview |
| Cross-Channel, Ad Builder,    |   |   & Guarded Agent Tables      |
| Approvals, Alerts, Website,   |   |   (Live LLM Execution Future) |
| Connections, Sync, Audit, Ops |   +-------------------------------+
+-------------------------------+
```

- **Strict Boundary:** All platform reads and campaign writes pass through the NestJS backend (`apps/api`). Neither the React SPA frontend (`apps/web`) nor future AI agents ever call Google, Meta, GA4, or GSC APIs directly.

### Core Backend Modules (`apps/api/src/modules/`, `adapters/`, & `common/`)

| Module / Layer | Responsibility |
| :--- | :--- |
| `auth` | Admin authentication (`ADMIN`), scrypt password hashing, HS256 JWTs, refresh token rotation & session management |
| `connections` | Google/Meta OAuth & System User credentials, `MarketingIntegration` (GA4/GSC), AES-256-GCM `TokenVaultService`, ad account discovery & diagnostics |
| `adapters` | Platform-specific REST clients & normalizers behind `PlatformAdapter` (`GoogleAdapter`, `MetaAdapter`, `MockAdapter`) and `MarketingSourceFactory` (`Ga4DataClient`, `SearchConsoleClient`) |
| `sync` | Scheduled sync jobs (hourly incremental, 6h structure & GA4/GSC, nightly 28d attribution refresh), backfill, cursor checkpointing, retry logic |
| `analytics` | Core KPIs (`CPM`, `CPC`, `ROAS`, `POAS`, `AOV`), entity performance, breakdowns, true unit economics, budget forecast/VAT, cohorts, SKU profitability, GA4, GSC, & attribution (`AnalyticsService` + `Phase2AnalyticsService`) |
| `campaigns` | Draft lifecycle (`DraftsService`, `DraftPublisherService`), campaigns, ad groups/ad sets, ads, creatives, keywords & negative keywords |
| `guardrails` | Budget caps, max percentage change limits, bid/ROAS bounds, approval policy checks, monthly `BudgetPlan`s & `ExchangeRate`s |
| `common/write-pipeline` | `GuardedWriteExecutor` enforcing validate → guardrail check → execute → immutable `audit_log` (`SUCCESS` / `BLOCKED` / `FAILED`) |
| `audit` | Append-only before/after audit trail queries for every write operation |
| `alerts` | Creative fatigue, budget pacing, tracking-broken, and anomaly detection |
| `annotations` | Chart date annotations |
| `health` | Liveness probe (`/health`), connection diagnostics (`/health/connections`), and auth check |
| `ingestion` | Storefront order/lead webhooks (`POST/PATCH /webhooks/orders`, `POST/GET /webhooks/leads`) & SKU COGS (`products`) |
| `platform-ops` | M7.5 media uploads, Customer Match & Lookalike audiences, CAPI/Enhanced Conversions, Keyword Planner & targeting discovery, extensions, lead forms, catalogs, and A/B experiments |
| `recommendations` | Deterministic threshold rules preview (`DETERMINISTIC_RULES_V1`) producing reviewable drafts |

---

## 6. Unified Google & Meta Handling: The Platform Adapter Pattern

Google Ads and Meta Ads have different hierarchies and capabilities:
- **Google Ads:** `Campaign -> Ad Group -> Ads + Keywords` (plus Search Terms, Quality Score, Impression Share, Auction Insights).
- **Meta Ads:** `Campaign -> Ad Set -> Ads + Creatives` (plus Placements, Age/Gender breakdowns, Frequency/Creative Fatigue, Video retention).

### Common `PlatformAdapter` Contract
All adapters implement 9 role-segregated interfaces (`AdapterHealth`, `PlatformReader`, `CampaignWriter`, `KeywordWriter`, `MediaPublisher`, `AudienceManager`, `ConversionManager`, `DiscoveryProvider`, `AdvancedFormatsManager`) composed into `PlatformAdapter` and injected via the `PLATFORM_ADAPTERS` token (`adapter.factory.ts`), including:
- `listAccounts()` & `listStructure()`
- `fetchMetrics()`, `fetchBreakdown()`, `fetchSearchTerms()`, `fetchAuctionInsights()`, & `fetchQuality()`
- `validateDraft()`, `createCampaign()`, `publishCampaignTree()`, `updateBudget()`, `setStatus()`, `updateCampaignBidding()`, `updateAdGroupBid()`, `updateSchedule()`, & `updateTargeting()`
- `checkConnection()`

Platform-specific capabilities (e.g., Google search terms/quality score/keyword ideas vs. Meta placement/creative fatigue/lookalike audiences) are declared in `PLATFORM_CAPABILITIES` (`platform-capabilities.ts`) and checked via `supportsCapability(...)` rather than hard-coding platform branches.

### Runtime Execution Modes (`MODE`)
| Mode | Purpose |
| :--- | :--- |
| `DEMO` (Default) | Uses `MockAdapter` with deterministic, seeded data (including planted analytical stories) and stateful in-memory/DB mock writes. Zero network calls. |
| `SANDBOX` | Uses real `GoogleAdapter` / `MetaAdapter` against test/sandbox ad accounts. |
| `LIVE` | Production mode connected to live advertising accounts with full guardrails enforced. |

---

## 7. Database Model Architecture (PostgreSQL + Prisma)

The database schema (`apps/api/prisma/schema.prisma`, 36 models across migrations `0001`–`0009`) is organized into 9 domain groups:

1. **Connection & Account Data:** `Connection`, `AdAccount`, `MarketingIntegration` (GA4/GSC encrypted OAuth credentials, property IDs, status).
2. **Campaign Structure:** `Campaign`, `AdGroup`, `Ad`, `Creative`, `Keyword`, `NegativeKeyword`.
3. **Marketing Analytics Data:** `MetricDaily`, `MetricBreakdown`, `SearchTerm`, `AuctionInsight`.
4. **Business & Unit Economics Data:** `Customer`, `Order` (with `OrderStatus`, COGS, shipping, payment fees, signed `grossProfitMicros`), `Product`, `OrderItem`, `AdProductLink`, `TouchPoint`, `WebsiteLead`.
5. **Campaign Execution, Safety & Governance:** `Draft`, `GuardrailPolicy`, `BudgetPlan` (`budgets`), `ExchangeRate`, `AuditLog` (capturing `before`, `after`, actor, and `mode`).
6. **Sync & Operational Monitoring:** `SyncRun`, `SyncCursor`, `ApiCallLog`, `Alert`, `Annotation`.
7. **Website, GA4, SEO & Feed Diagnostics:** `Ga4TrafficDaily`, `Ga4LandingPageDaily`, `FunnelStepDaily`, `OrganicKeywordDaily`, `FeedHealthSnapshot` (`feed_status`).
8. **Platform Ops (M7.5):** `MediaAsset`, `Audience`, `ConversionTracker`, `ConversionEventLog`, `AdExtension`, `LeadItem`, `ProductCatalog`, `Experiment`.
9. **Auth & Guarded Agent Foundation:** `User`, `AuthSession`, `AgentRuleConfig`, `AgentRun`, `AgentProposal`, `ActionOutcome`.

---

## 8. Dashboard Views (`apps/web`)

The React 18 + Vite 6 + React Router 6 SPA (`apps/web`) provides full operational views across 4 navigation groups (plus deep drill-down routes):

1. **Overview (`/`):** 10-card KPI strip (`Spend`, `Impressions`, `Clicks`, `CTR`, `CPC`, `CPM`, `Conversions`, `CPA`, `Conv. Value`, `ROAS`), Recognized Unit Economics strip (`Net Revenue`, `Valid Orders`, `AOV`, `Gross Profit`, `Net Profit`, `MER`, `POAS`), timeseries with annotations, platform comparison, pacing, and top/bottom campaigns.
2. **Google Ads (`/channels/google`):** Campaigns drill-down, Search Terms waste + bulk negative keywords, Quality Score, Auction Insights, Breakdowns, and Assets & Tracking.
3. **Meta Ads (`/channels/meta`):** Campaigns, Ad Sets, Ads, Creatives + video retention funnel, Creative Fatigue, Breakdowns, and Assets & Tracking.
4. **Campaign & Entity Detail (`/campaigns/:id`, `/analytics/ads/:id`, `/analytics/ad-groups/:id`):** Guarded status/budget/bidding/negative-keyword controls, KPI strips, trend charts, and ad/group historical performance.
5. **Cross-Channel (`/cross-channel`):** Blended P&L & Unit Economics waterfall, Spend vs. Revenue mix, Claimed vs. Actual orders, Marginal ROAS & Budget Simulator, plus tabs for **Budget Forecast & VAT**, **Customer Cohorts & LTV**, and **SKU Ad Profitability**.
6. **Approvals Inbox & Ad Builder (`/approvals`, `/approvals/drafts/:id`, `/builder`, `/builder/new`, `/builder/:id/edit`):** Multi-step campaign wizard with live SERP/Feed previews and keyword/targeting discovery, deterministic rule-based recommendations preview, validate/approve/reject/publish (`PAUSED`) pipeline, and explicit Type-to-Confirm activation.
7. **Website & SEO (`/intelligence/website`) & Alerts (`/intelligence/alerts`):** GA4 Traffic & Landing Pages, GA4 Conversion Funnel, GSC SEO vs. Paid Search overlap, Multi-Touch Attribution, and Alerts Inbox.
8. **Governance (`/ops/connections`, `/ops/sync`, `/ops/audit`, `/ops/settings`):** Ad & GA4/GSC connection diagnostics, Sync Engine runs/cursors, Audit Log with before/after diffs, and Settings (Guardrails, Unit Economics & FX, Admin Users, Sessions).

---

## 9. Safe Campaign Execution Workflow

Every write operation (creating a campaign, updating a budget, changing status, adding negative keywords) executes through `GuardedWriteExecutor.run` across `DraftsService`, `DraftPublisherService`, and write services (`CampaignWritesService`, `AdGroupWritesService`, `AdWritesService`, `KeywordsService`):

1. **Create Draft:** User (or rule-based recommendation) specifies objective, budget, targeting, placement, and creative in a `Draft`.
2. **Validate (`validateDraft`):** Pure validation against Zod schemas and platform rules with no side effects.
3. **Guardrail Check (`GuardrailsService`):** Checks maximum daily/lifetime budget limits, maximum budget change percentage, bid/ROAS bounds, currency match, and whether human approval is required.
4. **Approve:** Human reviewer approves the draft if required by policy.
5. **Publish (Always `PAUSED` for creations):** `DraftPublisherService` atomically claims the draft (`PUBLISHING`) and calls the platform adapter to create entities in `PAUSED` status (or execute `BUDGET_CHANGE` / `STATUS_CHANGE`). **Never creates an `ACTIVE` campaign directly.**
6. **Audit Log:** `GuardedWriteExecutor` writes an immutable `AuditLog` entry (`SUCCESS`, `BLOCKED`, or `FAILED`) containing the `before` state, `after` state, execution `mode`, `requestId`, and timestamp.
7. **Explicit Activation:** Activating a paused campaign requires a separate, explicit confirmation and guardrail/audit pass.

---

## 10. Future AI Marketing Agent Architecture (Phase 3)

The AI Marketing Agent operates in a closed, supervised loop:

```text
1. Collect Data (Ads, Website, Orders, SEO)
       |
       v
2. Analyze (Detect poor ROAS, creative fatigue, keyword opportunities, anomalies)
       |
       v
3. Recommend (Propose budget adjustments, ad pauses, new ad copy, negative keywords, SEO fixes)
       |
       v
4. Human Approval (Review, Approve, Reject, or Dry-Run)
       |
       v
5. Execute (Invoke safe AdPilot Backend Tools: get_campaign_performance, pause_campaign, update_budget)
       |
       v
6. Measure Results (Evaluate post-action impact and continue cycle)
```

- **Safety Guarantee:** The AI agent never holds raw Google/Meta credentials and cannot bypass `GuardrailService` or `AuditLog`.

---

## 11. Phased Delivery Roadmap

### Phase 1 — Core Google + Meta Marketing Control (Implemented)
- `pnpm` monorepo (`packages/shared`, `apps/api`, `apps/web`)
- NestJS Backend Foundation + PostgreSQL + Prisma schema (`0001`–`0006`) + Admin Auth (`User`, `AuthSession`)
- Role-segregated `PlatformAdapter` interfaces + `MockAdapter` with deterministic seeded data
- `GoogleAdapter` (`v26` REST) and `MetaAdapter` (`v26.0` Graph API) + normalizers + M7.5 platform ops
- Account & campaign synchronization with idempotent bulk upserts
- Analytics engine & full React 18 + Vite SPA workspace views
- Safe Write Pipeline (`GuardedWriteExecutor` + `Draft -> Validate -> Guardrail -> Approve -> Publishing -> Publish PAUSED -> AuditLog`)
- Connection diagnostics & health checks

### Phase 2 — Website, Attribution & Conversion Intelligence (Implemented)
- Full GA4 Data API `v1beta` integration (`Ga4TrafficDaily`, `Ga4LandingPageDaily`, `FunnelStepDaily`)
- Meta Pixel & Meta Conversions API (CAPI) + Google Enhanced Click Conversions server-side pipeline
- Google Search Console (GSC) organic search sync & paid overlap detection
- First-party order & lead webhooks (`POST/PATCH /webhooks/orders`, `POST/GET /webhooks/leads`), customer identity hashing, and multi-touch attribution

### Phase 3 & Unit Economics Foundation (`M3-1`–`M3-6` & `M4-3`, Implemented)
- Recognized Unit Economics (`OrderStatus` filtering, SKU COGS, `AOV`, `Gross/Net Profit`, `POAS`, `MER`, `nCAC`, multi-currency `ExchangeRate`s)
- Campaign/Ad `trueMetrics`, SKU Ad Profitability, Monthly `BudgetPlan` & VAT Forecast, Customer Cohort LTV & Retention, and Entity Performance (`/analytics/entities/:type/:id`)
- Deterministic rule-based optimization preview (`/ai/recommendations`, `DETERMINISTIC_RULES_V1`) + Phase 4 guarded agent database foundation (`agent_rules`, `agent_runs`, `proposals`, `action_outcomes`)

### Phase 4 & Ecosystem Expansion (Upcoming)
- Live LLM Marketing Agent orchestration & automated outcome evaluation loop on top of the `0008` guarded agent tables
- WooCommerce REST pull adapter (plugging directly into `products`, `orders`, and `order_items`)
- TikTok Ads & LinkedIn Ads adapters and additional CRM/e-commerce connectors

---

## 12. Technology Stack

| Layer | Technology |
| :--- | :--- |
| **Monorepo** | `pnpm` workspaces (`apps/api`, `apps/web`, `packages/shared`) |
| **Language** | TypeScript (`strict: true`, no `any`) |
| **Frontend** | React 18 + Vite 6 + React Router 6 SPA |
| **UI & Styling** | Tailwind CSS + Radix/shadcn UI + `cmdk` + `sonner` + `lucide-react` |
| **Charts & Tables** | Recharts + TanStack Table v9 |
| **Client Data Fetching** | TanStack Query v5 + typed API client using `packages/shared` |
| **Backend** | NestJS (Modular Monolith: `Controller -> Service -> Repository | Adapter Interface`) |
| **Database & ORM** | PostgreSQL 16 + Prisma ORM (plus raw SQL `ON CONFLICT` for bulk upserts) |
| **Validation** | Zod schemas in `packages/shared` + `react-hook-form` |
| **Scheduling** | `@nestjs/schedule` |
| **Testing** | Jest + Supertest (unit, contract tests with fixtures, e2e tests) |
| **Code Quality** | ESLint (with boundary rules) + Prettier |
| **Local Infra** | Docker Compose (PostgreSQL 16 on port `5433`) |

---

## 13. Golden Engineering Principles

1. **Adapter Isolation:** Google/Meta SDK or HTTP code lives **only** in `apps/api/src/adapters/`. Services depend strictly on the `PlatformAdapter` interface (`PLATFORM_ADAPTERS` token).
2. **Money Precision:** Money is **never** stored or calculated as float or JS `number`. Use `bigint` micros + currency code in DB/backend, and serialize `bigint` as `string` in JSON.
3. **Time Precision:** All timestamps are stored in `UTC`. Account timezone is stored explicitly as a separate IANA timezone field on `AdAccount`.
4. **Idempotent Sync:** Repeating a sync for the same date range never duplicates rows. Bulk metric writes use PostgreSQL raw SQL `INSERT ... ON CONFLICT DO UPDATE`.
5. **Safe Writes by Default:** New campaigns are **always** created `PAUSED`. Every write goes through `validate -> guardrail check -> execute -> audit_log (before/after)`.
6. **Default Demo Mode:** Default `MODE` is `demo`. Never default to `live`.
7. **Zero Real Network in Tests:** Unit, contract, and e2e tests run against deterministic fixtures and mocks—never live external APIs.
8. **Strict Frontend Separation:** `apps/web` contains no database queries or business logic; it only talks to `apps/api` through typed schemas.
9. **Secret Hygiene:** Secrets come exclusively from environment variables—never hardcoded in code, logs, fixtures, or git.

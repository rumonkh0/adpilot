# AdPilot — Architecture

> Place at `docs/ARCHITECTURE.md`. Companion files: `apps/api/prisma/schema.prisma` (data model), `docs/API.md` (endpoint reference), `docs/CONNECT_REAL_ACCOUNTS.md` (going live).
> Coding agents (Antigravity): read this file fully before any task. Rules in §6 and §21 are non-negotiable.

---

## 1. Overview

AdPilot is a backend-centric platform for managing **Google Ads** and **Meta Ads** from one place. It:

1. **Reads** performance data from both platforms and stores it permanently in its own PostgreSQL database.
2. **Serves** that data through a REST API for deep analytics (breakdowns, search-term waste, creative fatigue, cross-channel ROAS, budget simulation).
3. **Writes** to the platforms (create campaigns, change budgets, pause/activate) through a guarded **Draft → Validate → Approve → Publish (PAUSED) → Activate** flow with an audit trail.

The MVP runs on **mock data** (`MODE=demo`). Real integrations are fully implemented behind the same interface, so going live is a configuration change (credentials + `MODE`), not a rewrite.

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
- Mobile layouts.
- AI agents / autonomous optimization.
- Automation rules engine, report scheduler (Phase 2).

## 3. Architecture at a glance

```
┌────────────────────────────────────────────────────────────────┐
│  apps/web  (Next.js, App Router)                                │
│  UI only. Talks to the API over REST. No business logic, no DB. │
└───────────────────────────────┬────────────────────────────────┘
                                │ HTTPS / JSON  (/api/v1)
┌───────────────────────────────▼────────────────────────────────┐
│  apps/api  (NestJS)                                             │
│                                                                 │
│  Controllers      validation (zod), DTO mapping, auth guard     │
│       │                                                         │
│  Services         analytics · campaigns · guardrails · audit    │
│       │           alerts · connections · sync                   │
│       │                                                         │
│  AdapterFactory ──► PlatformAdapter (interface)                 │
│       │               ├─ MockAdapter    (MODE=demo)             │
│       │               ├─ GoogleAdapter  (sandbox | live)        │
│       │               └─ MetaAdapter    (sandbox | live)        │
│       │                       │                                 │
│       │               Normalizer → common domain types          │
│       │                                                         │
│  Repositories (Prisma + raw SQL for bulk upsert)                │
└───────────────────────────────┬────────────────────────────────┘
                                │
                         PostgreSQL
                                ▲
              Sync workers (scheduler → adapter → normalizer → upsert)
```

The one idea that holds the design together: **platform SDKs live only inside `adapters/`.** Everything else speaks the common domain model.

## 4. Tech stack

| Layer | Choice | Notes |
|---|---|---|
| Language | TypeScript (`strict`) | One language across api, web, shared |
| API | NestJS | Modules + DI map cleanly onto the adapter pattern |
| ORM | Prisma | Migrations + typed client. **Bulk writes use raw SQL** (`ON CONFLICT`) |
| DB | PostgreSQL 16 (Docker) | |
| Validation | zod (shared schemas) | `packages/shared` |
| Scheduling | `@nestjs/schedule` | Upgrade path: BullMQ + Redis |
| Meta SDK | `facebook-nodejs-business-sdk` | Official |
| Google Ads | **Verify at M5** | See §22, risk R1 |
| Tests | Jest + supertest | No real network calls in tests |
| Lint/format | ESLint, Prettier, `tsc --strict` | `any` is forbidden |
| Frontend | Next.js + Tailwind + shadcn/ui + Recharts/ECharts | |
| Monorepo | pnpm workspaces | |
| Local infra | Docker Compose, Makefile | `make up` runs everything |

## 5. Repository layout

```
adpilot/
├── AGENTS.md
├── .agents/rules/  .agents/skills/
├── docker-compose.yml  Makefile  .env.example
├── docs/
│   ├── ARCHITECTURE.md  API.md  DATA_MODEL.md  CONNECT_REAL_ACCOUNTS.md
│   └── vendor/                     # official Google/Meta API docs for agents
├── apps/
│   ├── api/
│   │   ├── prisma/schema.prisma
│   │   ├── src/
│   │   │   ├── modules/
│   │   │   │   ├── connections/    # credentials, OAuth, token vault, diagnostics
│   │   │   │   ├── sync/           # scheduler, jobs, upsert, backfill
│   │   │   │   ├── analytics/
│   │   │   │   ├── campaigns/      # drafts, publish, status/budget
│   │   │   │   ├── guardrails/
│   │   │   │   ├── audit/
│   │   │   │   ├── alerts/
│   │   │   │   └── health/
│   │   │   ├── adapters/
│   │   │   │   ├── platform-adapter.interface.ts
│   │   │   │   ├── adapter.factory.ts
│   │   │   │   ├── mock/           # MockAdapter + generator/
│   │   │   │   ├── google/         # client, reader, writer, normalizer
│   │   │   │   └── meta/           # client, reader, writer, normalizer
│   │   │   ├── domain/             # Campaign, MetricRow, Money, ... (pure types)
│   │   │   ├── common/             # money, retry, rate-limit, errors, request-id, logging
│   │   │   └── prisma/
│   │   └── test/                   # unit/ contract/ integration/ fixtures/
│   └── web/                        # Next.js
└── packages/
    └── shared/                     # zod schemas, DTO types shared by api + web
```

## 6. Layering and dependency rules

```
Controller → Service → (AdapterFactory → PlatformAdapter) | Repository
```

1. **Controllers** validate input, call one service method, map output. No business logic, no Prisma.
2. **Services** hold business logic. They never import a platform SDK.
3. **Platform SDKs** (`google-ads*`, `facebook-nodejs-business-sdk`, raw HTTP to Google/Meta) are imported **only** under `src/adapters/google|meta`.
4. **`analytics` reads only from the database.** It never calls an adapter. Data arrives through sync.
5. **Every write** to a platform goes through: `GuardrailsService.check()` → adapter → `AuditService.record()`. No exceptions, no shortcuts.
6. **`apps/web` contains no business logic and no database access.** No Next.js API routes or server actions that implement domain behavior.
7. `domain/` has no framework or SDK imports.

## 7. Operating modes

`MODE` is set via environment variable and selects the adapter implementation. **Default is `demo`. Never default to `live`.**

| Mode | Adapter | Data source | Writes |
|---|---|---|---|
| `demo` | `MockAdapter` | Seeded generator (deterministic) | Local DB only |
| `sandbox` | `GoogleAdapter` / `MetaAdapter` | Google test account / Meta sandbox ad account | Real API calls, no real spend |
| `live` | `GoogleAdapter` / `MetaAdapter` | Real accounts | Real API calls, guardrails enforced, PAUSED-first |

Notes:
- Google test accounts and Meta sandbox accounts **do not serve ads**, so they produce no impressions/spend. Read paths in `sandbox` are covered by **contract tests against fixtures** built from official response shapes; write paths are verified with real calls.
- `AdapterFactory` resolves the adapter per `Connection` using NestJS DI (`PLATFORM_ADAPTER` token).
- Each `Connection` stores its own `mode`. The global `MODE` is the default for new connections.

## 8. Platform adapter contract

```ts
// adapters/platform-adapter.interface.ts
export interface PlatformAdapter {
  readonly platform: Platform;

  // --- Read ---
  listAccounts(): Promise<AdAccount[]>;
  listStructure(accountId: string): Promise<AccountStructure>; // campaigns, ad groups, ads, creatives
  fetchMetrics(q: MetricQuery): Promise<MetricRow[]>;           // level: campaign|ad_group|ad|keyword
  fetchBreakdown(q: BreakdownQuery): Promise<BreakdownRow[]>;
  fetchSearchTerms(q: SearchTermQuery): Promise<SearchTermRow[]>; // Meta: throws NotSupportedError
  fetchQuality(q: QualityQuery): Promise<QualityRow[]>;          // QS components / Meta rankings

  // --- Write (all callers must pass guardrails first) ---
  validateDraft(draft: DraftPayload): Promise<ValidationResult>; // changes nothing on the platform
  createCampaign(draft: DraftPayload): Promise<ExternalRef>;     // ALWAYS created PAUSED
  setStatus(ref: ExternalRef, status: EntityStatus): Promise<void>;
  updateBudget(ref: ExternalRef, budget: Money): Promise<void>;
  updateCampaignBidding(ref: ExternalRef, input: UpdateCampaignBiddingInput): Promise<void>;
  updateAdGroupBid(ref: ExternalRef, bid: Money, bidStrategy?: string): Promise<void>;
  addNegativeKeywords(ref: ExternalRef, kws: NegativeKeywordInput[]): Promise<void>; // Google

  // --- Health ---
  checkConnection(): Promise<ConnectionReport>;
}
```

Contract rules:
- All methods return **normalized domain types**, never SDK objects.
- `createCampaign` must create in `PAUSED`; an adapter that cannot guarantee this must throw.
- Unsupported features throw `NotSupportedError` (typed), not return empty data.
- Adapters throw typed errors (§15). They never leak raw SDK exceptions.
- `Money = { amountMicros: bigint; currency: string }`.

### Normalizer responsibilities
- Convert Google `cost_micros` and Meta decimal `spend` into `amountMicros` (BigInt) with currency.
- Map platform statuses to `EntityStatus`.
- Map Meta `action_values` / `actions` to `conversions` and `conversionValueMicros` using the account's configured conversion action.
- Convert timestamps to UTC, and map metric days to the **account timezone** date.
- Map Google/Meta hierarchy: Campaign → (Ad Group | Ad Set) → Ad.

## 9. Data model

Authoritative definition: `apps/api/prisma/schema.prisma`. Summary:

| Area | Tables |
|---|---|
| Connections | `connections`, `ad_accounts` |
| Structure | `campaigns`, `ad_groups`, `ads`, `creatives`, `keywords`, `negative_keywords` |
| Facts | `metrics_daily`, `metrics_breakdown`, `search_terms`, `auction_insights` |
| Business data | `customers`, `orders`, `touchpoints`, `website_leads` |
| Write path | `drafts`, `guardrail_policies`, `audit_log` |
| Platform ops (M7.5) | `media_assets`, `audiences`, `conversion_trackers`, `conversion_event_logs`, `ad_extensions`, `leads`, `product_catalogs`, `experiments` |
| Sync / ops | `sync_runs`, `sync_cursors`, `api_call_log`, `alerts`, `annotations` |
| Phase 2 | `funnel_steps_daily`, `organic_keywords_daily` |
| Auth | `users`, `auth_sessions` |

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
| `METRICS_DAILY`, `BREAKDOWNS`, `SEARCH_TERMS`, `QUALITY` | hourly (incremental) | **re-pull the last 3 days** every run (late conversions / attribution) |
| `GA4_FUNNEL`, `GSC_SEO` (`Phase2AnalyticsService`) | every 6h (`ENABLE_PHASE2_CRON`) | GA4 3-day & GSC 5-day rolling lookback |
| Nightly refresh | 02:00 account TZ | last 30 days |
| Backfill | on first connect / on demand | full history, in 7–14 day chunks |

Rules:
- **Incremental start** = `SyncCursor.lastSuccessfulDate − 3 days`.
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
POST /drafts/:id/publish     → adapter.createCampaign (PAUSED) → PUBLISHED
POST /campaigns/:id/activate → explicit confirmation → ACTIVE
```

**Guardrail checks** (`guardrail_policies`, resolved by most specific scope: ACCOUNT > PLATFORM > GLOBAL):
- `maxDailyBudgetMicros` per campaign/ad set.
- `maxChangePct` per single budget change.
- `requireApproval` before publish.
- `requireActivateConfirm` before anything goes ACTIVE.
- Currency must match the account currency.

**Audit:** every attempt (SUCCESS, BLOCKED, FAILED) writes `audit_log` with actor, action, entity, `before`/`after`, mode, `requestId`, and the blocking reason.

**Idempotency:** publish is idempotent per draft — a draft already `PUBLISHED` returns its existing `externalRef`. Concurrent edits are protected by `Draft.version` (optimistic lock). A generic `Idempotency-Key` header is a Phase 2 addition.

**Platform policy:** disapprovals and Special Ad Categories (credit, employment, housing, etc.) are surfaced as validation errors/warnings, not silently ignored.

## 12. Analytics layer

All analytics read from the DB. Each endpoint accepts `from`, `to`, `platform`, `campaignId`, and `compareTo=previous`.

| Capability | Definition |
|---|---|
| **Overview KPIs** | spend, impressions, clicks, CTR, CPC, conversions, CPA, ROAS, with deltas vs. previous period; sparklines |
| **Search-term waste** | terms with `cost ≥ threshold` and `conversions = 0`; surface as negative-keyword candidates |
| **Lost impression share** | `lostIsBudget` vs `lostIsRank` → "raise budget" vs "fix rank" recommendation |
| **Creative fatigue** | per creative: rising `frequency` and falling CTR over a trailing window (slope of both, thresholded); emits an `Alert` |
| **Breakdowns** | device, placement, age×gender, geo, hour×day heatmap |
| **Blended ROAS (MER)** | `Σ Order.revenue ÷ Σ spend (Google + Meta)`, independent of platform-claimed conversions |
| **nCAC** | `Σ spend ÷ new customers` (`Order.isNewCustomer`) |
| **Marginal ROAS** | fit a diminishing-returns curve (spend → revenue) per campaign; report return on the *last* currency unit |
| **Budget simulator** | apply the fitted curves to a hypothetical reallocation (e.g., shift 20% Meta → Google) and show projected revenue |
| **Discrepancy / dedup** | platform-claimed conversions vs. actual orders; flag double-claimed sales |
| **Pacing** | month-to-date spend vs. linear/target pacing |
| **Anomaly detection** | z-score on daily spend/conversions vs. trailing same-weekday baseline; "tracking broken" when conversions = 0 with normal clicks |

Alerts are generated by detectors in `modules/alerts`, deduplicated by `Alert.dedupeKey`.

## 13. Connections, auth and secrets

### API User Authentication (`AuthModule`)
- First `ADMIN` account is provisioned via `ADMIN_EMAIL` + `ADMIN_PASSWORD` at boot or one-time `POST /auth/setup` (`Bearer <API_TOKEN>` + advisory lock).
- `POST /auth/login` verifies scrypt hashes, records `auth_sessions`, and issues signed HS256 JWT access tokens (`JWT_SECRET`) + rotatable SHA-256 hashed refresh tokens.
- `ApiTokenGuard` + `RolesGuard` enforce authentication globally (`AUTH_ALLOW_STATIC_API_TOKEN=false` disables legacy static `API_TOKEN`), bind verified `actor`/`actorUserId`, and check `@Roles('ADMIN')`.

### Credential model: bring-your-own credentials (BYO)
All platform credentials come from environment variables or are stored encrypted per `Connection`. Nothing is hard-coded.

| Platform | Required |
|---|---|
| Google | OAuth client ID/secret, refresh token, developer token, `LOGIN_CUSTOMER_ID` (MCC), `CUSTOMER_ID` |
| Meta | App ID/secret, **System User** access token (long-lived), ad account ID |

### Token handling
- Credentials encrypted at rest with **AES-256-GCM** (`ENCRYPTION_KEY`, `keyVersion` for rotation) in `connections.encryptedCredentials`.
- Google access tokens refreshed automatically; refresh failures mark the connection `EXPIRED` and raise an alert.
- Meta uses a System User token (long-lived). Track `tokenExpiresAt` where available.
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

- Base path `/api/v1`; OpenAPI served at `/docs` (Swagger).
- **Filters:** `from`, `to` (ISO date), `platform`, `accountId`, `campaignId`, `compareTo`.
- **Pagination:** cursor-based — `?limit=50&cursor=...`; response `{ data, nextCursor }`.
- **Money:** string micros + `currency` (e.g., `{"costMicros":"1250000","currency":"USD"}`).
- **Errors:** `{ code, message, details?, requestId }` with stable `code` values.
- **Request ID:** every request gets `x-request-id` (generated if absent), propagated to logs, audit, and `api_call_log`.

### Endpoint catalogue

| Group | Endpoint | Purpose |
|---|---|---|
| Analytics | `GET /analytics/overview` | KPI cards, sparklines, Google vs Meta, pacing |
| | `GET /analytics/campaigns?level=` | Drill-down table (campaign / ad_group / ad) |
| | `GET /analytics/breakdown?type=` | device, placement, age_gender, geo, hour_x_day |
| | `GET /analytics/search-terms?wasteOnly=` | Search term report + waste flags |
| | `GET /analytics/creative-fatigue` | Fatigue detector output |
| | `GET /analytics/cross-channel` | Blended ROAS, nCAC, channel mix, marginal ROAS |
| | `POST /analytics/budget-simulator` | Reallocation scenario |
| Campaigns | `POST /drafts` · `GET /drafts/:id` | Create / read draft |
| | `POST /drafts/:id/validate` | Platform validation + guardrails |
| | `POST /drafts/:id/approve` | Approval |
| | `POST /drafts/:id/publish` | Create on platform (PAUSED) |
| | `POST /campaigns/:id/activate` | Turn on (explicit) |
| | `PATCH /campaigns/:id/status` · `/budget` | Guarded changes |
| | `POST /campaigns/:id/negative-keywords` | Add negatives (from search terms) |
| Connections | `GET /connections` · `POST /connections/:platform/test` | List / test |
| | `GET /health/connections` | Diagnostics (§13) |
| Sync | `POST /sync/run` · `GET /sync/runs` | Manual run / history |
| Alerts | `GET /alerts` · `PATCH /alerts/:id` | List / ack / resolve |
| Audit | `GET /audit-log` | Filterable audit trail |
| Meta | `GET /guardrails` · `GET /annotations` | Policies; chart annotations |

## 15. Error handling and resilience

Typed errors (extend a base `AdPilotError` with `code`, `retryable`):

| Error | Retry? | Meaning |
|---|---|---|
| `AuthError` | no | Token invalid/expired → connection `EXPIRED` |
| `PermissionError` | no | Missing scope/role; message names the missing permission |
| `RateLimitError` | yes | Back off using platform hints, then retry |
| `TransientError` | yes | 5xx/timeouts; exponential backoff + jitter |
| `ValidationError` | no | Bad payload; returned to the caller |
| `NotSupportedError` | no | Feature not available on this platform |
| `GuardrailBlockedError` | no | Policy refusal; audited as `BLOCKED` |

Resilience:
- Central retry helper (`common/retry`): max attempts, exponential backoff, jitter.
- Per-platform rate limiter (token bucket) in front of each adapter client.
- **Circuit breaker** per platform: after N consecutive failures, short-circuit and mark the connection `DEGRADED`.
- Google micro-unit amounts and Meta async report polling are handled inside adapters, covered by tests.

## 16. Observability

- Structured JSON logs (pino) with `requestId`, `platform`, `mode`, `job`.
- Every outbound platform call logs to `api_call_log` (endpoint, status, latency, retries, error).
- `sync_runs` is the source of truth for sync health.
- `/health` (liveness) and `/health/connections` (dependencies).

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

- Next.js (App Router) + Tailwind + shadcn/ui; charts via Recharts (simple) and ECharts (heatmap, Sankey, map).
- A typed API client generated from OpenAPI or built on `packages/shared` zod types.
- Server components may fetch from the API; **no business logic or DB access** in the web app.
- Global filter bar (date range, platform, campaign, compare-to) stored in URL query params.

MVP pages: **Overview · Google · Meta · Cross-channel · Ad builder · Connections & health · Audit & sync history.**

## 20. Configuration

```
MODE=demo                       # demo | sandbox | live  (default: demo)
DATABASE_URL=postgresql://...
ENCRYPTION_KEY=                 # 32-byte base64
APP_PORT=4000

# Google
GOOGLE_ADS_CLIENT_ID=
GOOGLE_ADS_CLIENT_SECRET=
GOOGLE_ADS_REFRESH_TOKEN=
GOOGLE_ADS_DEVELOPER_TOKEN=
GOOGLE_ADS_LOGIN_CUSTOMER_ID=   # MCC
GOOGLE_ADS_CUSTOMER_ID=

# Meta
META_APP_ID=
META_APP_SECRET=
META_SYSTEM_USER_TOKEN=
META_AD_ACCOUNT_ID=

# Guardrails (defaults; per-account policies override)
GUARDRAIL_MAX_DAILY_BUDGET_MICROS=50000000
GUARDRAIL_MAX_CHANGE_PCT=20
```

`.env` is git-ignored; only `.env.example` is committed. Config is validated at boot (zod); the app refuses to start with an invalid combination (e.g., `MODE=live` without credentials).

## 21. Non-negotiable rules (security and safety)

1. Platform SDKs only under `src/adapters/`.
2. Every platform call goes through `PlatformAdapter`.
3. Money is `BigInt` micros + currency. Never `number`/float. JSON → string.
4. Time is UTC; account timezone is stored separately.
5. Sync and fact writes are idempotent (`ON CONFLICT`).
6. New campaigns are always created **PAUSED**. Never directly ACTIVE.
7. Every write: validate → guardrails → audit. No bypass.
8. No secrets in code, logs, or git. Environment only; encrypted at rest.
9. No real network calls in tests.
10. `MODE` defaults to `demo`; `live` requires explicit config.
11. Ask before adding a new dependency.
12. Agents never receive real credentials in development.

## 22. Risks and open questions

| ID | Risk / question | Mitigation |
|---|---|---|
| R1 | **Google Ads has no official Node.js client library** (official libraries: Java, Python, .NET, PHP, Ruby, Perl) | At M5, verify current docs; options: community library (`google-ads-api`) or direct REST. The adapter boundary isolates this. Budget +1–2 days |
| R2 | Read-path response shapes are inferred (sandbox/test accounts return no performance data) | Build fixtures from official docs/SDK types; contract tests; diagnostics |
| R3 | Google OAuth app in "Testing" mode may expire refresh tokens quickly | Document in `CONNECT_REAL_ACCOUNTS.md`; verify current policy |
| R4 | Meta sandbox restricts some creation calls | Check Meta docs at M7; fall back to validate-only + fixtures |
| R5 | A third party connecting their own account needs access to our app (roles) or BYO credentials | Support BYO credentials; document both paths |
| R6 | Meta changes attribution windows / history limits | Persist data early; keep attribution settings explicit in normalizer |
| R7 | Prisma bulk upsert performance | Raw SQL `ON CONFLICT` in batches (§10) |

## 23. Milestones

| # | Milestone | Done when | Est. |
|---|---|---|---|
| M0 | Scaffold: pnpm, NestJS, Next.js, Docker Compose, config, `/health` | `make up` runs the stack | 0.5d |
| M1 | Prisma schema + migrations, BigInt serialization interceptor | Migration runs; model tests pass | 1d |
| M2 | Adapter interface + domain types + MockAdapter + generator | Deterministic 12-month data; planted stories proven by tests | 1.5–2d |
| M3 | Sync service (bulk upsert, backfill, SyncRun/Cursor) | Running twice yields no duplicates | 1.5d |
| M4 | Analytics endpoints with filters | Every endpoint has tests | 2d |
| M5 | Google + Meta read adapters + normalizers + contract tests | Fixture normalization tests pass | 2–3d |
| M6 | Write path: drafts, validate, guardrails, audit (Mock first) | Violations are blocked; everything audited | 2d |
| M7 | Token vault, OAuth, diagnostics; sandbox write calls | `/health/connections` gives precise messages | 1.5d |
| M8 | Frontend MVP pages | All pages work on demo data | 2–3d |
| M9 | README, `CONNECT_REAL_ACCOUNTS.md`, CI, demo script | A newcomer runs it in 10 minutes | 1d |

Total: roughly 1.5–2.5 weeks.

## 24. Decision records (short)

| Decision | Choice | Rationale |
|---|---|---|
| Backend framework | NestJS over Express | DI fits the adapter pattern; enforced structure; agents follow conventions |
| Frontend/back split | Next.js is UI-only | Keeps backend ownership clear and testable |
| ORM | Prisma + raw SQL for bulk | Typed migrations; upsert performance where it matters |
| Money type | BigInt micros | Matches Google; avoids float errors |
| Facts table | Polymorphic `entityId` | One table for all levels; denormalized `campaignId` for speed |
| Sync window | Re-pull last 3 days | Handles late conversions and attribution |
| Demo strategy | Deterministic mock behind the real interface | Same code path for demo and live |
| Write safety | PAUSED-first + guardrails + audit | Real money is at stake |

## 25. Demo script (10 minutes)

1. Architecture diagram (§3) and the adapter interface in code.
2. `MODE=demo` dashboard → Overview.
3. Meta: creative fatigue detected → alert.
4. Google: search-term waste → add negative keywords.
5. Cross-channel: blended ROAS, marginal ROAS, budget simulator.
6. Ad builder: draft → validate → **guardrail blocks** an oversized budget → fix → publish (PAUSED).
7. Audit log shows every step with before/after.
8. `/health/connections`: what happens when real credentials are supplied; point to `CONNECT_REAL_ACCOUNTS.md`.

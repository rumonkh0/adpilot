# AdPilot — Frontend Phase 2 & Polish Implementation Plan (`apps/web`)

> **Status: COMPLETED (`P2-1` through `P2-6` implemented and verified in `apps/web`)**
> **Target:** React 18 + Vite 6 + React Router 6 SPA in `apps/web`
> **Audience:** Historical milestone blueprint for Phase 2 (`P2-1` through `P2-6`)
> **Read before starting:** `AGENTS.MD`, `.agents/rules/frontend.md`, `docs/API.md`, `docs/FRONTEND_PLAN.md`, and `packages/shared/src/*.schemas.ts`.

---

## 0. How to Execute This Plan (For Another Model)

**Execute one milestone per chat/PR (`P2-1`, then `P2-2`, …, `P2-6`).** Do not try to implement all of Phase 2 in a single pass.

### Recommended prompt per milestone
> *"Read `AGENTS.MD`, `.agents/rules/frontend.md`, `docs/API.md`, and `docs/FRONTEND_PHASE2_PLAN.md`. Implement **Milestone P2-X only**. Follow the existing Feature-Modular SOLID/DRY architecture, keep zero `any` and zero client-side business math, and run all verification gates before reporting done."*

### Workspace shell prefix (REQUIRED)
Node and pnpm live under NVM and Corepack prompts unless disabled:
```bash
export PATH="/home/rumon/.nvm/versions/node/v24.19.0/bin:$PATH"
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
```

### Verification gate after EVERY milestone
```bash
export PATH="/home/rumon/.nvm/versions/node/v24.19.0/bin:$PATH" COREPACK_ENABLE_DOWNLOAD_PROMPT=0
pnpm --filter @adpilot/shared build
pnpm --filter @adpilot/web typecheck
pnpm --filter @adpilot/web lint
pnpm --filter @adpilot/web build
pnpm --filter @adpilot/api lint
```
And run the hygiene grep checks:
```bash
grep -rn ": any\|as any" apps/web/src                              # must be empty
grep -rn "parseFloat\|Number(.*Micros" apps/web/src                # must be empty
grep -rn "googleapis\|graph\.facebook" apps/web/src                # must be empty
grep -rn "fetch(" apps/web/src --exclude-dir=api                   # must be empty
grep -rn "from 'next\|next-themes\|'use client'" apps/web/src      # must be empty
```

---

## 1. Phase 1 Baseline (Already Built — Reuse, Do Not Duplicate)

Phase 1 is complete and verified on **React 18 + Vite 6 + React Router 6**. Always reuse existing modules rather than reinventing them:

| Layer | Existing Modules (`apps/web/src/`) | Responsibility |
|---|---|---|
| **Core** | `core/api/` (`apiClient`, `ApiError`, `isApiError`, `createQueryClient`, `useSystemHealth`, `useAdAccounts`), `core/auth/` (`AuthProvider`, `AuthGate`), `core/theme/` (`ThemeProvider`, `useTheme`), `core/config/` (`APP_ENV`, `PLATFORM_REGISTRY`, `NAVIGATION_GROUPS`), `core/workspace/` (`GlobalFilterProvider`, `RightPanelProvider`), `core/shell/` (`AppShell`, `Sidebar`, `Topbar`, `ModeBadge`, `LiveModeBanner`, `CommandPalette`, `RightPanelDrawer`) | Singletons, transport, auth, registries, shell, URL filters, and slide-over inspector slot |
| **Shared** | `shared/ui/` (Radix/shadcn primitives), `shared/patterns/` (`PageShell`, `SectionCard`, `ChartCard`, `KpiCard`, `KpiGrid`, `DeltaChip`, `Sparkline`, `DataTable`, `FilterBar`, `EmptyState`, `ErrorState`, `MoneyCell`, `StatusBadge`, `PlatformBadge`, `PhasePlaceholderView`), `shared/charts/` (`TimeseriesChart`, `ComparisonBarChart`, `BreakdownBarChart`, `HeatmapChart`, `PacingBar`), `shared/utils/` (`cn`, `format`, `metrics`, `dates`) | Domain-agnostic UI primitives, reusable patterns, Recharts wrappers, BigInt formatting |
| **Features** | `features/overview/`, `features/channels/`, `features/campaigns/`, `features/intelligence/` | Isolated domain modules (`api.ts`, `queries.ts`, `model.ts`, `components/`, `views/`, `index.ts`) |
| **App** | `app/router.tsx`, `app/App.tsx`, `app/providers.tsx`, `app/ErrorBoundary.tsx`, `app/pages/*` | Central SPA router with `React.lazy` views and Phase 2 placeholder routes |

### ESLint Architectural Boundaries (`.eslintrc.cjs`)
- `apps/web/src/shared/**` and `apps/web/src/core/**` **cannot** import from `features/**` or `app/**`.
- `apps/web/src/features/**` **cannot** import from `app/**`.
- Cross-feature imports must go through a feature's public `index.ts` barrel only when truly needed.

### Placeholder Routes Replaced (Completed)
The original `Phase2Pages.tsx` and `PhasePlaceholderView.tsx` placeholders were replaced by lazy-loaded feature views and removed, and `/analytics/ads/:id` & `/analytics/ad-groups/:id` (`AdPerformanceView`) were added alongside them:
- `/approvals` -> `ApprovalsInboxView` (`P2-2`)
- `/builder` -> `BuilderHomeView` (`P2-3`)
- `/intelligence/alerts` -> `AlertsInboxView` (`P2-4`)
- `/intelligence/website` -> `WebsiteIntelligenceView` (`P2-5`, extended with `Ga4TrafficTab` in Phase 3)
- `/ops/connections` -> `ConnectionsView` (`P2-4`)
- `/ops/sync` -> `SyncView` (`P2-4`)
- `/ops/audit` -> `AuditLogView` (`P2-4`)
- `/ops/settings` -> `SettingsView` (`P2-4`, extended with `UnitEconomicsSettingsTab` in Phase 3)

---

## 2. Non-Negotiable Phase 2 Rules

1. **No new npm packages without asking first.** All of Phase 2 (`P2-1`–`P2-6`) can be built with the dependencies already installed in `apps/web/package.json` (Radix primitives, `react-hook-form`, `@hookform/resolvers`, `@tanstack/react-table`, `@tanstack/react-query`, `recharts`, `lucide-react`, `sonner`, `cmdk`, `zod`).
2. **Zero business logic on the client.** Never compute guardrail limits, validation rules, attribution, or funnel drop-off percentages in JS when the backend returns them. Display what the API returns.
3. **Money safety on forms & tables:**
   - Inputs accept human currency units (e.g. `"25.00"`) and convert strictly via `decimalStringToMicros()` from `@adpilot/shared` before sending to the API.
   - Pre-fill edit inputs via `microsToDecimalInput()` from `@/shared/utils/format`.
   - Never use `parseFloat`, `Number(micros)`, or `+` on micros or decimal conversion strings.
4. **Write safety & Guardrails:**
   - New campaigns are **ALWAYS** created `PAUSED` (`POST /drafts/:id/publish`). Never add UI that creates `ACTIVE` directly.
   - **Never use optimistic updates for platform writes** (campaigns, ad groups, ads, keywords, drafts), because `GuardrailService` may block with `422 GUARDRAIL_BLOCKED`. Optimistic updates are allowed only for alert ack/resolve (`PATCH /alerts/:id`) and chart annotations.
5. **Secret hygiene:** In Connection forms, credentials (`GoogleCredentialsInputSchema`, `MetaCredentialsInputSchema`) are write-only masked inputs. Never store them in query keys, URLs, `localStorage`, toasts, or console logs.
6. **Every new view/tab must handle loading skeletons, `EmptyState`, and `ErrorState` (with `code`, copyable `requestId`, and Retry).**

---

## 3. Milestone P2-1 — Guarded Write Engine & Inline Campaign Controls

### Goal
Build the shared guarded-write confirmation framework and wire campaign, ad-group, keyword, negative-keyword, and chart-annotation mutations safely.

### 3.1 Shared Write Components (`apps/web/src/shared/writes/`)
Create domain-agnostic reusable write UI (exported via `shared/writes/index.ts`):
- `DiffView.tsx`: Displays clean `Before -> After` rows (`label`, `before`, `after`, highlighting changed values; also supports pretty JSON diff mode for Audit Log in `P2-4`).
- `GuardrailChecklist.tsx`: Renders `GuardrailCheckItem[]` (`rule`, `passed`, `limitMicros`/`actualMicros` formatted with `fmtMoney`, `limitPct`/`actualPct`, `note`/`message`).
- `MoneyInput.tsx`: Controlled currency input (`currency` prefix badge, numeric decimal validation, converts valid input to micros string using `decimalStringToMicros` without floats).
- `TypeToConfirmInput.tsx`: Text input requiring exact match to `expectedText` (e.g. campaign name) before enabling submit.
- `ConfirmWriteDialog.tsx`: Reusable guarded modal wrapping Radix `Dialog`:
  - Renders `title`, `description`, `DiffView`, optional `TypeToConfirmInput`, and required/optional `reason` textarea.
  - On submit error: if `isApiError(err)` and `err.code === 'GUARDRAIL_BLOCKED'`, keeps the dialog **open** and renders an inline guardrail block banner displaying `err.message` and `err.details` (`rule`, `limitMicros` vs `actualMicros`, `limitPct` vs `actualPct`) + `requestId`.
  - On success: closes dialog, shows `sonner` toast with a **"View Audit Log"** action linking to `/ops/audit`.

### 3.2 Campaign & Ad Group Mutations (`features/campaigns/`)
Define strict response schemas in `features/campaigns/model.ts` (built from `@adpilot/shared` primitives) for endpoints that don't have pre-built response schemas in `@adpilot/shared` (inspect `apps/api/src/modules/campaigns/*.service.ts` to match exact JSON fields):
- `POST /campaigns/:id/activate` (`ActivateCampaignRequestSchema`: `{ confirm: true, reason }`) -> requires `TypeToConfirmInput` matching campaign name.
- `PATCH /campaigns/:id/status` (`UpdateEntityStatusRequestSchema`: `{ status: 'PAUSED' | 'ACTIVE' | 'REMOVED', confirm?, reason? }`).
- `PATCH /campaigns/:id/budget` (`UpdateCampaignBudgetRequestSchema`: `{ dailyBudgetMicros?, lifetimeBudgetMicros?, currency, reason }`).
- `PATCH /campaigns/:id/bidding` (`UpdateCampaignBiddingRequestSchema`: `{ strategy, targetCpaMicros?, targetRoas?, currency?, reason }`).
- `POST /campaigns/:id/negative-keywords` (`AddNegativeKeywordsRequestSchema`) & `DELETE /campaigns/:id/negative-keywords/:negId`.
- `PATCH /ad-groups/:id/status` (`UpdateEntityStatusRequestSchema`) & `PATCH /ad-groups/:id/budget` (`UpdateAdGroupBudgetRequestSchema`).

### 3.3 Integration into Existing Views
1. **`CampaignDetailView.tsx` (`/campaigns/:id`):**
   - Replace the `"Guarded edits unlock in Phase 2"` badge with real action controls: Pause / Activate button, Edit Budget dialog (`MoneyInput` + `ConfirmWriteDialog`), Edit Bidding Strategy dialog, Ad Group inline status/budget actions, and Add / Remove Negative Keyword controls (Google only).
2. **`ChannelCampaignsTab.tsx` (`/channels/:platform`):**
   - Add row action menu (`Pause` / `Activate` / `Edit Budget`) using `ConfirmWriteDialog`.
3. **`DataTable.tsx` & `SearchTermsTab.tsx`:**
   - Add optional row-selection props (`enableRowSelection`, `selectedRowIds`, `onSelectionChange`) to `DataTable.tsx`.
   - On Google `SearchTermsTab.tsx`, replace `"Bulk negative keyword actions unlock in Phase 2"` with multi-row selection + **"Add Selected as Negative Keywords"** action grouped by `campaignId` via `ConfirmWriteDialog`.
4. **Chart Annotations (`TimeseriesChart` + `OverviewView`):**
   - Add `annotations` API (`POST /annotations` with `CreateAnnotationRequestSchema`, `DELETE /annotations/:id`) and an **"Add Note"** dialog triggered from `OverviewView` (or clicking a chart date) that immediately refreshes timeseries annotations.

---

## 4. Milestone P2-2 — Unified Approvals Inbox & AI-Ready Action Pipeline (`features/approvals/`)

### Goal
Build one unified Action & Approval Engine that governs human-created `Draft`s and deterministic `Recommendation`s today, and is structurally ready for Phase 3 AI Agent tool-call proposals without rewriting the UI.

### 4.1 AI-Ready Abstraction (`features/approvals/model.ts`)
- Define a normalized UI view-model `ActionProposal`:
  - `id`, `source: 'HUMAN_DRAFT' | 'AI_RECOMMENDATION'`, `platform`, `title`, `summary`, `status`, `priority?`, `createdBy`, `createdAt`, `payload`.
- Define an Open/Closed **`PROPOSAL_RENDERER_REGISTRY`** keyed by `DraftKind` (`CAMPAIGN`, `AD_GROUP`, `AD`, `BUDGET_CHANGE`, `STATUS_CHANGE`) and `RecommendationCategory` (`BUDGET_REALLOCATION`, `NEGATIVE_KEYWORD_WASTE`, `CREATIVE_FATIGUE_PAUSE`, `SEO_CANNIBALIZATION`, `FUNNEL_DROP_OFF`) so each proposal renders structured human-readable summaries instead of raw JSON blobs.

### 4.2 API & Queries (`features/approvals/api.ts`, `queries.ts`)
- Drafts:
  - `GET /drafts` (`DraftsListResponseSchema`, query `DraftsQuerySchema`)
  - `GET /drafts/:id` (`DraftDetailSchema`)
  - `POST /drafts/:id/validate` (`DraftValidateResponseSchema`)
  - `POST /drafts/:id/approve` (`ApproveDraftRequestSchema`: `{ version, note? }`)
  - `POST /drafts/:id/reject` (`RejectDraftRequestSchema`: `{ version, reason }`)
  - `POST /drafts/:id/publish` (`PublishDraftRequestSchema`: `{ version }` -> `PublishDraftResponseSchema`)
- AI / Rules Recommendations:
  - `GET /ai/recommendations` (`RecommendationsResponseSchema`, query `RecommendationsQuerySchema`)
  - `POST /ai/recommendations/:id/create-draft` (`CreateDraftFromRecommendationResponseSchema`)

### 4.3 Views & Routes
- **Replace `/approvals` placeholder with `ApprovalsInboxView`:**
  - Two clean tabs: **Draft Pipeline** (filter by status/kind/account; status summary counts + table/board grouped across `DRAFT -> VALIDATED -> PENDING_APPROVAL -> APPROVED -> PUBLISHED -> ACTIVATED` and `REJECTED`/`FAILED`) and **Recommendations** (priority/category filters, rationale + expected impact cards, **"Create Draft"** CTA that converts a recommendation into a draft and navigates to `/approvals/drafts/:id`).
- **Add `/approvals/drafts/:id` (`DraftDetailView`):**
  - Visual state-machine stepper (`DRAFT -> VALIDATED -> APPROVED -> PUBLISHED (PAUSED) -> ACTIVATED`).
  - **Validate** step: calls `POST /drafts/:id/validate`, highlights field `errors`/`warnings`, and renders `GuardrailChecklist`.
  - **Approve / Reject** step: `ConfirmWriteDialog` requiring `reason` on reject, optional `note` on approve.
  - **Publish** step: explicitly states *"Publishes to platform in PAUSED state"*; shows returned `externalRef`, `campaignId`, and `createdChildren` counts, with CTA to **Activate Campaign** (via `POST /campaigns/:campaignId/activate` + `TypeToConfirmInput`).
  - **Concurrency handling:** If any mutation fails with `409 VERSION_CONFLICT`, show a clear banner with **"Reload Latest Draft"** button.
  - Link **"Edit in Builder"** (`/builder/:id/edit`) when `status === 'DRAFT'`.

---

## 5. Milestone P2-3 — Unified Ad Builder Wizard & Creative Library (`features/builder/`)

### Goal
Provide a guided, Open/Closed campaign/ad-group/ad creation wizard that autosaves drafts and previews creatives before entering the Approvals pipeline.

### 5.1 Routes
- Replace `/builder` placeholder with `BuilderHomeView` (quick-start cards for Google Search Campaign, Meta Conversions Campaign, Standalone Ad Group/Set, Standalone Ad, plus recent `DRAFT` items and a **Creative Library** tab).
- Add `/builder/new` and `/builder/:id/edit` rendering `BuilderWizardView`.

### 5.2 API & Discovery Integrations (`features/builder/api.ts`, `queries.ts`)
- Draft persistence: `POST /drafts` (`CreateDraftRequestSchema`), `PATCH /drafts/:id` (`UpdateDraftRequestSchema` with `version`).
- Creatives: `GET /creatives` (`CreativesListQuerySchema`), `POST /creatives` (`CreateCreativeRequestSchema`).
- Live Discovery (`platform-ops.controller.ts` + `packages/shared/src/advanced.schemas.ts`):
  - `GET /discovery/targeting` (`TargetingSearchQuerySchema` -> `TargetingSearchResponseSchema`) for Meta interest/behavior/geo autocomplete.
  - `POST /discovery/keyword-ideas` (`KeywordIdeasRequestSchema` -> `KeywordIdeasResponseSchema`) for Google keyword planner ideas.

### 5.3 Wizard Steps & Platform Plugins
Match exact payload structures in `docs/API.md` §3.2:
1. **Step 1 — Channel & Foundation:** Account selector (`GET /accounts`), Draft Kind (`CAMPAIGN | AD_GROUP | AD`), Name, Objective (Meta `OUTCOME_SALES` etc.).
2. **Step 2 — Budget & Bidding:** Daily/Lifetime `MoneyInput` (currency locked to selected `AdAccount.currency`), Bidding strategy (`BiddingStrategySchema`), optional Dayparting schedule windows (`AdScheduleWindowSchema`).
3. **Step 3 — Targeting & Keywords (Registry-driven per platform):**
   - **Google:** `geoTargets`, `languages`, Ad Group `bidAmountMicros`, `keywords[]` + `negativeKeywords[]` with inline **Keyword Ideas** drawer powered by `POST /discovery/keyword-ideas`.
   - **Meta:** Ad Set `audience` (`ageMin`, `ageMax`, `genders`, `geo`, `interests` with `GET /discovery/targeting` autocomplete) and `placements[]` checklist.
4. **Step 4 — Ads & Live Previews:**
   - **Google RSA (`AdPreviewGoogle.tsx`):** 3–15 headlines (live `<= 30` char counter), 2–4 descriptions (live `<= 90` char counter), `finalUrl`, rendered in a realistic Google Search SERP preview card.
   - **Meta Ad (`AdPreviewMeta.tsx`):** `primaryText`, `headline`, `callToAction`, `linkUrl`, `mediaRef`, or pick an existing creative from `GET /creatives`, rendered in a realistic Meta Feed card preview.
5. **Step 5 — Review & Save Draft:** Summary card -> `POST /drafts` (or `PATCH /drafts/:id` with latest `version`) -> button **"Continue to Validation & Approval"** navigating to `/approvals/drafts/:id`.

---

## 6. Milestone P2-4 — Governance, Operations & Alerts (`features/ops/` + `features/alerts/`)

Replace the 5 operational placeholders (`alerts`, `connections`, `sync`, `audit`, `settings`) with full modules:

### 6.1 Alerts Inbox (`features/alerts/` -> `/intelligence/alerts`)
- Endpoints: `GET /alerts` (`AlertsResponseSchema`), `POST /alerts/detect`, `PATCH /alerts/:id` (`UpdateAlertRequestSchema`: `ACKNOWLEDGED | RESOLVED`).
- UI: Filter bar (Status, Severity, Platform), **"Run Detection"** button, Inbox rows with severity badges, entity link (if `entityType === 'CAMPAIGN'` -> `/campaigns/:entityId`), inline Ack/Resolve buttons (optimistic cache update + rollback on error), and click-row inspector in `RightPanelDrawer`.
- **Sidebar badge:** Add a lightweight hook in `Sidebar.tsx` (`GET /alerts?status=OPEN&limit=1` or overview alerts count) showing an open-alert counter pill next to **Alerts**.

### 6.2 Connections & Health (`features/ops/connections/` -> `/ops/connections`)
- Endpoints: `GET /connections` (`ConnectionsListResponseSchema`), `GET /health/connections` (`HealthConnectionsResponseSchema`), `POST /connections/:platform/test` (`ConnectionDiagnosticSchema`), `POST /connections` (`CreateConnectionRequestSchema`), `PATCH /connections/:id` (`UpdateConnectionRequestSchema`).
- UI:
  - Overall health banner (`overall: HEALTHY | DEGRADED | FAILED`).
  - Per-connection card: PlatformBadge, ModeBadge, StatusBadge, `tokenExpiresAt` countdown, `grantedScopes` pills, linked `accounts[]`, and **"Test Connection"** button rendering `checks[]` pass/fail + `whatToFix[]`.
  - **"Add / Update Credentials"** dialog validated against `GoogleCredentialsInputSchema` or `MetaCredentialsInputSchema` with `type="password"` masked inputs and write-only guarantee (never reads secrets back).

### 6.3 Sync Engine (`features/ops/sync/` -> `/ops/sync`)
- Endpoints: `POST /sync/run` (`RunSyncRequestSchema` -> `RunSyncResponseSchema`), `GET /sync/runs` (`SyncRunsResponseSchema`), `GET /sync/cursors` (`SyncCursorsResponseSchema`).
- UI:
  - **"Run Sync"** modal: select Connection, Jobs multi-select (`ACCOUNTS`, `STRUCTURE`, `METRICS_DAILY`, `BREAKDOWNS`, `SEARCH_TERMS`, `QUALITY`), optional `from`/`to` dates.
  - **Sync Runs table** with automatic `refetchInterval: (query) => (hasRunning ? 3000 : false)` while any run has `status === 'RUNNING'`; click a failed/partial run to inspect `errorMessage` in `RightPanelDrawer`.
  - **Sync Cursors table** showing `lastSuccessfulDate` watermarks per job.

### 6.4 Audit Log (`features/ops/audit/` -> `/ops/audit`)
- Endpoint: `GET /audit-log` (`AuditLogResponseSchema`, query `AuditLogQuerySchema`).
- UI: Filter bar (`actor`, `action`, `entityType`, `outcome`, `from`, `to`), `DataTable` with `StatusBadge` (`SUCCESS | BLOCKED | FAILED`), `PlatformBadge`, `ModeBadge`, actor, and timestamp (`fmtDateTime`).
- Clicking any row opens `RightPanelDrawer` showing `DiffView(before, after)`, `reason`, `draftId` link (if present), and copyable `requestId`.
- Also surface an **Audit History** tab inside `CampaignDetailView` (`GET /audit-log?entityId=:id`).

### 6.5 Settings (`features/ops/settings/` -> `/ops/settings`)
3-tab workspace (`Guardrails` | `Users` | `Account & Sessions`):
- **Guardrails tab:** `GET /guardrails` (`GuardrailsListResponseSchema`), `POST /guardrails` (`CreateGuardrailPolicyRequestSchema`), `PUT /guardrails/:id` (`UpdateGuardrailPolicyRequestSchema`). Uses `MoneyInput` for `maxDailyBudgetMicros` and `maxLifetimeBudgetMicros`.
- **Users tab:** `GET /auth/users` (`UsersListResponseSchema`), `POST /auth/users` (`CreateUserRequestSchema`), `PATCH /auth/users/:id` (`UpdateUserRequestSchema` to toggle `isActive` or rename).
- **Account & Sessions tab:** `GET /auth/me` (`AuthMeResponseSchema`), `GET /auth/sessions` (`AuthSessionsListResponseSchema`), `DELETE /auth/sessions/:sessionId` (revoke session), and `POST /auth/change-password` (`ChangePasswordRequestSchema`).

---

## 7. Milestone P2-5 — Website Funnel, GSC SEO & Attribution (`features/intelligence/` -> `/intelligence/website`)

Replace the `/intelligence/website` placeholder with `WebsiteIntelligenceView` (3 tabs):
1. **GA4 Conversion Funnel:**
   - `GET /analytics/funnel` (`FunnelResponseSchema`), `POST /analytics/funnel/sync` (`SyncGa4FunnelRequestSchema`).
   - Filters: `source`, `device`, `landingPage` + **"Sync GA4"** action.
   - Step funnel visualization (`VISIT -> VIEW_PRODUCT -> ADD_TO_CART -> CHECKOUT -> PURCHASE` showing count, `conversionRateFromPrevious`, `dropOffRateFromPrevious`, `conversionRateFromTop`) + `bySource` `DataTable`.
2. **GSC SEO vs. Paid Search:**
   - `GET /analytics/seo/keywords` (`SeoKeywordsResponseSchema`), `POST /analytics/seo/sync` (`SyncGscRequestSchema`).
   - Summary KPI strip (`totalClicks`, `totalImpressions`, `avgCtr`, `avgPosition`, `paidOverlapQueries`, `organicGapQueries`), `paidOverlapOnly` switch, search `q`, cursor `DataTable` displaying `SeoOpportunityTag` (`CANNIBALIZATION_RISK`, `ORGANIC_GAP`, `BALANCED`, `LOW_VOLUME`), `paidCampaignNames`, and `paidCostMicros`.
3. **Multi-Touch Attribution:**
   - `GET /analytics/attribution` (`AttributionResponseSchema`, query `AttributionQuerySchema`).
   - Model selector (`FIRST_TOUCH`, `LAST_TOUCH`, `LINEAR`, `TIME_DECAY`), channel attributed orders/revenue/ROAS bar chart & table, and `topPaths` multi-touch conversion paths list.

---

## 8. Milestone P2-6 — Performance, Keyboard Polish, Phase 3 AI Readiness & QA

### 8.1 Vite Bundle Optimization & Document Titles
1. **Manual vendor chunk splitting in `apps/web/vite.config.ts`:**
   Split `dist/assets/index-*.js` (currently ~658 kB due to bundled vendors) via `build.rollupOptions.output.manualChunks`:
   - `vendor-react`: `['react', 'react-dom', 'react-router-dom']`
   - `vendor-charts`: `['recharts']`
   - `vendor-table`: `['@tanstack/react-table', '@tanstack/react-query']`
   - `vendor-ui`: `['lucide-react', 'cmdk', 'sonner']`
2. **Per-route browser tab title:** Update `PageShell.tsx` to set `document.title = \`${title} · AdPilot\`` inside `useEffect`.
3. **Production SPA fallback reminder:** Document/verify that any static host (Nginx / CDN / NestJS ServeStatic) rewrites unknown non-asset paths to `/index.html` so direct deep links (`/campaigns/:id`, `/approvals/drafts/:id`) reload cleanly.

### 8.2 Keyboard & `⌘K` Search Polish
- Upgrade `CommandPalette.tsx` (`⌘K`) with a debounced campaign search input querying `GET /analytics/campaigns?q=<term>&limit=8` so users can jump straight to any campaign from anywhere.
- Add global two-key navigation chords (when not focused in an `<input>`/`<textarea>`/`<select>`): `g o` (Overview), `g g` (Google Ads), `g m` (Meta Ads), `g a` (Approvals), `g c` (Cross-Channel), `/` (focus visible table search input).

### 8.3 Phase 2B Platform-Ops Expansion (Read/Sync UI Implemented)
Backend endpoints exist in `apps/api/src/modules/platform-ops/platform-ops.controller.ts` & `packages/shared/src/advanced.schemas.ts`. Read and sync visibility for Assets & Tracking (`PlatformAssetsTab.tsx` on `/channels/:platform?tab=assets`) and `MediaAssetPicker.tsx` in the Ad Builder are now implemented; full standalone write UIs can expand from here if needed:
- Media Library (`GET /media`, `POST /media/upload`, `POST /creatives/:id/publish`)
- Audiences & Lookalikes (`GET /audiences`, `POST /audiences`, `POST /audiences/:id/members`, `POST /audiences/lookalike`)
- Conversion Trackers & Server-Side CAPI (`GET/POST /conversions/trackers`, `POST /conversions/events`)
- Extensions, Lead Forms, Catalogs & A/B Experiments (`GET/POST /extensions`, `GET /leads`, `GET /catalogs`, `GET/POST /experiments`)

### 8.4 Phase 3 AI Agent Orchestration Integration Points (Keep Clean)
When Phase 3 AI Agents are built on the backend:
- Agent-proposed tool calls (`pause_campaign`, `update_budget`, `add_negative_keywords`, `create_draft`) emit `ActionProposal` items straight into `features/approvals/` (`ApprovalsInboxView`), sharing the exact same `ConfirmWriteDialog` and `GuardrailService` pipeline.
- Live agent runs / reasoning traces / tool-call logs mount into the existing `RightPanelContext` (`RightPanelDrawer`) without changing `AppShell` or page layouts.

### 8.5 Final End-to-End QA Checklist (against `MODE=demo`)
1. `make db-up && make db-migrate && pnpm dev` (API `:4000`, Vite `:3000`).
2. **Overview (`/`):** KPI cards show compact `USD` money; platform split chart + annotations work; adding a chart note updates the chart.
3. **Google Ads (`/channels/google`):** Drill down `Campaign -> Ad Group -> Keyword`; select wasted Search Terms -> **"Add as negative"** -> confirm dialog -> appears in `CampaignDetailView` negative keywords and `/ops/audit`.
4. **Budget Guardrail Test:** Attempt a campaign budget increase exceeding `GUARDRAIL_MAX_CHANGE_PCT` (20%) -> dialog stays open, shows `GUARDRAIL_BLOCKED` rule & limit vs actual, and logs a `BLOCKED` row in `/ops/audit`.
5. **Ad Builder -> Approvals -> Activate Flow:** Create a draft in `/builder/new` -> Validate -> Approve -> Publish (`PAUSED`) -> verify campaign appears `PAUSED` -> Explicit Activate with Type-to-Confirm -> verify `ACTIVE` + audit trail.
6. **Ops & Website:** Test connection diagnostics in `/ops/connections`, trigger a sync in `/ops/sync` and watch live status polling, inspect JSON `before/after` diff in `/ops/audit`, ack an alert in `/intelligence/alerts`, and view GA4 Funnel + GSC SEO + Attribution in `/intelligence/website`.
7. **Error & Empty States:** Stop API -> verify skeletons transition to `ErrorState` with `NETWORK_ERROR` + `requestId` + Retry.

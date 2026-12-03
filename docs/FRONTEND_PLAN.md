# AdPilot — Frontend Architecture & Implementation Plan (`apps/web`)

> Companion documents: `AGENTS.MD`, `.agents/rules/frontend.md`, `docs/API.md`, `docs/DATA_MODEL.md`, `docs/MASTER_PLAN.md`.

---

## 1. Architectural Vision & Design Principles

AdPilot's frontend (`apps/web`) is an internal marketing control panel for **Google Ads** and **Meta Ads**, built with **React 18**, **Vite 6**, **React Router 6**, **TypeScript (`strict: true`)**, **Tailwind CSS**, **Radix/shadcn UI**, **Recharts**, and **TanStack Query**.

It is engineered for:
1. **Clean Organizational UX:** Calm, dense-but-breathable workspace (Linear/Vercel aesthetic), dark-first with light-mode toggle, consistent platform colors (`Google = #4285F4`, `Meta = #A855F7`), `tabular-nums` typography, URL-synced global filters, and layout-matched loading skeletons.
2. **Modular Feature Architecture (SOLID & DRY):** Mirrors the backend's domain module isolation with ESLint-enforced dependency boundaries (`app/` -> `features/` -> `shared/` + `core/`).
3. **AI-Agent Orchestration Readiness (Phase 3):** Reserving a right-side inspector/copilot drawer (`RightPanelContext`) and structuring actions around a unified review/approval pipeline so future AI agent proposals and tool-call inspectors plug in without rewriting the shell or views.

---

## 2. Non-Negotiable Rules

1. **React 18 + Vite SPA + React Router 6.** Routes live centrally in `src/app/router.tsx` with lazy-loaded feature views; business domain code lives strictly under `features/`.
2. **Zero business logic or DB access in `apps/web`.** Render API-computed ROAS, CPA, pacing, waste, marginal ROAS, and budget simulations directly.
3. **BigInt Money Safety:** Money arrives from the API as micros string + `currency`. Always display via `@adpilot/shared` `formatMoney` or `fmtMoneyCompact` (BigInt/string math only). Only `microsToChartNumber()` in `shared/utils/format.ts` may convert micros to JS `number`, strictly for chart geometry. Never use `parseFloat` or `+` on money or decimal conversion strings.
4. **No `any` anywhere.** Every API response is validated at runtime against `@adpilot/shared` zod schemas (or feature zod schemas built from shared primitives).
5. **All 3 UI states everywhere:** Every view/panel explicitly handles loading (skeletons), empty (`EmptyState`), and error (`ErrorState` with `code`, copyable `requestId`, and Retry).
6. **Guarded Writes (Phase 2):** Validate -> Guardrail -> Approve -> Publish (`PAUSED`) -> Explicit Activate. Never create `ACTIVE` directly.

---

## 3. Feature-Modular Directory Structure (`apps/web/src/`)

```text
src/
├── main.tsx                      # React 18 SPA mount (#root + globals.css)
├── styles/globals.css            # Tailwind base + dark/light CSS tokens
├── app/                          # Central SPA composition & routing
│   ├── App.tsx                   # ErrorBoundary + Providers + RouterProvider
│   ├── providers.tsx             # ThemeProvider, QueryClientProvider, AuthProvider, Toaster
│   ├── ErrorBoundary.tsx         # Global runtime fallback
│   ├── router.tsx                # React Router routes + lazy-loaded feature views
│   └── pages/                    # Thin route wrappers (Login, Setup, Channel, Campaign, Phase 2 placeholders)
│
├── core/                         # App-wide singletons & infrastructure (never imports features/ or app/)
│   ├── api/                      # ApiClient interface, fetch client, ApiError, tokenStore, queryClient
│   ├── auth/                     # AuthProvider, AuthGate, auth-api
│   ├── theme/                    # ThemeProvider (dark/light persisted in localStorage)
│   ├── config/                   # env (import.meta.env), PLATFORM_REGISTRY, NAVIGATION_GROUPS
│   ├── workspace/                # GlobalFilterContext (URL-synced), RightPanelContext (Inspector/Copilot)
│   └── shell/                    # AppShell, Sidebar, Topbar, ModeBadge, LiveModeBanner, CommandPalette, RightPanelDrawer
│
├── shared/                       # Domain-agnostic UI & utilities (never imports features/ or app/)
│   ├── ui/                       # Radix/shadcn primitives
│   ├── patterns/                 # PageShell, SectionCard, ChartCard, KpiCard, DataTable, FilterBar,
│   │                             # EmptyState, ErrorState, StatusBadge, PlatformBadge, DeltaChip, MoneyCell
│   ├── charts/                   # TimeseriesChart, ComparisonBarChart, BreakdownBarChart, HeatmapChart, PacingBar
│   └── utils/                    # cn, format (BigInt money), metrics (labels/glossary/polarity), dates
│
└── features/                     # Self-contained domain modules (never imports app/)
    ├── overview/                 # Overview KPIs, timeseries, platform mix, pacing, top/bottom campaigns
    ├── channels/                 # Registry-driven ChannelWorkspace + shared & platform-specific tabs
    ├── campaigns/                # Campaign detail view (+ Phase 2 guarded edits)
    └── intelligence/             # Cross-channel & Budget Simulator (+ Phase 2 website/SEO/alerts)
```

Each feature folder follows:
```text
features/<domain>/
  api.ts          # Calls core/api + validates with @adpilot/shared schemas
  queries.ts      # TanStack Query key factory + hooks
  model.ts        # Feature-specific zod schemas / view types (when needed)
  components/     # Presentational UI components
  views/          # Container views wiring hooks -> components
  index.ts        # Public barrel export
```

---

## 4. SOLID, DRY & ESLint Architectural Boundaries

- **Single Responsibility:** Split API transport (`api.ts`), server-state caching (`queries.ts`), pure presentation (`components/`), and route wiring (`app/**/page.tsx`).
- **Open/Closed:** `PLATFORM_REGISTRY` (`core/config/platforms.ts`) defines platform color, label, `adGroupLabel`, `supportedTabs`, `supportedBreakdowns`, and `supportsKeywords` so adding new channels does not require sprawling `if/else` chains.
- **Dependency Inversion:** Features talk to the `ApiClient` abstraction in `core/api`, never raw `fetch`.
- **DRY:** `PageShell`, `ChartCard`, `DataTable`, `FilterBar`, `KpiCard`, `EmptyState`, and `ErrorState` handle all common dashboard mechanics once.
- **ESLint Overrides (`.eslintrc.cjs`):**
  - `apps/web/src/shared/**` cannot import `**/features/**` or `**/app/**`.
  - `apps/web/src/core/**` cannot import `**/features/**` or `**/app/**`.
  - `apps/web/src/features/**` cannot import `**/app/**`.

---

## 5. Phased Delivery Roadmap

### Phase 1 (Core Read/Analytics Workspace) — COMPLETED (React 18 + Vite 6 + React Router 6)
- **F0 Foundation:** Dependencies, dark/light theme tokens, ESLint boundaries, BigInt money & date formatters, `PLATFORM_REGISTRY`, `ApiClient` with `x-request-id` + single-flight JWT refresh + zod validation.
- **F1 Shell & Auth:** `AuthProvider`, `AuthGate`, `/login` & `/setup` (plus demo token fallback), collapsible `Sidebar`, `Topbar`, `ModeBadge`, `LiveModeBanner`, `CommandPalette` (`⌘K`), URL-synced `GlobalFilterContext`, `RightPanelContext`.
- **F2 Shared Patterns & Charts:** Radix UI primitives, `PageShell`, `KpiCard`, `DataTable`, `FilterBar`, `ChartCard`, `EmptyState`, `ErrorState`, `TimeseriesChart`, `ComparisonBarChart`, `BreakdownBarChart`, `HeatmapChart`, `PacingBar`.
- **F3 Overview:** 8-KPI grid, spend & conversion timeseries with annotations, platform comparison, pacing bar, top/bottom campaigns with right-panel inspector.
- **F4 Channels & Campaign Detail:** Registry-driven `/channels/google` (Campaigns drill-down, Search Terms waste report, Quality Score, Auction Insights, Breakdowns) & `/channels/meta` (Campaigns/Ad Sets/Ads, Creatives + video funnel, Creative Fatigue, Breakdowns), plus read-only `/campaigns/[id]`.
- **F5 Cross-Channel & Placeholders:** Blended MER / nCAC / claimed vs. actual orders, marginal ROAS table, interactive `BudgetSimulatorCard`, and clean Phase 2 placeholder pages for all remaining nav links.

### Phase 2 (Writes, Unified Approvals, Ops & AI Readiness)
> See the full execution-ready milestone specification in **`docs/FRONTEND_PHASE2_PLAN.md`** (`P2-1` through `P2-6`).

- **P2-1 Guarded Write Engine:** `shared/writes/` (`ConfirmWriteDialog`, `DiffView`, `GuardrailChecklist`, `MoneyInput`, `TypeToConfirmInput`), campaign/ad-group status, budget, bidding, negative keywords, bulk search-term negatives, and chart annotations.
- **P2-2 Unified Approvals Inbox (`features/approvals/`):** Human drafts + deterministic recommendations side-by-side (`ActionProposal` + `PROPOSAL_RENDERER_REGISTRY`), Validate -> Approve/Reject -> Publish (`PAUSED`) -> Explicit Activate, and `409 VERSION_CONFLICT` reload handling.
- **P2-3 Ad Builder Wizard (`features/builder/`):** Multi-step Google/Meta campaign wizard with `GET /discovery/targeting` & `POST /discovery/keyword-ideas`, creative library, and live SERP/Feed previews.
- **P2-4 Governance, Ops & Alerts:** `/intelligence/alerts`, `/ops/connections`, `/ops/sync` (live polling), `/ops/audit` (`DiffView`), and `/ops/settings` (Guardrails, Users, Sessions).
- **P2-5 Website & SEO (`features/intelligence/`):** GA4 Conversion Funnel, GSC SEO vs. Paid overlap, and Multi-Touch Attribution.
- **P2-6 Performance & Polish:** Vite `manualChunks` bundle splitting, per-route `document.title`, `⌘K` campaign search, keyboard chords, and end-to-end demo QA.

---

## 6. Verification Checklist

Run from repo root after every milestone:
```bash
pnpm --filter @adpilot/shared build
pnpm --filter @adpilot/web typecheck
pnpm --filter @adpilot/web lint
pnpm --filter @adpilot/web build
```
Hygiene audits:
- Zero `: any` or `as any` in `apps/web/src`
- Zero `parseFloat` or `Number(...Micros)` in `apps/web/src`
- Zero raw `fetch(` outside `apps/web/src/core/api`
- Zero direct platform SDK imports (`googleapis`, `graph.facebook`)

---

## 7. Production SPA Fallback

Because `apps/web` builds to static client-rendered assets via Vite (`apps/web/dist`), configure your static host (Nginx, Caddy, CDN, or NestJS ServeStatic) to rewrite unknown non-asset paths to `/index.html` so direct deep links (`/campaigns/:id`, `/approvals/drafts/:id`, `/builder/:id/edit`) reload cleanly:

```nginx
location / {
  try_files $uri $uri/ /index.html;
}
```

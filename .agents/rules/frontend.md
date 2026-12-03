# Frontend rules (apps/web)
- React 18 + Vite SPA with React Router (`src/app/router.tsx`), lazy-loaded feature views, and ESLint-enforced boundaries (`app/` -> `features/` -> `shared/` + `core/`).
- Data only through a typed API client built on packages/shared types and TanStack Query.
- Build reusable components first: KpiCard, DataTable, FilterBar, ChartCard, EmptyState, ErrorState.
- Every page handles loading, empty and error states.
- Bigint money arrives as string; format it with the shared money util.
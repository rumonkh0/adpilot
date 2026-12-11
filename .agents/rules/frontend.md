# Frontend rules (apps/web)
- React 18 + Vite SPA with React Router (`src/app/router.tsx`), lazy-loaded feature views, and ESLint-enforced boundaries (`app/` -> `features/` -> `shared/` + `core/`).
- Data only through a typed API client built on packages/shared types and TanStack Query.
- Build reusable components first in `shared/patterns/` (`KpiCard`, `DataTable`, `FilterBar`, `ChartCard`, `EmptyState`, `ErrorState`, `MoneyCell`, `SignedMoneyCell`) and `shared/writes/` (`ConfirmWriteDialog`, `DiffView`, `GuardrailChecklist`, `MoneyInput`, `TypeToConfirmInput`).
- Every page handles loading, empty and error states.
- Bigint money arrives as string; format and parse it with `@adpilot/shared` (`formatMoney`, `formatSignedMoney`, `decimalStringToMicros`) and `src/shared/utils/format.ts` (never `parseFloat` or `Number(...)` on money micros, except `microsToChartNumber` strictly for chart geometry).
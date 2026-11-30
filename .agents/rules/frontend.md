# Frontend rules (apps/web)
- Next.js App Router. Server components for layout; client components only for interactive charts and filters.
- Data only through a typed API client built on packages/shared types and TanStack Query.
- Build reusable components first: KpiCard, DataTable, FilterBar, ChartCard, EmptyState, ErrorState.
- Every page handles loading, empty and error states.
- Bigint money arrives as string; format it with the shared money util.
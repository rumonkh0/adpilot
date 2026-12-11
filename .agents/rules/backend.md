# Backend rules (apps/api)
- One Nest module per domain under src/modules/. Controller = HTTP only, Service = logic, Repository = DB access. Services and controllers never import `PrismaService` directly (enforced by `.eslintrc.cjs`); all DB queries live in `*.repository.ts`.
- Validate every request and response with zod schemas from packages/shared.
- Use dependency injection. Ad platform adapters are injected via the PLATFORM_ADAPTERS token and resolved per connection via `AdapterFactory` / `ConnectionAdapterResolver` using connection `mode` (`DEMO | SANDBOX | LIVE`) and encrypted DB credentials (`TokenVaultService`) or `.env` fallback; GA4/GSC sources resolve via `MarketingSourceFactory`.
- All platform and draft writes must execute via `GuardedWriteExecutor` (`src/common/write-pipeline/guarded-write.executor.ts`).
- Throw typed domain errors from common/errors; map them to HTTP in one exception filter.
- External calls: retry with exponential backoff + jitter, respect rate-limit headers, log duration and status, never secrets.
- Every new endpoint needs a supertest e2e test and OpenAPI decorators.
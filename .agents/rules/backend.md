# Backend rules (apps/api)
- One Nest module per domain under src/modules/. Controller = HTTP only, Service = logic, Repository = DB access.
- Validate every request and response with zod schemas from packages/shared.
- Use dependency injection. Adapters are injected via the PLATFORM_ADAPTERS token, chosen by adapter.factory.ts from MODE.
- Throw typed domain errors from common/errors; map them to HTTP in one exception filter.
- External calls: retry with exponential backoff + jitter, respect rate-limit headers, log duration and status, never secrets.
- Every new endpoint needs a supertest e2e test and OpenAPI decorators.
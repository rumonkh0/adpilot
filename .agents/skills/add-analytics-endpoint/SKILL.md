---
name: add-analytics-endpoint
description: Use when adding a new analytics endpoint or chart data source.
---
1. Define request/response zod schemas in packages/shared (money as string).
2. Query through AnalyticsService (or Phase2AnalyticsService for GA4/GSC endpoints) and a `*.repository.ts`. No direct `PrismaService` or platform-specific code here.
3. Support the standard filters: `from`, `to`, `platform`, `accountId`, `campaignId`, `adGroupId`, `compareTo` (`none | previous`).
4. Add OpenAPI decorators and a supertest e2e test on the seeded mock data; when relevant, assert that the planted story is detectable.
5. Document the endpoint in docs/API.md.
---
name: add-analytics-endpoint
description: Use when adding a new analytics endpoint or chart data source.
---
1. Define request/response zod schemas in packages/shared (money as string).
2. Query through AnalyticsService and a repository. No platform-specific code here.
3. Support the standard filters: dateFrom, dateTo, platform, campaignIds, compare.
4. Add OpenAPI decorators and a supertest e2e test on the seeded mock data; when relevant, assert that the planted story is detectable.
5. Document the endpoint in docs/API.md.
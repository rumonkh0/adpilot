# AdPilot
Backend-focused marketing control platform for Google Ads and Meta Ads (internal use).
Target business website: https://www.globalbrand.com.bd/
Read docs/ARCHITECTURE.md and docs/DATA_MODEL.md before any task.

## Stack
TypeScript strict. NestJS, Prisma + PostgreSQL, zod, Jest + supertest, ESLint + Prettier.
Frontend: React 18 + Vite + React Router, Tailwind, Radix/shadcn UI, Recharts, TanStack Query. pnpm workspaces.

## Golden rules (never break)
1. Google Ads, Meta Ads, GA4, and Google Search Console HTTP/API client code lives ONLY in apps/api/src/adapters/ (adapters/google/, adapters/meta/, adapters/google-marketing/, adapters/mock/). Nowhere else.
2. All platform access goes through the PlatformAdapter interface. Services never import a concrete adapter.
3. Money is never float or JS number. Use bigint micros + currency code. Serialize bigint as string in JSON.
4. Time is UTC. Account timezone is a separate field.
5. Sync writes are idempotent (upsert on the unique key). Bulk writes use raw SQL ON CONFLICT.
6. New campaigns are ALWAYS created PAUSED. Never create ACTIVE directly.
7. Every write operation executes through GuardedWriteExecutor: validate -> guardrail check -> execute -> audit_log (before/after).
8. Secrets only from env. Never in code, logs, fixtures or git.
9. Tests never touch the real network. Use fixtures and mocks.
10. No business logic or DB access in apps/web. It only calls the API.
11. No `any`. tsc --strict, eslint and tests must pass before you say a task is done.
12. Ask before adding a dependency.

## Working style
- For any non-trivial task: show a plan first and wait for approval.
- Small commits, one concern each. Do not refactor unrelated code.
- Never run destructive commands (rm -rf, git push, db reset) without asking.
- Default MODE is demo. Never default to live.
---
name: software-engineering-standards
description: Use when designing, implementing, or refactoring code to maintain SOLID principles, modular architecture, DRY, KISS, YAGNI, and clean software engineering standards across apps/api, apps/web, and packages/shared.
---

# Software Engineering Standards

Apply these principles when authoring, reviewing, or refactoring code in this repository.

## 1. SOLID Principles
- **Single Responsibility (SRP)**: Every module, class, hook, and function should have one clear responsibility and one reason to change.
  - Backend: `Controller` = HTTP/validation/auth only, `Service` = business orchestration, `Repository` = Prisma/SQL access, `Normalizer` = external-to-domain mapping.
  - Frontend: Separate data fetching/state (hooks/TanStack Query), pure formatting/helpers, and presentational UI components.
- **Open/Closed (OCP)**: Extend behavior via interfaces, registries, strategies, and capability checks (`supportsCapability(...)` in `platform-capabilities.ts`) rather than scattering `if/switch` branches on platform names or entity types.
- **Liskov Substitution (LSP)**: All implementations of an interface (e.g., `MockAdapter`, `GoogleAdapter`, `MetaAdapter`) must honor the exact same contract, return normalized domain models, and raise consistent typed domain errors.
- **Interface Segregation (ISP)**: Depend on narrow, role-specific interfaces (e.g., `PlatformReader`, `CampaignWriter`, `KeywordWriter`) and minimal component props/DTOs rather than monolithic interfaces.
- **Dependency Inversion (DIP)**: High-level modules must depend on abstractions and DI tokens (`PLATFORM_ADAPTERS`, repository interfaces), never concrete platform adapters, HTTP clients, or `PrismaService` directly inside services/controllers.

## 2. Modularity & Boundaries
- Respect the unidirectional module boundaries enforced by `.eslintrc.cjs`:
  - Backend (`apps/api`): `Controller -> Service -> Repository | Adapter Interface`. Platform SDK/HTTP code lives exclusively in `apps/api/src/adapters/<platform>/`.
  - Frontend (`apps/web`): `app/ -> features/ -> shared/ + core/`. Never import upward or reach across into another feature's private internals.
  - Shared (`packages/shared`): Single source of truth for zod schemas, API contracts, domain types, and pure cross-app utilities.
- Keep module public APIs small and cohesive; follow the **Law of Demeter** (avoid deep property chaining into another module's internals).
- Keep files and functions small and focused; split growing modules by cohesive sub-domain rather than accumulating god-services or god-components.

## 3. DRY (Don't Repeat Yourself)
- Maintain a single source of truth for domain schemas (`packages/shared`), write pipelines (`GuardedWriteExecutor`), error mapping, money/date helpers, and reusable UI primitives (`KpiCard`, `DataTable`, `FilterBar`, etc.).
- Extract shared utilities, hooks, or services when duplicated logic represents the **same domain rule** (Rule of Three).
- Avoid premature or forced DRY: do not merge coincidental similarities into complex, boolean-flag-driven abstractions.

## 4. KISS, YAGNI & Composition
- **KISS**: Prefer clear, direct implementations, early returns/guard clauses, and shallow nesting over clever or overly abstract code.
- **YAGNI**: Implement only what current requirements demand; do not add speculative hooks, unused abstractions, or dead code paths.
- **Composition over Inheritance**: Favor NestJS DI, small composable functions, and React component/hook composition over deep class hierarchies.

## 5. Type Safety, Purity & Error Handling
- Enforce strict TypeScript with zero `any`; make invalid states unrepresentable using discriminated unions, zod validation at system boundaries, and explicit domain types (e.g., `bigint` micros + currency code).
- Keep business calculations pure and deterministic; isolate side effects (DB, HTTP, clock, randomness) at the boundaries.
- Throw typed domain errors (`common/errors`) and handle them centrally; never silently swallow errors or log secrets.

## 6. Testability & Verification
- Design code for isolated unit and contract testing via injected dependencies and deterministic fixtures (no real network calls in tests).
- Keep diffs scoped to one concern—do not mix unrelated refactors into feature or fix changes.
- Before marking work done, verify `lint`, `typecheck`, and `test` all pass with no architectural boundary violations.

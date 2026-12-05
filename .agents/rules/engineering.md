# Software engineering rules
- Follow SOLID: strict SRP per layer/component, extend via abstractions/capabilities (OCP), honor interface contracts (LSP), depend on narrow role interfaces (ISP) and DI abstractions (DIP).
- Preserve modular boundaries enforced by `.eslintrc.cjs`: `Controller -> Service -> Repository | Adapter Interface` in `apps/api`; `app/ -> features/ -> shared/ + core/` in `apps/web`; shared schemas/types/utils in `packages/shared`.
- Maintain DRY with a single source of truth for schemas, pipelines (`GuardedWriteExecutor`), helpers, and UI primitives—without premature or flag-heavy abstractions.
- Apply KISS, YAGNI, Composition over Inheritance, Law of Demeter, and strict TypeScript (no `any`); keep domain logic pure and side effects at boundaries.
- Refer to `.agents/skills/software-engineering-standards/SKILL.md` for the full checklist before designing, implementing, or refactoring.

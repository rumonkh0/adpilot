---
name: add-adapter-method
description: Use when adding or changing a method on the PlatformAdapter interface.
---
1. Add the method to the appropriate role interface in `apps/api/src/adapters/platform-adapter.interface.ts` (`AdapterHealth`, `PlatformReader`, `CampaignWriter`, `KeywordWriter`, `MediaPublisher`, `AudienceManager`, `ConversionManager`, `DiscoveryProvider`, or `AdvancedFormatsManager`) and update the zod types in `packages/shared`.
2. If the method represents a platform-specific capability, declare it in `apps/api/src/adapters/platform-capabilities.ts` and cover it in `apps/api/test/platform-capabilities.contract.spec.ts` (callers must check `supportsCapability(...)` instead of hard-coding platform names).
3. Implement it in MockAdapter first (deterministic, seeded).
4. Implement it in GoogleAdapter and MetaAdapter inside their own folders only; map platform fields to the common schema in the normalizer.
5. Add a contract test per adapter using fixtures in test/fixtures (no real network).
6. If the method writes: create PAUSED, call it only via a write service using `GuardedWriteExecutor` after `GuardrailsService`.
7. Run lint, typecheck and test. Update docs/ARCHITECTURE.md if the contract changed.
---
name: add-adapter-method
description: Use when adding or changing a method on the PlatformAdapter interface.
---
1. Update PlatformAdapter (platform-adapter.interface.ts) and the zod types in packages/shared.
2. Implement it in MockAdapter first (deterministic, seeded).
3. Implement it in GoogleAdapter and MetaAdapter inside their own folders only; map platform fields to the common schema in the normalizer.
4. Add a contract test per adapter using fixtures in test/fixtures (no real network).
5. If the method writes: create PAUSED, call it only via CampaignService after GuardrailService.
6. Run pnpm lint, typecheck and test. Update docs/ARCHITECTURE.md if the contract changed.
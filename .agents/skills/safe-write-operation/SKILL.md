---
name: safe-write-operation
description: Use for any code that changes campaigns, ads, budgets or status on a platform.
---
All of these are required:
- Goes through CampaignService, never straight from a controller.
- validateCampaign (no side effects) runs first.
- GuardrailService check: max budget, max change %, approval.
- Created PAUSED; activation is a separate, explicit call.
- audit_log entry with before/after and mode.
- Tests: one passing case, one per guardrail violation, one audit assertion.
- Mock write operations are stateful so the UI demo works.
-- AdPilot Migration 0002_constraints
-- Enforces DB-level invariants from docs/DATA_MODEL.md (§6 & §11):
--   I3: clicks <= impressions
--   I4: costMicros >= 0, conversionValueMicros >= 0, revenueMicros >= 0, budgets >= 0
--   I11: impressionShare / lostIsBudget / lostIsRank / overlapRate / outrankingShare in [0, 1]
--   I12: audit_log is strictly append-only (UPDATE and DELETE forbidden)
--   GuardrailPolicy: partial unique indexes for GLOBAL and PLATFORM scopes (NULL handling)

-- 1. CHECK constraints on metrics_daily (I3, I4, I11)
ALTER TABLE "metrics_daily"
  ADD CONSTRAINT "chk_metrics_daily_impressions_nonneg" CHECK ("impressions" >= 0),
  ADD CONSTRAINT "chk_metrics_daily_clicks_nonneg" CHECK ("clicks" >= 0),
  ADD CONSTRAINT "chk_metrics_daily_clicks_lte_impressions" CHECK ("clicks" <= "impressions"),
  ADD CONSTRAINT "chk_metrics_daily_cost_nonneg" CHECK ("costMicros" >= 0),
  ADD CONSTRAINT "chk_metrics_daily_conv_value_nonneg" CHECK ("conversionValueMicros" >= 0),
  ADD CONSTRAINT "chk_metrics_daily_impression_share_range"
    CHECK ("impressionShare" IS NULL OR ("impressionShare" >= 0 AND "impressionShare" <= 1)),
  ADD CONSTRAINT "chk_metrics_daily_lost_is_budget_range"
    CHECK ("lostIsBudget" IS NULL OR ("lostIsBudget" >= 0 AND "lostIsBudget" <= 1)),
  ADD CONSTRAINT "chk_metrics_daily_lost_is_rank_range"
    CHECK ("lostIsRank" IS NULL OR ("lostIsRank" >= 0 AND "lostIsRank" <= 1));

-- 2. CHECK constraints on metrics_breakdown (I3, I4)
ALTER TABLE "metrics_breakdown"
  ADD CONSTRAINT "chk_metrics_breakdown_impressions_nonneg" CHECK ("impressions" >= 0),
  ADD CONSTRAINT "chk_metrics_breakdown_clicks_nonneg" CHECK ("clicks" >= 0),
  ADD CONSTRAINT "chk_metrics_breakdown_clicks_lte_impressions" CHECK ("clicks" <= "impressions"),
  ADD CONSTRAINT "chk_metrics_breakdown_cost_nonneg" CHECK ("costMicros" >= 0),
  ADD CONSTRAINT "chk_metrics_breakdown_conv_value_nonneg" CHECK ("conversionValueMicros" >= 0);

-- 3. CHECK constraints on search_terms (I3, I4)
ALTER TABLE "search_terms"
  ADD CONSTRAINT "chk_search_terms_impressions_nonneg" CHECK ("impressions" >= 0),
  ADD CONSTRAINT "chk_search_terms_clicks_nonneg" CHECK ("clicks" >= 0),
  ADD CONSTRAINT "chk_search_terms_clicks_lte_impressions" CHECK ("clicks" <= "impressions"),
  ADD CONSTRAINT "chk_search_terms_cost_nonneg" CHECK ("costMicros" >= 0),
  ADD CONSTRAINT "chk_search_terms_conv_value_nonneg" CHECK ("conversionValueMicros" >= 0);

-- 4. CHECK constraints on auction_insights (I11)
ALTER TABLE "auction_insights"
  ADD CONSTRAINT "chk_auction_insights_is_range"
    CHECK ("impressionShare" >= 0 AND "impressionShare" <= 1),
  ADD CONSTRAINT "chk_auction_insights_overlap_range"
    CHECK ("overlapRate" >= 0 AND "overlapRate" <= 1),
  ADD CONSTRAINT "chk_auction_insights_outranking_range"
    CHECK ("outrankingShare" >= 0 AND "outrankingShare" <= 1);

-- 5. CHECK constraints on monetary columns in structure, orders, and guardrails (I4)
ALTER TABLE "campaigns"
  ADD CONSTRAINT "chk_campaigns_daily_budget_nonneg"
    CHECK ("dailyBudgetMicros" IS NULL OR "dailyBudgetMicros" >= 0);

ALTER TABLE "ad_groups"
  ADD CONSTRAINT "chk_ad_groups_daily_budget_nonneg"
    CHECK ("dailyBudgetMicros" IS NULL OR "dailyBudgetMicros" >= 0),
  ADD CONSTRAINT "chk_ad_groups_bid_amount_nonneg"
    CHECK ("bidAmountMicros" IS NULL OR "bidAmountMicros" >= 0);

ALTER TABLE "orders"
  ADD CONSTRAINT "chk_orders_revenue_nonneg" CHECK ("revenueMicros" >= 0);

ALTER TABLE "guardrail_policies"
  ADD CONSTRAINT "chk_guardrail_max_daily_budget_nonneg" CHECK ("maxDailyBudgetMicros" >= 0),
  ADD CONSTRAINT "chk_guardrail_max_change_pct_pos" CHECK ("maxChangePct" > 0);

-- 6. Partial unique indexes on guardrail_policies (PostgreSQL treats NULLs as distinct)
CREATE UNIQUE INDEX "uq_guardrail_policies_global"
  ON "guardrail_policies" ("scope")
  WHERE "scope" = 'GLOBAL' AND "platform" IS NULL AND "accountId" IS NULL;

CREATE UNIQUE INDEX "uq_guardrail_policies_platform"
  ON "guardrail_policies" ("scope", "platform")
  WHERE "scope" = 'PLATFORM' AND "platform" IS NOT NULL AND "accountId" IS NULL;

-- 7. Append-only immutability trigger on audit_log (I12)
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only; % is forbidden', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_log_append_only
BEFORE UPDATE OR DELETE ON "audit_log"
FOR EACH ROW
EXECUTE FUNCTION prevent_audit_log_mutation();

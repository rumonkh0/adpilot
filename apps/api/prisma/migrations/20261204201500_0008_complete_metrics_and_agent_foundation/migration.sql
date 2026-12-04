-- AdPilot Migration 0008_complete_metrics_and_agent_foundation
-- Adds stock/category on products, adId on touchpoints, ad_product_links, budgets (with VAT & margin targets),
-- feed_status (Merchant/Catalog/EMQ snapshots), and agent_rules / agent_runs / proposals / action_outcomes.

-- CreateEnum
CREATE TYPE "AgentExecutionMode" AS ENUM ('OFF', 'SHADOW', 'APPROVAL_REQUIRED', 'AUTO_SAFE');

-- CreateEnum
CREATE TYPE "AutonomyTier" AS ENUM ('TIER_A_AUTO', 'TIER_B_APPROVAL', 'TIER_C_ALERT');

-- CreateEnum
CREATE TYPE "ProposalStatus" AS ENUM ('SHADOW_LOGGED', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'AUTO_EXECUTED', 'BLOCKED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "OutcomeEvalStatus" AS ENUM ('PENDING', 'IMPROVED', 'NEUTRAL', 'DEGRADED');

-- AlterTable: products
ALTER TABLE "products"
  ADD COLUMN "stockQuantity" INTEGER NOT NULL DEFAULT 100,
  ADD COLUMN "category" TEXT;

ALTER TABLE "products"
  ADD CONSTRAINT "chk_products_stock_quantity_nonneg" CHECK ("stockQuantity" >= 0);

-- AlterTable: touchpoints
ALTER TABLE "touchpoints"
  ADD COLUMN "adId" TEXT;

CREATE INDEX "touchpoints_adId_idx" ON "touchpoints"("adId");

-- CreateTable: ad_product_links
CREATE TABLE "ad_product_links" (
    "id" TEXT NOT NULL,
    "adId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT true,
    "autoPausedByStock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ad_product_links_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ad_product_links_adId_productId_key" ON "ad_product_links"("adId", "productId");
CREATE INDEX "ad_product_links_sku_idx" ON "ad_product_links"("sku");
CREATE INDEX "ad_product_links_autoPausedByStock_idx" ON "ad_product_links"("autoPausedByStock");

ALTER TABLE "ad_product_links"
  ADD CONSTRAINT "ad_product_links_adId_fkey"
  FOREIGN KEY ("adId") REFERENCES "ads"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ad_product_links"
  ADD CONSTRAINT "ad_product_links_productId_fkey"
  FOREIGN KEY ("productId") REFERENCES "products"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: budgets
CREATE TABLE "budgets" (
    "id" TEXT NOT NULL,
    "yearMonth" TEXT NOT NULL,
    "platform" "Platform",
    "accountId" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "monthlyBudgetMicros" BIGINT NOT NULL,
    "targetMarginPct" DECIMAL(5,2),
    "vatTaxPct" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "defaultShippingCostMicros" BIGINT NOT NULL DEFAULT 0,
    "paymentGatewayFeePct" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "budgets_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_budgets_monthly_pos" CHECK ("monthlyBudgetMicros" > 0),
    CONSTRAINT "chk_budgets_vat_range" CHECK ("vatTaxPct" >= 0 AND "vatTaxPct" <= 100),
    CONSTRAINT "chk_budgets_gateway_fee_range" CHECK ("paymentGatewayFeePct" >= 0 AND "paymentGatewayFeePct" <= 100),
    CONSTRAINT "chk_budgets_shipping_nonneg" CHECK ("defaultShippingCostMicros" >= 0),
    CONSTRAINT "chk_budgets_target_margin_range" CHECK ("targetMarginPct" IS NULL OR ("targetMarginPct" >= 0 AND "targetMarginPct" <= 100))
);

CREATE UNIQUE INDEX "budgets_yearMonth_platform_accountId_key" ON "budgets"("yearMonth", "platform", "accountId");
CREATE UNIQUE INDEX "uq_budgets_workspace_month" ON "budgets"("yearMonth") WHERE "platform" IS NULL AND "accountId" IS NULL;
CREATE UNIQUE INDEX "uq_budgets_platform_month" ON "budgets"("yearMonth", "platform") WHERE "platform" IS NOT NULL AND "accountId" IS NULL;
CREATE INDEX "budgets_yearMonth_idx" ON "budgets"("yearMonth");

ALTER TABLE "budgets"
  ADD CONSTRAINT "budgets_accountId_fkey"
  FOREIGN KEY ("accountId") REFERENCES "ad_accounts"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: feed_status
CREATE TABLE "feed_status" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "platform" "Platform" NOT NULL,
    "accountId" TEXT NOT NULL,
    "catalogExternalId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "totalItems" INTEGER NOT NULL DEFAULT 0,
    "approvedItems" INTEGER NOT NULL DEFAULT 0,
    "disapprovedItems" INTEGER NOT NULL DEFAULT 0,
    "approvalPct" DECIMAL(6,2) NOT NULL DEFAULT 100,
    "emqScore" DECIMAL(4,2),
    "capiDedupRatePct" DECIMAL(6,2),
    "issues" JSONB,
    "syncedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "feed_status_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_feed_status_counts_nonneg" CHECK ("totalItems" >= 0 AND "approvedItems" >= 0 AND "disapprovedItems" >= 0),
    CONSTRAINT "chk_feed_status_approval_range" CHECK ("approvalPct" >= 0 AND "approvalPct" <= 100),
    CONSTRAINT "chk_feed_status_emq_range" CHECK ("emqScore" IS NULL OR ("emqScore" >= 0 AND "emqScore" <= 10)),
    CONSTRAINT "chk_feed_status_dedup_range" CHECK ("capiDedupRatePct" IS NULL OR ("capiDedupRatePct" >= 0 AND "capiDedupRatePct" <= 100))
);

CREATE UNIQUE INDEX "feed_status_platform_catalogExternalId_date_key" ON "feed_status"("platform", "catalogExternalId", "date");
CREATE INDEX "feed_status_accountId_date_idx" ON "feed_status"("accountId", "date");

ALTER TABLE "feed_status"
  ADD CONSTRAINT "feed_status_accountId_fkey"
  FOREIGN KEY ("accountId") REFERENCES "ad_accounts"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: agent_rules
CREATE TABLE "agent_rules" (
    "id" TEXT NOT NULL,
    "scope" "GuardrailScope" NOT NULL DEFAULT 'GLOBAL',
    "accountId" TEXT,
    "killSwitch" BOOLEAN NOT NULL DEFAULT false,
    "executionMode" "AgentExecutionMode" NOT NULL DEFAULT 'SHADOW',
    "workspaceDailySpendCapMicros" BIGINT NOT NULL DEFAULT 500000000,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "minCampaignAgeDays" INTEGER NOT NULL DEFAULT 7,
    "minClicksForDecision" INTEGER NOT NULL DEFAULT 50,
    "minConversionsForScale" INTEGER NOT NULL DEFAULT 5,
    "attributionLagHoldoutDays" INTEGER NOT NULL DEFAULT 2,
    "actionCooldownHours" INTEGER NOT NULL DEFAULT 72,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_rules_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_agent_rules_spend_cap_pos" CHECK ("workspaceDailySpendCapMicros" > 0),
    CONSTRAINT "chk_agent_rules_thresholds_nonneg" CHECK (
      "minCampaignAgeDays" >= 0
      AND "minClicksForDecision" >= 0
      AND "minConversionsForScale" >= 0
      AND "attributionLagHoldoutDays" >= 0
      AND "actionCooldownHours" >= 0
    )
);

CREATE UNIQUE INDEX "agent_rules_accountId_key" ON "agent_rules"("accountId");
CREATE UNIQUE INDEX "uq_agent_rules_global" ON "agent_rules"("scope") WHERE "scope" = 'GLOBAL' AND "accountId" IS NULL;

ALTER TABLE "agent_rules"
  ADD CONSTRAINT "agent_rules_accountId_fkey"
  FOREIGN KEY ("accountId") REFERENCES "ad_accounts"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: agent_runs
CREATE TABLE "agent_runs" (
    "id" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "executionMode" "AgentExecutionMode" NOT NULL,
    "llmProvider" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "evaluatedEntities" INTEGER NOT NULL DEFAULT 0,
    "skippedCooldownOrData" INTEGER NOT NULL DEFAULT 0,
    "proposalsCreated" INTEGER NOT NULL DEFAULT 0,
    "autoExecutedCount" INTEGER NOT NULL DEFAULT 0,
    "summary" JSONB,
    "error" TEXT,
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMPTZ(3),

    CONSTRAINT "agent_runs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "agent_runs_startedAt_idx" ON "agent_runs"("startedAt");

-- CreateTable: proposals
CREATE TABLE "proposals" (
    "id" TEXT NOT NULL,
    "agentRunId" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "autonomyTier" "AutonomyTier" NOT NULL,
    "category" TEXT NOT NULL,
    "status" "ProposalStatus" NOT NULL,
    "platform" "Platform",
    "accountId" TEXT,
    "targetEntityType" "EntityType",
    "targetEntityId" TEXT,
    "actionType" TEXT NOT NULL,
    "proposedPayload" JSONB NOT NULL,
    "evidence" JSONB NOT NULL,
    "rationale" TEXT NOT NULL,
    "llmExplanation" TEXT,
    "confidence" DECIMAL(4,3) NOT NULL,
    "riskLevel" TEXT NOT NULL,
    "draftId" TEXT,
    "auditLogId" TEXT,
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMPTZ(3),

    CONSTRAINT "proposals_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_proposals_confidence_range" CHECK ("confidence" >= 0 AND "confidence" <= 1)
);

CREATE INDEX "proposals_status_autonomyTier_createdAt_idx" ON "proposals"("status", "autonomyTier", "createdAt");
CREATE INDEX "proposals_targetEntityId_createdAt_idx" ON "proposals"("targetEntityId", "createdAt");
CREATE INDEX "proposals_dedupeKey_idx" ON "proposals"("dedupeKey");

ALTER TABLE "proposals"
  ADD CONSTRAINT "proposals_agentRunId_fkey"
  FOREIGN KEY ("agentRunId") REFERENCES "agent_runs"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: action_outcomes
CREATE TABLE "action_outcomes" (
    "id" TEXT NOT NULL,
    "proposalId" TEXT,
    "draftId" TEXT,
    "auditLogId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "accountId" TEXT NOT NULL,
    "entityType" "EntityType" NOT NULL,
    "entityId" TEXT NOT NULL,
    "actionType" TEXT NOT NULL,
    "executedAt" TIMESTAMPTZ(3) NOT NULL,
    "evalWindowDays" INTEGER NOT NULL DEFAULT 7,
    "status" "OutcomeEvalStatus" NOT NULL DEFAULT 'PENDING',
    "baselineMetrics" JSONB NOT NULL,
    "postMetrics" JSONB,
    "trueRoasDelta" DECIMAL(10,4),
    "poasDelta" DECIMAL(10,4),
    "evaluatedAt" TIMESTAMPTZ(3),

    CONSTRAINT "action_outcomes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_action_outcomes_eval_window_pos" CHECK ("evalWindowDays" > 0)
);

CREATE INDEX "action_outcomes_status_executedAt_idx" ON "action_outcomes"("status", "executedAt");
CREATE INDEX "action_outcomes_entityType_entityId_executedAt_idx" ON "action_outcomes"("entityType", "entityId", "executedAt");

ALTER TABLE "action_outcomes"
  ADD CONSTRAINT "action_outcomes_proposalId_fkey"
  FOREIGN KEY ("proposalId") REFERENCES "proposals"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

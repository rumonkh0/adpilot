-- CreateEnum
CREATE TYPE "Platform" AS ENUM ('GOOGLE', 'META');

-- CreateEnum
CREATE TYPE "Mode" AS ENUM ('DEMO', 'SANDBOX', 'LIVE');

-- CreateEnum
CREATE TYPE "ConnectionStatus" AS ENUM ('PENDING', 'HEALTHY', 'DEGRADED', 'FAILED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "EntityType" AS ENUM ('ACCOUNT', 'CAMPAIGN', 'AD_GROUP', 'AD', 'KEYWORD');

-- CreateEnum
CREATE TYPE "EntityStatus" AS ENUM ('ACTIVE', 'PAUSED', 'REMOVED', 'ARCHIVED', 'PENDING_REVIEW', 'DISAPPROVED');

-- CreateEnum
CREATE TYPE "BreakdownType" AS ENUM ('DEVICE', 'PLACEMENT', 'AGE_GENDER', 'COUNTRY', 'REGION', 'HOUR_OF_DAY', 'DAY_OF_WEEK', 'HOUR_X_DAY', 'NETWORK');

-- CreateEnum
CREATE TYPE "CreativeType" AS ENUM ('RSA', 'PMAX_ASSET_GROUP', 'IMAGE', 'VIDEO', 'CAROUSEL');

-- CreateEnum
CREATE TYPE "DraftKind" AS ENUM ('CAMPAIGN', 'AD_GROUP', 'AD', 'BUDGET_CHANGE', 'STATUS_CHANGE');

-- CreateEnum
CREATE TYPE "DraftStatus" AS ENUM ('DRAFT', 'VALIDATED', 'PENDING_APPROVAL', 'APPROVED', 'PUBLISHED', 'ACTIVATED', 'REJECTED', 'FAILED');

-- CreateEnum
CREATE TYPE "AuditOutcome" AS ENUM ('SUCCESS', 'BLOCKED', 'FAILED');

-- CreateEnum
CREATE TYPE "SyncJob" AS ENUM ('ACCOUNTS', 'STRUCTURE', 'METRICS_DAILY', 'BREAKDOWNS', 'SEARCH_TERMS', 'QUALITY');

-- CreateEnum
CREATE TYPE "SyncStatus" AS ENUM ('RUNNING', 'SUCCESS', 'PARTIAL', 'FAILED');

-- CreateEnum
CREATE TYPE "GuardrailScope" AS ENUM ('GLOBAL', 'PLATFORM', 'ACCOUNT');

-- CreateEnum
CREATE TYPE "AlertSeverity" AS ENUM ('INFO', 'WARNING', 'CRITICAL');

-- CreateEnum
CREATE TYPE "AlertStatus" AS ENUM ('OPEN', 'ACKNOWLEDGED', 'RESOLVED');

-- CreateEnum
CREATE TYPE "TouchType" AS ENUM ('CLICK', 'VIEW');

-- CreateTable
CREATE TABLE "connections" (
    "id" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "mode" "Mode" NOT NULL DEFAULT 'DEMO',
    "label" TEXT NOT NULL,
    "encryptedCredentials" TEXT,
    "keyVersion" INTEGER NOT NULL DEFAULT 1,
    "status" "ConnectionStatus" NOT NULL DEFAULT 'PENDING',
    "grantedScopes" JSONB,
    "accessLevel" TEXT,
    "lastCheckedAt" TIMESTAMPTZ(3),
    "lastError" TEXT,
    "tokenExpiresAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "connections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ad_accounts" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "externalId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "timezone" TEXT NOT NULL,
    "status" "EntityStatus" NOT NULL DEFAULT 'ACTIVE',
    "managerId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ad_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaigns" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "externalId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "objective" TEXT,
    "channelType" TEXT,
    "status" "EntityStatus" NOT NULL DEFAULT 'PAUSED',
    "dailyBudgetMicros" BIGINT,
    "biddingStrategy" TEXT,
    "startDate" DATE,
    "endDate" DATE,
    "raw" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ad_groups" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "externalId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" "EntityStatus" NOT NULL DEFAULT 'PAUSED',
    "targeting" JSONB,
    "dailyBudgetMicros" BIGINT,
    "bidAmountMicros" BIGINT,
    "learningStatus" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ad_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "creatives" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "externalId" TEXT,
    "type" "CreativeType" NOT NULL,
    "name" TEXT NOT NULL,
    "headline" TEXT,
    "body" TEXT,
    "callToAction" TEXT,
    "landingUrl" TEXT,
    "mediaUrl" TEXT,
    "thumbnailUrl" TEXT,
    "assets" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "creatives_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ads" (
    "id" TEXT NOT NULL,
    "adGroupId" TEXT NOT NULL,
    "creativeId" TEXT,
    "platform" "Platform" NOT NULL,
    "externalId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" "EntityStatus" NOT NULL DEFAULT 'PAUSED',
    "qualityRanking" TEXT,
    "engagementRanking" TEXT,
    "conversionRanking" TEXT,
    "disapprovalReason" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "keywords" (
    "id" TEXT NOT NULL,
    "adGroupId" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "matchType" TEXT NOT NULL,
    "status" "EntityStatus" NOT NULL DEFAULT 'ACTIVE',
    "qualityScore" INTEGER,
    "expectedCtr" TEXT,
    "adRelevance" TEXT,
    "landingPageExperience" TEXT,
    "avgCpcMicros" BIGINT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "keywords_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "negative_keywords" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "externalId" TEXT,
    "text" TEXT NOT NULL,
    "matchType" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "negative_keywords_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "metrics_daily" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "entityType" "EntityType" NOT NULL,
    "entityId" TEXT NOT NULL,
    "campaignId" TEXT,
    "date" DATE NOT NULL,
    "currency" TEXT NOT NULL,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "costMicros" BIGINT NOT NULL DEFAULT 0,
    "conversions" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "conversionValueMicros" BIGINT NOT NULL DEFAULT 0,
    "reach" INTEGER,
    "frequency" DECIMAL(8,4),
    "videoViews3s" INTEGER,
    "thruPlays" INTEGER,
    "videoP25" INTEGER,
    "videoP50" INTEGER,
    "videoP75" INTEGER,
    "videoP100" INTEGER,
    "impressionShare" DECIMAL(6,4),
    "lostIsBudget" DECIMAL(6,4),
    "lostIsRank" DECIMAL(6,4),
    "syncedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "metrics_daily_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "metrics_breakdown" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "entityType" "EntityType" NOT NULL,
    "entityId" TEXT NOT NULL,
    "campaignId" TEXT,
    "date" DATE NOT NULL,
    "breakdownType" "BreakdownType" NOT NULL,
    "breakdownValue" TEXT NOT NULL,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "costMicros" BIGINT NOT NULL DEFAULT 0,
    "conversions" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "conversionValueMicros" BIGINT NOT NULL DEFAULT 0,
    "syncedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "metrics_breakdown_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "search_terms" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "adGroupId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "term" TEXT NOT NULL,
    "matchType" TEXT NOT NULL,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "costMicros" BIGINT NOT NULL DEFAULT 0,
    "conversions" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "conversionValueMicros" BIGINT NOT NULL DEFAULT 0,
    "syncedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "search_terms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auction_insights" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "competitorDomain" TEXT NOT NULL,
    "impressionShare" DECIMAL(6,4) NOT NULL,
    "overlapRate" DECIMAL(6,4) NOT NULL,
    "outrankingShare" DECIMAL(6,4) NOT NULL,

    CONSTRAINT "auction_insights_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "firstOrderAt" TIMESTAMPTZ(3),
    "acquisitionChannel" TEXT,
    "country" TEXT,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "orderedAt" TIMESTAMPTZ(3) NOT NULL,
    "revenueMicros" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "isNewCustomer" BOOLEAN NOT NULL DEFAULT false,
    "utmSource" TEXT,
    "utmCampaign" TEXT,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "touchpoints" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "platform" "Platform",
    "campaignId" TEXT,
    "touchType" "TouchType" NOT NULL DEFAULT 'CLICK',
    "touchedAt" TIMESTAMPTZ(3) NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "touchpoints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "funnel_steps_daily" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "step" TEXT NOT NULL,
    "stepOrder" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "device" TEXT NOT NULL,
    "landingPage" TEXT NOT NULL,
    "count" INTEGER NOT NULL,

    CONSTRAINT "funnel_steps_daily_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organic_keywords_daily" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "query" TEXT NOT NULL,
    "page" TEXT NOT NULL,
    "clicks" INTEGER NOT NULL,
    "impressions" INTEGER NOT NULL,
    "position" DECIMAL(6,2) NOT NULL,

    CONSTRAINT "organic_keywords_daily_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "drafts" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "kind" "DraftKind" NOT NULL,
    "status" "DraftStatus" NOT NULL DEFAULT 'DRAFT',
    "payload" JSONB NOT NULL,
    "validationResult" JSONB,
    "guardrailResult" JSONB,
    "externalRef" TEXT,
    "errorMessage" TEXT,
    "createdBy" TEXT NOT NULL,
    "approvedBy" TEXT,
    "publishedAt" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "drafts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "guardrail_policies" (
    "id" TEXT NOT NULL,
    "scope" "GuardrailScope" NOT NULL DEFAULT 'GLOBAL',
    "platform" "Platform",
    "accountId" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "maxDailyBudgetMicros" BIGINT NOT NULL,
    "maxChangePct" INTEGER NOT NULL DEFAULT 20,
    "requireApproval" BOOLEAN NOT NULL DEFAULT true,
    "requireActivateConfirm" BOOLEAN NOT NULL DEFAULT true,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "guardrail_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_log" (
    "id" TEXT NOT NULL,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "requestId" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "platform" "Platform",
    "mode" "Mode" NOT NULL,
    "outcome" "AuditOutcome" NOT NULL,
    "reason" TEXT,
    "before" JSONB,
    "after" JSONB,
    "draftId" TEXT,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_runs" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "job" "SyncJob" NOT NULL,
    "status" "SyncStatus" NOT NULL DEFAULT 'RUNNING',
    "dateFrom" DATE,
    "dateTo" DATE,
    "rowsUpserted" INTEGER NOT NULL DEFAULT 0,
    "attempts" INTEGER NOT NULL DEFAULT 1,
    "durationMs" INTEGER,
    "error" TEXT,
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMPTZ(3),

    CONSTRAINT "sync_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_cursors" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "job" "SyncJob" NOT NULL,
    "lastSuccessfulDate" DATE NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sync_cursors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "api_call_log" (
    "id" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "mode" "Mode" NOT NULL,
    "endpoint" TEXT NOT NULL,
    "statusCode" INTEGER,
    "latencyMs" INTEGER NOT NULL,
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "requestId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "api_call_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alerts" (
    "id" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "severity" "AlertSeverity" NOT NULL,
    "status" "AlertStatus" NOT NULL DEFAULT 'OPEN',
    "platform" "Platform",
    "entityType" "EntityType",
    "entityId" TEXT,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "data" JSONB,
    "detectedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMPTZ(3),

    CONSTRAINT "alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "annotations" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "text" TEXT NOT NULL,
    "platform" "Platform",

    CONSTRAINT "annotations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "connections_platform_label_key" ON "connections"("platform", "label");

-- CreateIndex
CREATE INDEX "ad_accounts_connectionId_idx" ON "ad_accounts"("connectionId");

-- CreateIndex
CREATE UNIQUE INDEX "ad_accounts_platform_externalId_key" ON "ad_accounts"("platform", "externalId");

-- CreateIndex
CREATE INDEX "campaigns_accountId_status_idx" ON "campaigns"("accountId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "campaigns_accountId_externalId_key" ON "campaigns"("accountId", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "ad_groups_campaignId_externalId_key" ON "ad_groups"("campaignId", "externalId");

-- CreateIndex
CREATE INDEX "creatives_accountId_idx" ON "creatives"("accountId");

-- CreateIndex
CREATE INDEX "ads_creativeId_idx" ON "ads"("creativeId");

-- CreateIndex
CREATE UNIQUE INDEX "ads_adGroupId_externalId_key" ON "ads"("adGroupId", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "keywords_adGroupId_externalId_key" ON "keywords"("adGroupId", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "negative_keywords_campaignId_text_matchType_key" ON "negative_keywords"("campaignId", "text", "matchType");

-- CreateIndex
CREATE INDEX "metrics_daily_accountId_date_idx" ON "metrics_daily"("accountId", "date");

-- CreateIndex
CREATE INDEX "metrics_daily_campaignId_date_idx" ON "metrics_daily"("campaignId", "date");

-- CreateIndex
CREATE INDEX "metrics_daily_entityType_entityId_date_idx" ON "metrics_daily"("entityType", "entityId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "metrics_daily_platform_entityType_entityId_date_key" ON "metrics_daily"("platform", "entityType", "entityId", "date");

-- CreateIndex
CREATE INDEX "metrics_breakdown_accountId_breakdownType_date_idx" ON "metrics_breakdown"("accountId", "breakdownType", "date");

-- CreateIndex
CREATE INDEX "metrics_breakdown_campaignId_breakdownType_date_idx" ON "metrics_breakdown"("campaignId", "breakdownType", "date");

-- CreateIndex
CREATE UNIQUE INDEX "metrics_breakdown_platform_entityType_entityId_date_breakdo_key" ON "metrics_breakdown"("platform", "entityType", "entityId", "date", "breakdownType", "breakdownValue");

-- CreateIndex
CREATE INDEX "search_terms_campaignId_date_idx" ON "search_terms"("campaignId", "date");

-- CreateIndex
CREATE INDEX "search_terms_term_idx" ON "search_terms"("term");

-- CreateIndex
CREATE UNIQUE INDEX "search_terms_adGroupId_term_matchType_date_key" ON "search_terms"("adGroupId", "term", "matchType", "date");

-- CreateIndex
CREATE UNIQUE INDEX "auction_insights_campaignId_date_competitorDomain_key" ON "auction_insights"("campaignId", "date", "competitorDomain");

-- CreateIndex
CREATE UNIQUE INDEX "customers_externalId_key" ON "customers"("externalId");

-- CreateIndex
CREATE UNIQUE INDEX "orders_externalId_key" ON "orders"("externalId");

-- CreateIndex
CREATE INDEX "orders_orderedAt_idx" ON "orders"("orderedAt");

-- CreateIndex
CREATE INDEX "touchpoints_orderId_position_idx" ON "touchpoints"("orderId", "position");

-- CreateIndex
CREATE INDEX "touchpoints_platform_touchedAt_idx" ON "touchpoints"("platform", "touchedAt");

-- CreateIndex
CREATE INDEX "touchpoints_campaignId_idx" ON "touchpoints"("campaignId");

-- CreateIndex
CREATE UNIQUE INDEX "funnel_steps_daily_date_step_source_device_landingPage_key" ON "funnel_steps_daily"("date", "step", "source", "device", "landingPage");

-- CreateIndex
CREATE UNIQUE INDEX "organic_keywords_daily_date_query_page_key" ON "organic_keywords_daily"("date", "query", "page");

-- CreateIndex
CREATE INDEX "drafts_accountId_status_idx" ON "drafts"("accountId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "guardrail_policies_scope_platform_accountId_key" ON "guardrail_policies"("scope", "platform", "accountId");

-- CreateIndex
CREATE INDEX "audit_log_occurredAt_idx" ON "audit_log"("occurredAt");

-- CreateIndex
CREATE INDEX "audit_log_entityType_entityId_idx" ON "audit_log"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "audit_log_action_occurredAt_idx" ON "audit_log"("action", "occurredAt");

-- CreateIndex
CREATE INDEX "sync_runs_connectionId_job_startedAt_idx" ON "sync_runs"("connectionId", "job", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "sync_cursors_connectionId_job_key" ON "sync_cursors"("connectionId", "job");

-- CreateIndex
CREATE INDEX "api_call_log_platform_createdAt_idx" ON "api_call_log"("platform", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "alerts_dedupeKey_key" ON "alerts"("dedupeKey");

-- CreateIndex
CREATE INDEX "alerts_status_severity_idx" ON "alerts"("status", "severity");

-- CreateIndex
CREATE INDEX "annotations_date_idx" ON "annotations"("date");

-- AddForeignKey
ALTER TABLE "ad_accounts" ADD CONSTRAINT "ad_accounts_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ad_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ad_groups" ADD CONSTRAINT "ad_groups_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "creatives" ADD CONSTRAINT "creatives_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ad_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ads" ADD CONSTRAINT "ads_adGroupId_fkey" FOREIGN KEY ("adGroupId") REFERENCES "ad_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ads" ADD CONSTRAINT "ads_creativeId_fkey" FOREIGN KEY ("creativeId") REFERENCES "creatives"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "keywords" ADD CONSTRAINT "keywords_adGroupId_fkey" FOREIGN KEY ("adGroupId") REFERENCES "ad_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "negative_keywords" ADD CONSTRAINT "negative_keywords_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "metrics_daily" ADD CONSTRAINT "metrics_daily_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ad_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "metrics_breakdown" ADD CONSTRAINT "metrics_breakdown_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ad_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "search_terms" ADD CONSTRAINT "search_terms_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "search_terms" ADD CONSTRAINT "search_terms_adGroupId_fkey" FOREIGN KEY ("adGroupId") REFERENCES "ad_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auction_insights" ADD CONSTRAINT "auction_insights_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "touchpoints" ADD CONSTRAINT "touchpoints_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drafts" ADD CONSTRAINT "drafts_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ad_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guardrail_policies" ADD CONSTRAINT "guardrail_policies_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ad_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_runs" ADD CONSTRAINT "sync_runs_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_cursors" ADD CONSTRAINT "sync_cursors_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

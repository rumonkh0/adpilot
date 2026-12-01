-- CreateEnum
CREATE TYPE "MediaKind" AS ENUM ('IMAGE', 'VIDEO');

-- CreateEnum
CREATE TYPE "AudienceKind" AS ENUM ('CUSTOM_LIST', 'WEBSITE_REMARKETING', 'LOOKALIKE');

-- CreateEnum
CREATE TYPE "ConversionTrackerKind" AS ENUM ('PIXEL', 'CUSTOM_CONVERSION', 'GOOGLE_CONVERSION_ACTION');

-- CreateEnum
CREATE TYPE "ExtensionKind" AS ENUM ('SITELINK', 'CALLOUT', 'GOOGLE_LEAD_FORM', 'META_INSTANT_FORM');

-- CreateEnum
CREATE TYPE "ExperimentStatus" AS ENUM ('SETUP', 'PAUSED', 'RUNNING', 'ENDED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "CreativeType" ADD VALUE 'YOUTUBE_VIDEO';
ALTER TYPE "CreativeType" ADD VALUE 'SHOPPING_PRODUCT';
ALTER TYPE "CreativeType" ADD VALUE 'DYNAMIC_CATALOG';

-- AlterTable
ALTER TABLE "ad_groups" ADD COLUMN     "adSchedule" JSONB,
ADD COLUMN     "lifetimeBudgetMicros" BIGINT,
ADD COLUMN     "platformConfig" JSONB;

-- AlterTable
ALTER TABLE "campaigns" ADD COLUMN     "adSchedule" JSONB,
ADD COLUMN     "lifetimeBudgetMicros" BIGINT,
ADD COLUMN     "platformConfig" JSONB;

-- AlterTable
ALTER TABLE "guardrail_policies" ADD COLUMN     "maxLifetimeBudgetMicros" BIGINT;

-- CreateTable
CREATE TABLE "media_assets" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "externalId" TEXT NOT NULL,
    "kind" "MediaKind" NOT NULL,
    "name" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "url" TEXT,
    "thumbnailUrl" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audiences" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "externalId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "AudienceKind" NOT NULL,
    "description" TEXT,
    "sourceAudienceId" TEXT,
    "lookalikeSpec" JSONB,
    "memberCount" INTEGER NOT NULL DEFAULT 0,
    "status" "EntityStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "audiences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversion_trackers" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "externalId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "ConversionTrackerKind" NOT NULL,
    "category" TEXT,
    "config" JSONB,
    "status" "EntityStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conversion_trackers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversion_event_logs" (
    "id" TEXT NOT NULL,
    "trackerId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "eventName" TEXT NOT NULL,
    "eventTime" TIMESTAMPTZ(3) NOT NULL,
    "valueMicros" BIGINT NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL,
    "clickId" TEXT,
    "orderId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SENT',
    "rawResponse" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conversion_event_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ad_extensions" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "campaignId" TEXT,
    "platform" "Platform" NOT NULL,
    "externalId" TEXT NOT NULL,
    "kind" "ExtensionKind" NOT NULL,
    "name" TEXT NOT NULL,
    "spec" JSONB NOT NULL,
    "status" "EntityStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ad_extensions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leads" (
    "id" TEXT NOT NULL,
    "extensionId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "externalId" TEXT NOT NULL,
    "submittedAt" TIMESTAMPTZ(3) NOT NULL,
    "fieldData" JSONB NOT NULL,
    "campaignId" TEXT,
    "adId" TEXT,
    "syncedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "leads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_catalogs" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "externalId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "itemCount" INTEGER NOT NULL DEFAULT 0,
    "productSets" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_catalogs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "experiments" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "externalId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" "ExperimentStatus" NOT NULL DEFAULT 'PAUSED',
    "controlCampaignId" TEXT NOT NULL,
    "treatmentCampaignId" TEXT NOT NULL,
    "trafficSplitPct" INTEGER NOT NULL DEFAULT 50,
    "startDate" DATE,
    "endDate" DATE,
    "hypothesis" TEXT,
    "resultSummary" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "experiments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "media_assets_accountId_kind_idx" ON "media_assets"("accountId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "media_assets_accountId_externalId_key" ON "media_assets"("accountId", "externalId");

-- CreateIndex
CREATE INDEX "audiences_accountId_kind_idx" ON "audiences"("accountId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "audiences_accountId_externalId_key" ON "audiences"("accountId", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "conversion_trackers_accountId_externalId_key" ON "conversion_trackers"("accountId", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "conversion_event_logs_dedupeKey_key" ON "conversion_event_logs"("dedupeKey");

-- CreateIndex
CREATE INDEX "conversion_event_logs_trackerId_eventTime_idx" ON "conversion_event_logs"("trackerId", "eventTime");

-- CreateIndex
CREATE INDEX "ad_extensions_campaignId_idx" ON "ad_extensions"("campaignId");

-- CreateIndex
CREATE UNIQUE INDEX "ad_extensions_accountId_externalId_key" ON "ad_extensions"("accountId", "externalId");

-- CreateIndex
CREATE INDEX "leads_submittedAt_idx" ON "leads"("submittedAt");

-- CreateIndex
CREATE UNIQUE INDEX "leads_extensionId_externalId_key" ON "leads"("extensionId", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "product_catalogs_accountId_externalId_key" ON "product_catalogs"("accountId", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "experiments_accountId_externalId_key" ON "experiments"("accountId", "externalId");

-- AddForeignKey
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ad_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audiences" ADD CONSTRAINT "audiences_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ad_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversion_trackers" ADD CONSTRAINT "conversion_trackers_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ad_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversion_event_logs" ADD CONSTRAINT "conversion_event_logs_trackerId_fkey" FOREIGN KEY ("trackerId") REFERENCES "conversion_trackers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ad_extensions" ADD CONSTRAINT "ad_extensions_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ad_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ad_extensions" ADD CONSTRAINT "ad_extensions_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_extensionId_fkey" FOREIGN KEY ("extensionId") REFERENCES "ad_extensions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_catalogs" ADD CONSTRAINT "product_catalogs_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ad_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiments" ADD CONSTRAINT "experiments_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ad_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Additional DB-level invariants for M7.5 monetary & split-test columns
ALTER TABLE "campaigns"
  ADD CONSTRAINT "chk_campaigns_lifetime_budget_nonneg"
    CHECK ("lifetimeBudgetMicros" IS NULL OR "lifetimeBudgetMicros" >= 0);

ALTER TABLE "ad_groups"
  ADD CONSTRAINT "chk_ad_groups_lifetime_budget_nonneg"
    CHECK ("lifetimeBudgetMicros" IS NULL OR "lifetimeBudgetMicros" >= 0);

ALTER TABLE "guardrail_policies"
  ADD CONSTRAINT "chk_guardrail_max_lifetime_budget_nonneg"
    CHECK ("maxLifetimeBudgetMicros" IS NULL OR "maxLifetimeBudgetMicros" >= 0);

ALTER TABLE "conversion_event_logs"
  ADD CONSTRAINT "chk_conversion_event_value_nonneg"
    CHECK ("valueMicros" >= 0);

ALTER TABLE "experiments"
  ADD CONSTRAINT "chk_experiments_traffic_split_range"
    CHECK ("trafficSplitPct" >= 1 AND "trafficSplitPct" <= 99);

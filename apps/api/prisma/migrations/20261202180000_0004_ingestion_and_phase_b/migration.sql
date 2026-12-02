-- AlterEnum
ALTER TYPE "CreativeType" ADD VALUE IF NOT EXISTS 'RESPONSIVE_DISPLAY';

-- AlterTable
ALTER TABLE "customers"
  ADD COLUMN "sha256Email" TEXT,
  ADD COLUMN "sha256Phone" TEXT;

-- AlterTable
ALTER TABLE "orders"
  ADD COLUMN "utmMedium" TEXT,
  ADD COLUMN "utmContent" TEXT,
  ADD COLUMN "utmTerm" TEXT,
  ADD COLUMN "gclid" TEXT,
  ADD COLUMN "fbclid" TEXT,
  ADD COLUMN "landingPage" TEXT;

-- CreateTable
CREATE TABLE "website_leads" (
    "id" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "submittedAt" TIMESTAMPTZ(3) NOT NULL,
    "formName" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "platform" "Platform",
    "campaignId" TEXT,
    "estimatedValueMicros" BIGINT NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "utmSource" TEXT,
    "utmMedium" TEXT,
    "utmCampaign" TEXT,
    "gclid" TEXT,
    "fbclid" TEXT,
    "landingPage" TEXT,
    "sha256Email" TEXT,
    "sha256Phone" TEXT,
    "attributes" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "website_leads_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "customers_sha256Email_idx" ON "customers"("sha256Email");

-- CreateIndex
CREATE UNIQUE INDEX "website_leads_externalId_key" ON "website_leads"("externalId");

-- CreateIndex
CREATE INDEX "website_leads_submittedAt_idx" ON "website_leads"("submittedAt");

-- CreateIndex
CREATE INDEX "website_leads_platform_submittedAt_idx" ON "website_leads"("platform", "submittedAt");

-- CreateIndex
CREATE INDEX "website_leads_campaignId_idx" ON "website_leads"("campaignId");

-- DB-level monetary non-negativity invariant for website_leads
ALTER TABLE "website_leads"
  ADD CONSTRAINT "chk_website_leads_value_nonneg"
    CHECK ("estimatedValueMicros" >= 0);

ALTER TYPE "DraftStatus" ADD VALUE 'PUBLISHING' BEFORE 'PUBLISHED';

ALTER TABLE "funnel_steps_daily" ADD COLUMN "propertyId" TEXT NOT NULL DEFAULT '';
DROP INDEX "funnel_steps_daily_date_step_source_device_landingPage_key";
CREATE UNIQUE INDEX "funnel_steps_daily_propertyId_date_step_source_device_landi_key"
  ON "funnel_steps_daily"("propertyId", "date", "step", "source", "device", "landingPage");

ALTER TABLE "organic_keywords_daily" ADD COLUMN "siteUrl" TEXT NOT NULL DEFAULT '';
DROP INDEX "organic_keywords_daily_date_query_page_key";
CREATE UNIQUE INDEX "organic_keywords_daily_siteUrl_date_query_page_key"
  ON "organic_keywords_daily"("siteUrl", "date", "query", "page");

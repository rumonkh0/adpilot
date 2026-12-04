-- AdPilot Migration 0007_unit_economics_and_full_ga4
-- Adds order status, unit economics fields (COGS, shipping, fees, discounts, refunds, signed grossProfitMicros),
-- products & order_items tables (WooCommerce-ready), full GA4 tables, marketing_integrations, and exchange_rates.

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'CANCELLED', 'REFUNDED', 'FAILED');

-- CreateEnum
CREATE TYPE "MarketingProvider" AS ENUM ('GA4', 'GSC');

-- AlterTable: orders
ALTER TABLE "orders"
  ADD COLUMN "status" "OrderStatus" NOT NULL DEFAULT 'COMPLETED',
  ADD COLUMN "grossRevenueMicros" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "discountMicros" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "shippingChargedMicros" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "taxMicros" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "refundedMicros" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "cogsMicros" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "isEstimatedCogs" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "shippingCostMicros" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "paymentFeeMicros" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "grossProfitMicros" BIGINT NOT NULL DEFAULT 0;

-- Backfill existing orders so grossRevenueMicros and grossProfitMicros match legacy revenueMicros
UPDATE "orders"
SET
  "grossRevenueMicros" = "revenueMicros",
  "grossProfitMicros" = "revenueMicros"
WHERE "grossRevenueMicros" = 0 AND "revenueMicros" > 0;

-- CreateIndex
CREATE INDEX "orders_status_orderedAt_idx" ON "orders"("status", "orderedAt");

-- DB-level monetary non-negativity invariants on orders
-- NOTE: grossProfitMicros is intentionally signed (no >= 0 check) because orders can lose money.
ALTER TABLE "orders"
  ADD CONSTRAINT "chk_orders_gross_revenue_nonneg" CHECK ("grossRevenueMicros" >= 0),
  ADD CONSTRAINT "chk_orders_discount_nonneg" CHECK ("discountMicros" >= 0),
  ADD CONSTRAINT "chk_orders_shipping_charged_nonneg" CHECK ("shippingChargedMicros" >= 0),
  ADD CONSTRAINT "chk_orders_tax_nonneg" CHECK ("taxMicros" >= 0),
  ADD CONSTRAINT "chk_orders_refunded_nonneg" CHECK ("refundedMicros" >= 0),
  ADD CONSTRAINT "chk_orders_cogs_nonneg" CHECK ("cogsMicros" >= 0),
  ADD CONSTRAINT "chk_orders_shipping_cost_nonneg" CHECK ("shippingCostMicros" >= 0),
  ADD CONSTRAINT "chk_orders_payment_fee_nonneg" CHECK ("paymentFeeMicros" >= 0);

-- CreateTable: products
CREATE TABLE "products" (
    "id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "priceMicros" BIGINT NOT NULL,
    "unitCogsMicros" BIGINT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_products_price_nonneg" CHECK ("priceMicros" >= 0),
    CONSTRAINT "chk_products_unit_cogs_nonneg" CHECK ("unitCogsMicros" >= 0)
);

CREATE UNIQUE INDEX "products_sku_key" ON "products"("sku");

-- CreateTable: order_items
CREATE TABLE "order_items" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "productId" TEXT,
    "sku" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitPriceMicros" BIGINT NOT NULL,
    "unitCogsMicros" BIGINT NOT NULL,
    "discountMicros" BIGINT NOT NULL DEFAULT 0,
    "lineNetMicros" BIGINT NOT NULL,
    "lineCogsMicros" BIGINT NOT NULL,

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_order_items_quantity_pos" CHECK ("quantity" > 0),
    CONSTRAINT "chk_order_items_unit_price_nonneg" CHECK ("unitPriceMicros" >= 0),
    CONSTRAINT "chk_order_items_unit_cogs_nonneg" CHECK ("unitCogsMicros" >= 0),
    CONSTRAINT "chk_order_items_discount_nonneg" CHECK ("discountMicros" >= 0),
    CONSTRAINT "chk_order_items_line_net_nonneg" CHECK ("lineNetMicros" >= 0),
    CONSTRAINT "chk_order_items_line_cogs_nonneg" CHECK ("lineCogsMicros" >= 0)
);

CREATE INDEX "order_items_orderId_idx" ON "order_items"("orderId");
CREATE INDEX "order_items_sku_idx" ON "order_items"("sku");

ALTER TABLE "order_items"
  ADD CONSTRAINT "order_items_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "orders"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "order_items"
  ADD CONSTRAINT "order_items_productId_fkey"
  FOREIGN KEY ("productId") REFERENCES "products"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable: marketing_integrations
CREATE TABLE "marketing_integrations" (
    "id" TEXT NOT NULL,
    "provider" "MarketingProvider" NOT NULL,
    "label" TEXT NOT NULL,
    "mode" "Mode" NOT NULL DEFAULT 'DEMO',
    "status" "ConnectionStatus" NOT NULL DEFAULT 'PENDING',
    "externalPropertyId" TEXT,
    "encryptedCredentials" TEXT,
    "grantedScopes" JSONB,
    "lastCheckedAt" TIMESTAMPTZ(3),
    "lastSyncedAt" TIMESTAMPTZ(3),
    "lastError" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "marketing_integrations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "marketing_integrations_provider_key" ON "marketing_integrations"("provider");

-- CreateTable: ga4_traffic_daily
CREATE TABLE "ga4_traffic_daily" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "sessionSource" TEXT NOT NULL,
    "sessionMedium" TEXT NOT NULL,
    "sessionCampaignName" TEXT NOT NULL,
    "defaultChannelGroup" TEXT NOT NULL,
    "deviceCategory" TEXT NOT NULL,
    "sessions" INTEGER NOT NULL DEFAULT 0,
    "totalUsers" INTEGER NOT NULL DEFAULT 0,
    "newUsers" INTEGER NOT NULL DEFAULT 0,
    "engagedSessions" INTEGER NOT NULL DEFAULT 0,
    "bounceRate" DECIMAL(6,4) NOT NULL DEFAULT 0,
    "avgSessionDurationSec" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "eventCount" INTEGER NOT NULL DEFAULT 0,
    "conversions" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "purchaseRevenueMicros" BIGINT NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "syncedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ga4_traffic_daily_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_ga4_traffic_sessions_nonneg" CHECK ("sessions" >= 0),
    CONSTRAINT "chk_ga4_traffic_users_nonneg" CHECK ("totalUsers" >= 0 AND "newUsers" >= 0 AND "engagedSessions" >= 0),
    CONSTRAINT "chk_ga4_traffic_events_nonneg" CHECK ("eventCount" >= 0),
    CONSTRAINT "chk_ga4_traffic_revenue_nonneg" CHECK ("purchaseRevenueMicros" >= 0)
);

CREATE UNIQUE INDEX "ga4_traffic_daily_natural_key"
  ON "ga4_traffic_daily"("propertyId", "date", "sessionSource", "sessionMedium", "sessionCampaignName", "deviceCategory");
CREATE INDEX "ga4_traffic_daily_date_idx" ON "ga4_traffic_daily"("date");

-- CreateTable: ga4_landing_pages_daily
CREATE TABLE "ga4_landing_pages_daily" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "landingPage" TEXT NOT NULL,
    "sessionSourceMedium" TEXT NOT NULL,
    "deviceCategory" TEXT NOT NULL,
    "sessions" INTEGER NOT NULL DEFAULT 0,
    "totalUsers" INTEGER NOT NULL DEFAULT 0,
    "engagedSessions" INTEGER NOT NULL DEFAULT 0,
    "bounceRate" DECIMAL(6,4) NOT NULL DEFAULT 0,
    "avgSessionDurationSec" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "conversions" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "purchaseRevenueMicros" BIGINT NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "syncedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ga4_landing_pages_daily_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_ga4_lp_sessions_nonneg" CHECK ("sessions" >= 0),
    CONSTRAINT "chk_ga4_lp_users_nonneg" CHECK ("totalUsers" >= 0 AND "engagedSessions" >= 0),
    CONSTRAINT "chk_ga4_lp_revenue_nonneg" CHECK ("purchaseRevenueMicros" >= 0)
);

CREATE UNIQUE INDEX "ga4_landing_pages_daily_natural_key"
  ON "ga4_landing_pages_daily"("propertyId", "date", "landingPage", "sessionSourceMedium", "deviceCategory");
CREATE INDEX "ga4_landing_pages_daily_date_idx" ON "ga4_landing_pages_daily"("date");

-- CreateTable: exchange_rates
CREATE TABLE "exchange_rates" (
    "id" TEXT NOT NULL,
    "fromCurrency" TEXT NOT NULL,
    "toCurrency" TEXT NOT NULL,
    "rateMicros" BIGINT NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exchange_rates_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_exchange_rates_pos" CHECK ("rateMicros" > 0)
);

CREATE UNIQUE INDEX "exchange_rates_fromCurrency_toCurrency_key" ON "exchange_rates"("fromCurrency", "toCurrency");

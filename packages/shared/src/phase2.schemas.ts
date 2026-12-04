import { z } from 'zod';
import {
  ConnectionStatusSchema,
  CurrencyCodeSchema,
  DbModeSchema,
  DraftKindSchema,
  IsoDateSchema,
  MarketingProviderSchema,
  MicrosStringSchema,
  PlatformSchema,
} from './schemas';
import { DraftSummarySchema } from './write.schemas';

// ─── 1. Website GA4 Funnel Schemas (docs/API.md §7.2) ───

export const FunnelStepNameSchema = z.enum([
  'VISIT',
  'VIEW_PRODUCT',
  'ADD_TO_CART',
  'CHECKOUT',
  'PURCHASE',
]);
export type FunnelStepName = z.infer<typeof FunnelStepNameSchema>;

export const FunnelQuerySchema = z.object({
  from: IsoDateSchema,
  to: IsoDateSchema,
  source: z.string().min(1).max(120).optional(),
  device: z.string().min(1).max(60).optional(),
  landingPage: z.string().min(1).max(300).optional(),
});
export type FunnelQuery = z.infer<typeof FunnelQuerySchema>;

export const FunnelStepInputRowSchema = z.object({
  date: IsoDateSchema,
  step: FunnelStepNameSchema,
  source: z.string().min(1).max(120),
  device: z.string().min(1).max(60),
  landingPage: z.string().min(1).max(300),
  count: z.number().int().min(0),
});
export type FunnelStepInputRow = z.infer<typeof FunnelStepInputRowSchema>;

export const IngestFunnelStepsRequestSchema = z.object({
  rows: z.array(FunnelStepInputRowSchema).min(1).max(5000),
});
export type IngestFunnelStepsRequest = z.infer<typeof IngestFunnelStepsRequestSchema>;

export const SyncGa4FunnelRequestSchema = z.object({
  propertyId: z.string().min(1).max(64).optional(),
  from: IsoDateSchema,
  to: IsoDateSchema,
});
export type SyncGa4FunnelRequest = z.infer<typeof SyncGa4FunnelRequestSchema>;

export const FunnelStepSummarySchema = z.object({
  step: FunnelStepNameSchema,
  stepOrder: z.number().int(),
  count: z.number().int(),
  conversionRateFromPrevious: z.number().nullable(),
  dropOffRateFromPrevious: z.number().nullable(),
  conversionRateFromTop: z.number().nullable(),
});
export type FunnelStepSummary = z.infer<typeof FunnelStepSummarySchema>;

export const FunnelSourceBreakdownSchema = z.object({
  source: z.string(),
  visits: z.number().int(),
  purchases: z.number().int(),
  overallConversionRate: z.number().nullable(),
});
export type FunnelSourceBreakdown = z.infer<typeof FunnelSourceBreakdownSchema>;

export const FunnelResponseSchema = z.object({
  from: IsoDateSchema,
  to: IsoDateSchema,
  filters: z.object({
    source: z.string().nullable(),
    device: z.string().nullable(),
    landingPage: z.string().nullable(),
  }),
  steps: z.array(FunnelStepSummarySchema),
  overallConversionRate: z.number().nullable(),
  bySource: z.array(FunnelSourceBreakdownSchema),
});
export type FunnelResponse = z.infer<typeof FunnelResponseSchema>;

export const IngestOrSyncCountResponseSchema = z.object({
  source: z.enum(['DIRECT_INGEST', 'GA4_DATA_API', 'GSC_API', 'DEMO_GENERATOR']),
  rowsUpserted: z.number().int(),
});
export type IngestOrSyncCountResponse = z.infer<typeof IngestOrSyncCountResponseSchema>;

// ─── 2. Search Console SEO vs. Paid Overlap Schemas (docs/API.md §7.2) ───

export const SeoOpportunityTagSchema = z.enum([
  'CANNIBALIZATION_RISK',
  'ORGANIC_GAP',
  'BALANCED',
  'LOW_VOLUME',
]);
export type SeoOpportunityTag = z.infer<typeof SeoOpportunityTagSchema>;

export const SeoKeywordsQuerySchema = z.object({
  from: IsoDateSchema,
  to: IsoDateSchema,
  q: z.string().min(1).max(200).optional(),
  page: z.string().min(1).max(300).optional(),
  paidOverlapOnly: z
    .union([z.boolean(), z.string()])
    .transform((v) => v === true || v === 'true')
    .default(false),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().optional(),
});
export type SeoKeywordsQuery = z.infer<typeof SeoKeywordsQuerySchema>;

export const SeoKeywordInputRowSchema = z.object({
  date: IsoDateSchema,
  query: z.string().min(1).max(300),
  page: z.string().min(1).max(500),
  clicks: z.number().int().min(0),
  impressions: z.number().int().min(0),
  position: z.number().min(1).max(1000),
});
export type SeoKeywordInputRow = z.infer<typeof SeoKeywordInputRowSchema>;

export const IngestSeoKeywordsRequestSchema = z.object({
  rows: z.array(SeoKeywordInputRowSchema).min(1).max(5000),
});
export type IngestSeoKeywordsRequest = z.infer<typeof IngestSeoKeywordsRequestSchema>;

export const SyncGscRequestSchema = z.object({
  siteUrl: z.string().min(1).max(300).optional(),
  from: IsoDateSchema,
  to: IsoDateSchema,
});
export type SyncGscRequest = z.infer<typeof SyncGscRequestSchema>;

export const SeoKeywordItemSchema = z.object({
  query: z.string(),
  page: z.string(),
  clicks: z.number().int(),
  impressions: z.number().int(),
  ctr: z.number(),
  avgPosition: z.number(),
  isPaidKeyword: z.boolean(),
  paidCampaignNames: z.array(z.string()),
  paidCostMicros: MicrosStringSchema,
  opportunityTag: SeoOpportunityTagSchema,
});
export type SeoKeywordItem = z.infer<typeof SeoKeywordItemSchema>;

export const SeoKeywordsResponseSchema = z.object({
  from: IsoDateSchema,
  to: IsoDateSchema,
  summary: z.object({
    totalClicks: z.number().int(),
    totalImpressions: z.number().int(),
    avgCtr: z.number(),
    avgPosition: z.number().nullable(),
    paidOverlapQueries: z.number().int(),
    organicGapQueries: z.number().int(),
  }),
  data: z.array(SeoKeywordItemSchema),
  nextCursor: z.string().nullable(),
});
export type SeoKeywordsResponse = z.infer<typeof SeoKeywordsResponseSchema>;

// ─── 3. AI / Deterministic Recommendations Schemas (docs/API.md §7.3) ───

export const RecommendationCategorySchema = z.enum([
  'BUDGET_REALLOCATION',
  'NEGATIVE_KEYWORD_WASTE',
  'CREATIVE_FATIGUE_PAUSE',
  'SEO_CANNIBALIZATION',
  'FUNNEL_DROP_OFF',
]);
export type RecommendationCategory = z.infer<typeof RecommendationCategorySchema>;

export const RecommendationPrioritySchema = z.enum(['HIGH', 'MEDIUM', 'LOW']);
export type RecommendationPriority = z.infer<typeof RecommendationPrioritySchema>;

export const RecommendationsQuerySchema = z.object({
  from: IsoDateSchema.optional(),
  to: IsoDateSchema.optional(),
  platform: PlatformSchema.optional(),
  accountId: z.string().uuid().optional(),
  category: RecommendationCategorySchema.optional(),
});
export type RecommendationsQuery = z.infer<typeof RecommendationsQuerySchema>;

export const RecommendationItemSchema = z.object({
  id: z.string().min(1),
  category: RecommendationCategorySchema,
  priority: RecommendationPrioritySchema,
  platform: PlatformSchema.nullable(),
  accountId: z.string().uuid().nullable(),
  targetEntityType: z.string(),
  targetEntityId: z.string(),
  title: z.string(),
  rationale: z.string(),
  expectedImpact: z.string(),
  metrics: z.record(z.unknown()),
  suggestedDraftKind: DraftKindSchema.nullable(),
  suggestedPayload: z.record(z.unknown()).nullable(),
});
export type RecommendationItem = z.infer<typeof RecommendationItemSchema>;

export const RecommendationsResponseSchema = z.object({
  from: IsoDateSchema,
  to: IsoDateSchema,
  generatedAt: z.string(),
  engine: z.literal('DETERMINISTIC_RULES_V1'),
  data: z.array(RecommendationItemSchema),
});
export type RecommendationsResponse = z.infer<typeof RecommendationsResponseSchema>;

export const CreateDraftFromRecommendationResponseSchema = z.object({
  recommendationId: z.string(),
  draft: DraftSummarySchema,
});
export type CreateDraftFromRecommendationResponse = z.infer<
  typeof CreateDraftFromRecommendationResponseSchema
>;

// ─── 4. Full GA4 Traffic & Landing Pages Schemas (Phase 3) ───

export const SyncGa4FullRequestSchema = z.object({
  propertyId: z.string().min(1).max(64).optional(),
  from: IsoDateSchema,
  to: IsoDateSchema,
});
export type SyncGa4FullRequest = z.infer<typeof SyncGa4FullRequestSchema>;

export const SyncGa4FullResponseSchema = z.object({
  source: z.enum(['GA4_DATA_API', 'DEMO_GENERATOR']),
  propertyId: z.string(),
  trafficRowsUpserted: z.number().int(),
  landingPageRowsUpserted: z.number().int(),
  funnelRowsUpserted: z.number().int(),
});
export type SyncGa4FullResponse = z.infer<typeof SyncGa4FullResponseSchema>;

export const Ga4TrafficInputRowSchema = z.object({
  propertyId: z.string().min(1).max(64),
  date: IsoDateSchema,
  sessionSource: z.string().min(1).max(200),
  sessionMedium: z.string().min(1).max(200),
  sessionCampaignName: z.string().min(1).max(300),
  defaultChannelGroup: z.string().min(1).max(120),
  deviceCategory: z.string().min(1).max(60),
  sessions: z.number().int().min(0),
  totalUsers: z.number().int().min(0),
  newUsers: z.number().int().min(0),
  engagedSessions: z.number().int().min(0),
  bounceRate: z.number().min(0).max(1),
  avgSessionDurationSec: z.number().min(0),
  eventCount: z.number().int().min(0),
  conversions: z.number().min(0),
  purchaseRevenueMicros: MicrosStringSchema,
  currency: CurrencyCodeSchema.default('USD'),
});
export type Ga4TrafficInputRow = z.infer<typeof Ga4TrafficInputRowSchema>;

export const Ga4LandingPageInputRowSchema = z.object({
  propertyId: z.string().min(1).max(64),
  date: IsoDateSchema,
  landingPage: z.string().min(1).max(500),
  sessionSourceMedium: z.string().min(1).max(250),
  deviceCategory: z.string().min(1).max(60),
  sessions: z.number().int().min(0),
  totalUsers: z.number().int().min(0),
  engagedSessions: z.number().int().min(0),
  bounceRate: z.number().min(0).max(1),
  avgSessionDurationSec: z.number().min(0),
  conversions: z.number().min(0),
  purchaseRevenueMicros: MicrosStringSchema,
  currency: CurrencyCodeSchema.default('USD'),
});
export type Ga4LandingPageInputRow = z.infer<typeof Ga4LandingPageInputRowSchema>;

export const Ga4OverviewQuerySchema = z.object({
  from: IsoDateSchema,
  to: IsoDateSchema,
  channelGroup: z.string().min(1).max(120).optional(),
  device: z.string().min(1).max(60).optional(),
  compareTo: z.enum(['none', 'previous']).default('previous'),
});
export type Ga4OverviewQuery = z.infer<typeof Ga4OverviewQuerySchema>;

export const Ga4OverviewTotalsSchema = z.object({
  sessions: z.number().int(),
  totalUsers: z.number().int(),
  newUsers: z.number().int(),
  engagedSessions: z.number().int(),
  engagementRate: z.number(),
  bounceRate: z.number(),
  avgSessionDurationSec: z.number(),
  eventCount: z.number().int(),
  conversions: z.number(),
  purchaseRevenueMicros: MicrosStringSchema,
});
export type Ga4OverviewTotals = z.infer<typeof Ga4OverviewTotalsSchema>;

export const Ga4OverviewResponseSchema = z.object({
  from: IsoDateSchema,
  to: IsoDateSchema,
  compareTo: z.object({ from: IsoDateSchema, to: IsoDateSchema }).optional(),
  currency: CurrencyCodeSchema,
  totals: Ga4OverviewTotalsSchema,
  deltaPct: z
    .object({
      sessions: z.number().nullable(),
      totalUsers: z.number().nullable(),
      engagementRate: z.number().nullable(),
      conversions: z.number().nullable(),
      purchaseRevenueMicros: z.number().nullable(),
    })
    .optional(),
  timeseries: z.array(
    z.object({
      date: IsoDateSchema,
      sessions: z.number().int(),
      totalUsers: z.number().int(),
      engagedSessions: z.number().int(),
      conversions: z.number(),
      purchaseRevenueMicros: MicrosStringSchema,
    }),
  ),
  byChannelGroup: z.array(
    z.object({
      channelGroup: z.string(),
      sessions: z.number().int(),
      totalUsers: z.number().int(),
      engagedSessions: z.number().int(),
      engagementRate: z.number(),
      bounceRate: z.number(),
      conversions: z.number(),
      purchaseRevenueMicros: MicrosStringSchema,
    }),
  ),
  bySourceMedium: z.array(
    z.object({
      source: z.string(),
      medium: z.string(),
      campaign: z.string(),
      channelGroup: z.string(),
      sessions: z.number().int(),
      totalUsers: z.number().int(),
      newUsers: z.number().int(),
      engagementRate: z.number(),
      bounceRate: z.number(),
      avgSessionDurationSec: z.number(),
      conversions: z.number(),
      purchaseRevenueMicros: MicrosStringSchema,
    }),
  ),
  byDevice: z.array(
    z.object({
      deviceCategory: z.string(),
      sessions: z.number().int(),
      totalUsers: z.number().int(),
      engagementRate: z.number(),
      bounceRate: z.number(),
      conversions: z.number(),
      purchaseRevenueMicros: MicrosStringSchema,
    }),
  ),
});
export type Ga4OverviewResponse = z.infer<typeof Ga4OverviewResponseSchema>;

export const Ga4LandingPagesQuerySchema = z.object({
  from: IsoDateSchema,
  to: IsoDateSchema,
  q: z.string().min(1).max(200).optional(),
  device: z.string().min(1).max(60).optional(),
  sourceMedium: z.string().min(1).max(250).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().optional(),
});
export type Ga4LandingPagesQuery = z.infer<typeof Ga4LandingPagesQuerySchema>;

export const Ga4LandingPageRowSchema = z.object({
  landingPage: z.string(),
  sessionSourceMedium: z.string(),
  sessions: z.number().int(),
  totalUsers: z.number().int(),
  engagedSessions: z.number().int(),
  engagementRate: z.number(),
  bounceRate: z.number(),
  avgSessionDurationSec: z.number(),
  conversions: z.number(),
  purchaseRevenueMicros: MicrosStringSchema,
});
export type Ga4LandingPageRow = z.infer<typeof Ga4LandingPageRowSchema>;

export const Ga4LandingPagesResponseSchema = z.object({
  from: IsoDateSchema,
  to: IsoDateSchema,
  currency: CurrencyCodeSchema,
  data: z.array(Ga4LandingPageRowSchema),
  nextCursor: z.string().nullable(),
});
export type Ga4LandingPagesResponse = z.infer<typeof Ga4LandingPagesResponseSchema>;

// ─── 5. Marketing Integrations (GA4 / GSC) & Exchange Rates Schemas (Phase 3) ───

export const MarketingIntegrationItemSchema = z.object({
  id: z.string().uuid(),
  provider: MarketingProviderSchema,
  label: z.string(),
  mode: DbModeSchema,
  status: ConnectionStatusSchema,
  externalPropertyId: z.string().nullable(),
  hasCredentials: z.boolean(),
  grantedScopes: z.array(z.string()).nullable(),
  lastCheckedAt: z.string().nullable(),
  lastSyncedAt: z.string().nullable(),
  lastError: z.string().nullable(),
  updatedAt: z.string(),
});
export type MarketingIntegrationItem = z.infer<typeof MarketingIntegrationItemSchema>;

export const MarketingIntegrationsListResponseSchema = z.object({
  data: z.array(MarketingIntegrationItemSchema),
});
export type MarketingIntegrationsListResponse = z.infer<
  typeof MarketingIntegrationsListResponseSchema
>;

export const MarketingOAuthCredentialsSchema = z.object({
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
  refreshToken: z.string().min(1),
});
export type MarketingOAuthCredentials = z.infer<typeof MarketingOAuthCredentialsSchema>;

export const UpsertMarketingIntegrationRequestSchema = z.object({
  label: z.string().min(1).max(120).optional(),
  mode: DbModeSchema.optional(),
  externalPropertyId: z.string().min(1).max(300).optional(),
  credentials: MarketingOAuthCredentialsSchema.optional(),
});
export type UpsertMarketingIntegrationRequest = z.infer<
  typeof UpsertMarketingIntegrationRequestSchema
>;

export const MarketingConnectionDiagnosticSchema = z.object({
  provider: MarketingProviderSchema,
  ok: z.boolean(),
  mode: DbModeSchema,
  status: ConnectionStatusSchema,
  externalPropertyId: z.string().nullable(),
  grantedScopes: z.array(z.string()),
  tokenExpiresAt: z.string().nullable(),
  checkedAt: z.string(),
  lastError: z.string().nullable(),
  whatToFix: z.array(z.string()),
});
export type MarketingConnectionDiagnostic = z.infer<typeof MarketingConnectionDiagnosticSchema>;

export const ExchangeRateItemSchema = z.object({
  id: z.string().uuid(),
  fromCurrency: CurrencyCodeSchema,
  toCurrency: CurrencyCodeSchema,
  rateMicros: z.string().regex(/^[1-9]\d*$/, 'Rate micros must be a positive integer string'),
  updatedAt: z.string(),
});
export type ExchangeRateItem = z.infer<typeof ExchangeRateItemSchema>;

export const ExchangeRatesListResponseSchema = z.object({
  workspaceCurrency: CurrencyCodeSchema,
  data: z.array(ExchangeRateItemSchema),
});
export type ExchangeRatesListResponse = z.infer<typeof ExchangeRatesListResponseSchema>;

export const UpsertExchangeRateRequestSchema = z.object({
  fromCurrency: CurrencyCodeSchema,
  toCurrency: CurrencyCodeSchema,
  rateMicros: z.string().regex(/^[1-9]\d*$/, 'Rate micros must be a positive integer string'),
});
export type UpsertExchangeRateRequest = z.infer<typeof UpsertExchangeRateRequestSchema>;

import { z } from 'zod';
import {
  DraftKindSchema,
  IsoDateSchema,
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

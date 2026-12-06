import { z } from 'zod';
import {
  CurrencyCodeSchema,
  DecimalStringSchema,
  EntityStatusSchema,
  EntityTypeSchema,
  IsoDateSchema,
  MicrosStringSchema,
  PlatformSchema,
  SignedMicrosStringSchema,
} from './schemas';

// ─── Common Analytics Queries ───

export const BaseAnalyticsFilterSchema = z.object({
  from: IsoDateSchema.optional(),
  to: IsoDateSchema.optional(),
  platform: PlatformSchema.optional(),
  accountId: z.string().uuid().optional(),
  campaignId: z.string().uuid().optional(),
  adGroupId: z.string().uuid().optional(),
  compareTo: z.enum(['none', 'previous']).default('previous'),
});
export type BaseAnalyticsFilter = z.infer<typeof BaseAnalyticsFilterSchema>;

export const TimeseriesQuerySchema = BaseAnalyticsFilterSchema.extend({
  entityType: EntityTypeSchema.optional(),
  entityId: z.string().uuid().optional(),
  groupBy: z.enum(['none', 'platform']).default('none'),
});
export type TimeseriesQuery = z.infer<typeof TimeseriesQuerySchema>;

export const CampaignTableLevelSchema = z.enum(['campaign', 'ad_group', 'ad', 'keyword']);
export type CampaignTableLevel = z.infer<typeof CampaignTableLevelSchema>;

export const CampaignsAnalyticsQuerySchema = BaseAnalyticsFilterSchema.extend({
  level: CampaignTableLevelSchema.default('campaign'),
  status: EntityStatusSchema.optional(),
  parentId: z.string().uuid().optional(),
  q: z.string().optional(),
  sort: z
    .enum([
      'costMicros',
      'clicks',
      'impressions',
      'conversions',
      'roas',
      'ctr',
      'cpcMicros',
      'cpmMicros',
      'cpaMicros',
      'trueRoas',
      'truePoas',
      'impressionShare',
      'frequency',
      'qualityScore',
    ])
    .default('costMicros'),
  order: z.enum(['asc', 'desc']).default('desc'),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().optional(),
});
export type CampaignsAnalyticsQuery = z.infer<typeof CampaignsAnalyticsQuerySchema>;

export const BreakdownQueryTypeSchema = z.enum([
  'device',
  'placement',
  'age_gender',
  'country',
  'region',
  'hour_of_day',
  'day_of_week',
  'hour_x_day',
  'network',
]);
export type BreakdownQueryType = z.infer<typeof BreakdownQueryTypeSchema>;

export const BreakdownAnalyticsQuerySchema = BaseAnalyticsFilterSchema.extend({
  type: BreakdownQueryTypeSchema,
  metric: z.enum(['costMicros', 'clicks', 'conversions', 'roas']).default('costMicros'),
});
export type BreakdownAnalyticsQuery = z.infer<typeof BreakdownAnalyticsQuerySchema>;

const QueryBoolSchema = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .transform((v) => v === true || v === 'true' || v === '1');

export const SearchTermsAnalyticsQuerySchema = BaseAnalyticsFilterSchema.extend({
  wasteOnly: QueryBoolSchema.optional().default(false),
  minCostMicros: MicrosStringSchema.default('5000000'),
  q: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().optional(),
});
export type SearchTermsAnalyticsQuery = z.infer<typeof SearchTermsAnalyticsQuerySchema>;

export const CreativesAnalyticsQuerySchema = BaseAnalyticsFilterSchema.extend({
  type: z
    .enum([
      'RSA',
      'PMAX_ASSET_GROUP',
      'IMAGE',
      'VIDEO',
      'CAROUSEL',
      'YOUTUBE_VIDEO',
      'SHOPPING_PRODUCT',
      'DYNAMIC_CATALOG',
      'RESPONSIVE_DISPLAY',
    ])
    .optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().optional(),
});
export type CreativesAnalyticsQuery = z.infer<typeof CreativesAnalyticsQuerySchema>;

export const CreativeFatigueQuerySchema = BaseAnalyticsFilterSchema.extend({
  minSeverity: z.enum(['INFO', 'WARNING', 'CRITICAL']).optional(),
});
export type CreativeFatigueQuery = z.infer<typeof CreativeFatigueQuerySchema>;

export const BudgetShiftSchema = z.object({
  from: z.object({
    platform: PlatformSchema.optional(),
    campaignId: z.string().uuid().optional(),
  }),
  to: z.object({
    platform: PlatformSchema.optional(),
    campaignId: z.string().uuid().optional(),
  }),
  percent: z.number().min(1).max(100),
});

export const BudgetSimulatorRequestSchema = z.object({
  period: z.object({
    from: IsoDateSchema,
    to: IsoDateSchema,
  }),
  shifts: z.array(BudgetShiftSchema).min(1),
});
export type BudgetSimulatorRequest = z.infer<typeof BudgetSimulatorRequestSchema>;

export const AttributionModelSchema = z.enum([
  'FIRST_TOUCH',
  'LAST_TOUCH',
  'LINEAR',
  'TIME_DECAY',
]);
export type AttributionModel = z.infer<typeof AttributionModelSchema>;

export const AttributionQuerySchema = BaseAnalyticsFilterSchema.extend({
  model: AttributionModelSchema.default('LINEAR'),
});
export type AttributionQuery = z.infer<typeof AttributionQuerySchema>;

// ─── Analytics Response Schemas ───

export const UnitEconomicsSummarySchema = z.object({
  validOrders: z.number().int(),
  cancelledOrders: z.number().int(),
  refundedOrders: z.number().int(),
  cancellationRatePct: z.number(),
  grossRevenueMicros: MicrosStringSchema,
  discountMicros: MicrosStringSchema,
  shippingChargedMicros: MicrosStringSchema,
  refundedMicros: MicrosStringSchema,
  netRevenueMicros: MicrosStringSchema,
  cogsMicros: MicrosStringSchema,
  shippingCostMicros: MicrosStringSchema,
  paymentFeeMicros: MicrosStringSchema,
  grossProfitMicros: SignedMicrosStringSchema,
  adSpendMicros: MicrosStringSchema,
  netProfitMicros: SignedMicrosStringSchema,
  aovMicros: MicrosStringSchema,
  grossMarginPct: z.number(),
  netMarginPct: z.number(),
  mer: z.number(),
  poas: z.number(),
  newCustomers: z.number().int(),
  ncacMicros: MicrosStringSchema,
  hasEstimatedCogs: z.boolean(),
});
export type UnitEconomicsSummary = z.infer<typeof UnitEconomicsSummarySchema>;

export const OverviewTotalsSchema = z.object({
  costMicros: MicrosStringSchema,
  impressions: z.number().int(),
  clicks: z.number().int(),
  ctr: z.number(),
  cpcMicros: MicrosStringSchema,
  cpmMicros: MicrosStringSchema,
  conversions: DecimalStringSchema,
  conversionValueMicros: MicrosStringSchema,
  roas: z.number(),
  cpaMicros: MicrosStringSchema,
});

export const OverviewResponseSchema = z.object({
  period: z.object({ from: IsoDateSchema, to: IsoDateSchema }),
  compareTo: z.object({ from: IsoDateSchema, to: IsoDateSchema }).optional(),
  currency: CurrencyCodeSchema,
  totals: OverviewTotalsSchema,
  unitEconomics: UnitEconomicsSummarySchema,
  deltaPct: z
    .object({
      costMicros: z.number().nullable(),
      clicks: z.number().nullable(),
      conversions: z.number().nullable(),
      roas: z.number().nullable(),
    })
    .optional(),
  byPlatform: z.array(
    z.object({
      platform: PlatformSchema,
      costMicros: MicrosStringSchema,
      impressions: z.number().int(),
      clicks: z.number().int(),
      ctr: z.number(),
      cpcMicros: MicrosStringSchema,
      cpmMicros: MicrosStringSchema,
      conversions: DecimalStringSchema,
      conversionValueMicros: MicrosStringSchema,
      roas: z.number(),
      cpaMicros: MicrosStringSchema,
    }),
  ),
  sparklines: z.object({
    costMicros: z.array(z.object({ date: IsoDateSchema, value: MicrosStringSchema })),
    conversions: z.array(z.object({ date: IsoDateSchema, value: DecimalStringSchema })),
  }),
  pacing: z.object({
    monthBudgetMicros: MicrosStringSchema,
    spentMicros: MicrosStringSchema,
    expectedMicros: MicrosStringSchema,
    status: z.enum(['UNDER', 'ON_TRACK', 'OVER']),
  }),
  topCampaigns: z.array(
    z.object({
      campaignId: z.string().uuid(),
      name: z.string(),
      platform: PlatformSchema,
      roas: z.number(),
    }),
  ),
  bottomCampaigns: z.array(
    z.object({
      campaignId: z.string().uuid(),
      name: z.string(),
      platform: PlatformSchema,
      roas: z.number(),
    }),
  ),
  alerts: z.object({
    open: z.number().int(),
    critical: z.number().int(),
  }),
});
export type OverviewResponse = z.infer<typeof OverviewResponseSchema>;

export const TimeseriesPointSchema = z.object({
  date: IsoDateSchema,
  platform: PlatformSchema.nullable(),
  costMicros: MicrosStringSchema,
  impressions: z.number().int(),
  clicks: z.number().int(),
  ctr: z.number(),
  cpcMicros: MicrosStringSchema,
  cpmMicros: MicrosStringSchema,
  conversions: DecimalStringSchema,
  conversionValueMicros: MicrosStringSchema,
  roas: z.number(),
  cpaMicros: MicrosStringSchema.nullable(),
  reach: z.number().int().nullable(),
  frequency: z.number().nullable(),
  impressionShare: z.number().nullable(),
  lostIsBudget: z.number().nullable(),
  lostIsRank: z.number().nullable(),
});

export const AnnotationItemSchema = z.object({
  id: z.string().uuid(),
  date: IsoDateSchema,
  text: z.string(),
  platform: PlatformSchema.nullable(),
});
export type AnnotationItem = z.infer<typeof AnnotationItemSchema>;

export const TimeseriesResponseSchema = z.object({
  period: z.object({ from: IsoDateSchema, to: IsoDateSchema }),
  currency: CurrencyCodeSchema,
  series: z.array(TimeseriesPointSchema),
  previousSeries: z.array(TimeseriesPointSchema),
  annotations: z.array(AnnotationItemSchema),
});
export type TimeseriesResponse = z.infer<typeof TimeseriesResponseSchema>;

export const SampleConfidenceSchema = z.enum(['INSUFFICIENT', 'LOW', 'MEDIUM', 'HIGH']);
export type SampleConfidence = z.infer<typeof SampleConfidenceSchema>;

export const TruePerformanceMetricsSchema = z.object({
  validOrders: z.number().int(),
  trueRevenueMicros: MicrosStringSchema,
  trueGrossProfitMicros: SignedMicrosStringSchema,
  trueRoas: z.number(),
  truePoas: z.number(),
  trueCpaMicros: MicrosStringSchema,
  breakEvenRoas: z.number().nullable(),
  breakEvenCpaMicros: MicrosStringSchema,
  platformOverClaimPct: z.number().nullable(),
  sampleConfidence: SampleConfidenceSchema,
});
export type TruePerformanceMetrics = z.infer<typeof TruePerformanceMetricsSchema>;

export const AdPerformanceEntityParamsSchema = z.object({
  type: z.enum(['AD', 'AD_GROUP']),
  id: z.string().uuid(),
});
export type AdPerformanceEntityParams = z.infer<typeof AdPerformanceEntityParamsSchema>;

export const AdPerformanceMetricsSchema = TimeseriesPointSchema.pick({
  costMicros: true,
  impressions: true,
  clicks: true,
  conversions: true,
  conversionValueMicros: true,
  cpaMicros: true,
}).extend({
  ctr: z.number().nullable(),
  cpcMicros: MicrosStringSchema.nullable(),
  cpmMicros: MicrosStringSchema.nullable(),
  roas: z.number().nullable(),
});
export type AdPerformanceMetrics = z.infer<typeof AdPerformanceMetricsSchema>;

export const AdPerformanceResponseSchema = TimeseriesResponseSchema.extend({
  entity: AdPerformanceEntityParamsSchema.extend({
    name: z.string(),
    externalId: z.string(),
    platform: PlatformSchema,
    status: EntityStatusSchema,
    accountId: z.string().uuid(),
    accountName: z.string(),
    campaignId: z.string().uuid(),
    campaignName: z.string(),
    adGroup: z.object({ id: z.string().uuid(), name: z.string() }).nullable(),
  }),
  totals: AdPerformanceMetricsSchema.nullable(),
  previousTotals: AdPerformanceMetricsSchema.nullable(),
});
export type AdPerformanceResponse = z.infer<typeof AdPerformanceResponseSchema>;

export const CampaignTableRowSchema = z.object({
  id: z.string().uuid(),
  externalId: z.string(),
  platform: PlatformSchema,
  accountId: z.string().uuid(),
  parentId: z.string().uuid().nullable(),
  name: z.string(),
  status: EntityStatusSchema,
  level: CampaignTableLevelSchema,
  currency: CurrencyCodeSchema,
  dailyBudgetMicros: MicrosStringSchema.nullable(),
  bidAmountMicros: MicrosStringSchema.nullable().optional(),
  objective: z.string().nullable().optional(),
  channelType: z.string().nullable().optional(),
  biddingStrategy: z.string().nullable().optional(),
  learningStatus: z.string().nullable().optional(),
  creativeId: z.string().uuid().nullable().optional(),
  disapprovalReason: z.string().nullable().optional(),
  matchType: z.string().nullable().optional(),
  avgCpcMicros: MicrosStringSchema.nullable().optional(),
  quality: z.record(z.unknown()).nullable().optional(),
  hasMetrics: z.boolean().optional(),
  metrics: z.object({
    costMicros: MicrosStringSchema,
    impressions: z.number().int(),
    clicks: z.number().int(),
    ctr: z.number(),
    cpcMicros: MicrosStringSchema,
    cpmMicros: MicrosStringSchema,
    conversions: DecimalStringSchema,
    conversionValueMicros: MicrosStringSchema,
    roas: z.number(),
    cpaMicros: MicrosStringSchema.nullable(),
    impressionShare: z.number().nullable().optional(),
    lostIsBudget: z.number().nullable().optional(),
    lostIsRank: z.number().nullable().optional(),
    reach: z.number().int().nullable().optional(),
    frequency: z.number().nullable().optional(),
    videoViews3s: z.number().int().nullable().optional(),
    thruPlays: z.number().int().nullable().optional(),
    videoP25: z.number().int().nullable().optional(),
    videoP50: z.number().int().nullable().optional(),
    videoP75: z.number().int().nullable().optional(),
    videoP100: z.number().int().nullable().optional(),
  }),
  trueMetrics: TruePerformanceMetricsSchema.optional(),
  deltaPct: z
    .object({
      costMicros: z.number().nullable(),
      roas: z.number().nullable(),
    })
    .optional(),
});
export type CampaignTableRow = z.infer<typeof CampaignTableRowSchema>;

export const CampaignsAnalyticsResponseSchema = z.object({
  data: z.array(CampaignTableRowSchema),
  nextCursor: z.string().nullable(),
});
export type CampaignsAnalyticsResponse = z.infer<typeof CampaignsAnalyticsResponseSchema>;

export const BreakdownResponseSchema = z.object({
  type: BreakdownQueryTypeSchema,
  metric: z.enum(['costMicros', 'clicks', 'conversions', 'roas']),
  currency: CurrencyCodeSchema,
  rows: z.array(
    z.object({
      value: z.string(),
      costMicros: MicrosStringSchema,
      impressions: z.number().int(),
      clicks: z.number().int(),
      ctr: z.number(),
      cpcMicros: MicrosStringSchema,
      cpmMicros: MicrosStringSchema,
      conversions: DecimalStringSchema.nullable(),
      conversionValueMicros: MicrosStringSchema.nullable(),
      roas: z.number().nullable(),
    }),
  ),
});
export type BreakdownResponse = z.infer<typeof BreakdownResponseSchema>;

export const SearchTermsResponseSchema = z.object({
  currency: CurrencyCodeSchema,
  data: z.array(
    z.object({
      term: z.string(),
      campaignId: z.string().uuid(),
      adGroupId: z.string().uuid(),
      matchType: z.string(),
      costMicros: MicrosStringSchema,
      impressions: z.number().int(),
      clicks: z.number().int(),
      conversions: DecimalStringSchema,
      conversionValueMicros: MicrosStringSchema,
      ctr: z.number(),
      cpcMicros: MicrosStringSchema,
      cpmMicros: MicrosStringSchema,
      cpaMicros: MicrosStringSchema,
      roas: z.number(),
      isWaste: z.boolean(),
      suggestedNegative: z
        .object({
          text: z.string(),
          matchType: z.enum(['EXACT', 'PHRASE', 'BROAD']),
        })
        .nullable(),
    }),
  ),
  summary: z.object({
    wastedCostMicros: MicrosStringSchema,
    wasteSharePct: z.number(),
  }),
  nextCursor: z.string().nullable(),
});
export type SearchTermsResponse = z.infer<typeof SearchTermsResponseSchema>;

export const QualityScoreResponseSchema = z.object({
  spendWeightedQualityScore: z.number(),
  distribution: z.array(
    z.object({
      score: z.number().int(),
      keywordCount: z.number().int(),
      costMicros: MicrosStringSchema,
    }),
  ),
  componentBreakdown: z.object({
    expectedCtr: z.record(z.number().int()),
    adRelevance: z.record(z.number().int()),
    landingPageExperience: z.record(z.number().int()),
  }),
  lowScoreKeywords: z.array(
    z.object({
      keywordId: z.string().uuid(),
      adGroupId: z.string().uuid(),
      campaignId: z.string().uuid(),
      text: z.string(),
      matchType: z.string(),
      qualityScore: z.number().int(),
      expectedCtr: z.string().nullable(),
      adRelevance: z.string().nullable(),
      landingPageExperience: z.string().nullable(),
      costMicros: MicrosStringSchema,
      conversions: DecimalStringSchema,
    }),
  ),
});
export type QualityScoreResponse = z.infer<typeof QualityScoreResponseSchema>;

export const AuctionInsightsResponseSchema = z.object({
  data: z.array(
    z.object({
      competitorDomain: z.string(),
      impressionShare: z.number(),
      overlapRate: z.number(),
      outrankingShare: z.number(),
    }),
  ),
});
export type AuctionInsightsResponse = z.infer<typeof AuctionInsightsResponseSchema>;

export const CreativesAnalyticsResponseSchema = z.object({
  data: z.array(
    z.object({
      creativeId: z.string().uuid(),
      platform: PlatformSchema,
      type: z.string(),
      name: z.string(),
      headline: z.string().nullable(),
      callToAction: z.string().nullable(),
      thumbnailUrl: z.string().nullable(),
      adCount: z.number().int(),
      currency: CurrencyCodeSchema,
      metrics: z.object({
        costMicros: MicrosStringSchema,
        impressions: z.number().int(),
        clicks: z.number().int(),
        ctr: z.number(),
        cpcMicros: MicrosStringSchema,
        cpmMicros: MicrosStringSchema,
        conversions: DecimalStringSchema,
        conversionValueMicros: MicrosStringSchema,
        roas: z.number(),
        frequency: z.number().nullable(),
      }),
      videoFunnel: z
        .object({
          views3s: z.number().int(),
          hookRate: z.number(),
          thruPlays: z.number().int(),
          holdRate: z.number(),
          p25: z.number().int(),
          p50: z.number().int(),
          p75: z.number().int(),
          p100: z.number().int(),
        })
        .nullable(),
      assets: z.array(z.record(z.unknown())).nullable(),
    }),
  ),
  nextCursor: z.string().nullable(),
});
export type CreativesAnalyticsResponse = z.infer<typeof CreativesAnalyticsResponseSchema>;

export const CreativeFatigueItemSchema = z.object({
  creativeId: z.string().uuid(),
  adId: z.string().uuid(),
  name: z.string(),
  platform: PlatformSchema,
  severity: z.enum(['INFO', 'WARNING', 'CRITICAL']),
  windowDays: z.number().int(),
  frequency: z.object({ start: z.number(), end: z.number() }),
  ctr: z.object({ start: z.number(), end: z.number() }),
  estimatedWasteMicros: MicrosStringSchema,
  recommendation: z.string(),
});
export type CreativeFatigueItem = z.infer<typeof CreativeFatigueItemSchema>;

export const CreativeFatigueResponseSchema = z.object({
  currency: CurrencyCodeSchema,
  data: z.array(CreativeFatigueItemSchema),
});
export type CreativeFatigueResponse = z.infer<typeof CreativeFatigueResponseSchema>;

export const CrossChannelResponseSchema = z.object({
  period: z.object({ from: IsoDateSchema, to: IsoDateSchema }),
  currency: CurrencyCodeSchema,
  blended: z.object({
    revenueMicros: MicrosStringSchema,
    spendMicros: MicrosStringSchema,
    mer: z.number(),
    newCustomers: z.number().int(),
    ncacMicros: MicrosStringSchema,
  }),
  unitEconomics: UnitEconomicsSummarySchema,
  platformClaimed: z.object({
    conversions: DecimalStringSchema,
    actualOrders: z.number().int(),
    overClaimPct: z.number(),
  }),
  channelMix: z.array(
    z.object({
      platform: PlatformSchema,
      spendSharePct: z.number(),
      revenueSharePct: z.number(),
    }),
  ),
  marginal: z.array(
    z.object({
      campaignId: z.string().uuid(),
      name: z.string(),
      platform: PlatformSchema,
      averageRoas: z.number(),
      marginalRoas: z.number(),
      curveFit: z.object({ r2: z.number() }),
    }),
  ),
  discrepancies: z.array(
    z.object({
      date: IsoDateSchema,
      type: z.enum(['DOUBLE_CLAIM', 'TRACKING_BROKEN']),
      orders: z.number().int(),
      note: z.string(),
    }),
  ),
});
export type CrossChannelResponse = z.infer<typeof CrossChannelResponseSchema>;

export const BudgetSimulatorResponseSchema = z.object({
  currency: CurrencyCodeSchema,
  baseline: z.object({ spendMicros: MicrosStringSchema, revenueMicros: MicrosStringSchema }),
  scenario: z.object({ spendMicros: MicrosStringSchema, revenueMicros: MicrosStringSchema }),
  delta: z.object({ revenueMicros: MicrosStringSchema, revenuePct: z.number() }),
  assumptions: z.array(z.string()),
  confidence: z.enum(['LOW', 'MEDIUM', 'HIGH']),
});
export type BudgetSimulatorResponse = z.infer<typeof BudgetSimulatorResponseSchema>;

export const AttributionResponseSchema = z.object({
  model: AttributionModelSchema,
  currency: CurrencyCodeSchema,
  channels: z.array(
    z.object({
      channel: z.string(),
      platform: PlatformSchema.nullable(),
      attributedOrders: z.number(),
      attributedRevenueMicros: MicrosStringSchema,
      grossProfitMicros: SignedMicrosStringSchema,
      roas: z.number().nullable(),
      poas: z.number().nullable(),
      breakEvenRoas: z.number().nullable().optional(),
    }),
  ),
  topPaths: z.array(
    z.object({
      path: z.array(z.string()),
      orders: z.number().int(),
      revenueMicros: MicrosStringSchema,
    }),
  ),
});
export type AttributionResponse = z.infer<typeof AttributionResponseSchema>;

// ─── Alerts & Annotations Schemas (docs/API.md §6.1, §6.2, §6.5) ───

export const AlertSeveritySchema = z.enum(['INFO', 'WARNING', 'CRITICAL']);
export type AlertSeverityType = z.infer<typeof AlertSeveritySchema>;

export const AlertStatusSchema = z.enum(['OPEN', 'ACKNOWLEDGED', 'RESOLVED']);
export type AlertStatusType = z.infer<typeof AlertStatusSchema>;

export const AlertsQuerySchema = z.object({
  status: AlertStatusSchema.optional(),
  severity: AlertSeveritySchema.optional(),
  type: z.string().optional(),
  platform: PlatformSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().optional(),
});
export type AlertsQuery = z.infer<typeof AlertsQuerySchema>;

export const AlertItemSchema = z.object({
  id: z.string().uuid(),
  type: z.string(),
  severity: AlertSeveritySchema,
  status: AlertStatusSchema,
  platform: PlatformSchema.nullable(),
  entityType: EntityTypeSchema.nullable(),
  entityId: z.string().nullable(),
  title: z.string(),
  message: z.string(),
  data: z.record(z.unknown()).nullable(),
  detectedAt: z.string(),
  resolvedAt: z.string().nullable(),
});
export type AlertItem = z.infer<typeof AlertItemSchema>;

export const AlertsResponseSchema = z.object({
  data: z.array(AlertItemSchema),
  nextCursor: z.string().nullable(),
});
export type AlertsResponse = z.infer<typeof AlertsResponseSchema>;

export const UpdateAlertRequestSchema = z.object({
  status: z.enum(['ACKNOWLEDGED', 'RESOLVED']),
});
export type UpdateAlertRequest = z.infer<typeof UpdateAlertRequestSchema>;

export const AnnotationsQuerySchema = z.object({
  from: IsoDateSchema.optional(),
  to: IsoDateSchema.optional(),
  platform: PlatformSchema.optional(),
});
export type AnnotationsQuery = z.infer<typeof AnnotationsQuerySchema>;

export const CreateAnnotationRequestSchema = z.object({
  date: IsoDateSchema,
  text: z.string().min(1).max(280),
  platform: PlatformSchema.nullable().optional(),
});
export type CreateAnnotationRequest = z.infer<typeof CreateAnnotationRequestSchema>;

export const AnnotationsResponseSchema = z.object({
  data: z.array(AnnotationItemSchema),
});
export type AnnotationsResponse = z.infer<typeof AnnotationsResponseSchema>;

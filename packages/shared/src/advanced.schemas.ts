import { z } from 'zod';
import {
  CurrencyCodeSchema,
  EntityStatusSchema,
  IsoDateSchema,
  MicrosStringSchema,
  PlatformSchema,
} from './schemas';

// ─── Ad Schedule (Dayparting) ───

export const DayOfWeekEnumSchema = z.enum(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']);
export type DayOfWeekEnum = z.infer<typeof DayOfWeekEnumSchema>;

export const AdScheduleWindowSchema = z
  .object({
    dayOfWeek: DayOfWeekEnumSchema,
    startHour: z.number().int().min(0).max(23),
    endHour: z.number().int().min(1).max(24),
    bidModifier: z.number().min(0.1).max(10).optional(),
  })
  .refine((w) => w.endHour > w.startHour, {
    message: 'endHour must be strictly greater than startHour',
    path: ['endHour'],
  });
export type AdScheduleWindow = z.infer<typeof AdScheduleWindowSchema>;

export const UpdateScheduleRequestSchema = z.object({
  schedule: z.array(AdScheduleWindowSchema).max(50),
  reason: z.string().max(500).optional(),
});
export type UpdateScheduleRequest = z.infer<typeof UpdateScheduleRequestSchema>;

// ─── 1. Media Upload & Live Creative Publishing ───

export const MediaKindSchema = z.enum(['IMAGE', 'VIDEO']);
export type MediaKindType = z.infer<typeof MediaKindSchema>;

export const UploadMediaRequestSchema = z
  .object({
    accountId: z.string().uuid(),
    kind: MediaKindSchema,
    name: z.string().min(1).max(200),
    mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime']),
    contentBase64: z.string().min(1).optional(),
    sourceUrl: z.string().url().optional(),
  })
  .refine((d) => Boolean(d.contentBase64) || Boolean(d.sourceUrl), {
    message: 'Either contentBase64 or sourceUrl is required.',
    path: ['contentBase64'],
  });
export type UploadMediaRequest = z.infer<typeof UploadMediaRequestSchema>;

export const MediaAssetItemSchema = z.object({
  id: z.string().uuid(),
  accountId: z.string().uuid(),
  platform: PlatformSchema,
  externalId: z.string(),
  kind: MediaKindSchema,
  name: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number().int(),
  sha256: z.string(),
  url: z.string().nullable(),
  thumbnailUrl: z.string().nullable(),
  createdAt: z.string(),
});
export type MediaAssetItem = z.infer<typeof MediaAssetItemSchema>;

export const MediaAssetsListResponseSchema = z.object({
  data: z.array(MediaAssetItemSchema),
});
export type MediaAssetsListResponse = z.infer<typeof MediaAssetsListResponseSchema>;

export const PublishCreativeRequestSchema = z.object({
  pageId: z.string().optional(), // Meta Facebook Page ID when publishing live AdCreative
  mediaAssetId: z.string().uuid().optional(),
  productSetId: z.string().optional(), // Meta DPA product set ID for DYNAMIC_CATALOG creatives
});
export type PublishCreativeRequest = z.infer<typeof PublishCreativeRequestSchema>;

export const ConsentStatusEnumSchema = z.enum(['GRANTED', 'DENIED']);
export const ConsentConfigSchema = z.object({
  adUserData: ConsentStatusEnumSchema.default('GRANTED'),
  adPersonalization: ConsentStatusEnumSchema.default('GRANTED'),
});
export type ConsentConfig = z.infer<typeof ConsentConfigSchema>;

export const PublishCreativeResponseSchema = z.object({
  creativeId: z.string().uuid(),
  externalId: z.string(),
  platform: PlatformSchema,
});
export type PublishCreativeResponse = z.infer<typeof PublishCreativeResponseSchema>;

// ─── 2. Audiences (Custom / Customer Match & Lookalike) ───

export const AudienceKindSchema = z.enum(['CUSTOM_LIST', 'WEBSITE_REMARKETING', 'LOOKALIKE']);
export type AudienceKindType = z.infer<typeof AudienceKindSchema>;

export const WebsiteRemarketingRuleSchema = z.object({
  ruleType: z.literal('URL_CONTAINS'),
  urlSubstring: z.string().trim().min(1).max(1000),
});
export type WebsiteRemarketingRule = z.infer<typeof WebsiteRemarketingRuleSchema>;

export const CreateCustomAudienceRequestSchema = z.object({
  accountId: z.string().uuid(),
  name: z.string().min(1).max(160),
  kind: z.enum(['CUSTOM_LIST', 'WEBSITE_REMARKETING']).default('CUSTOM_LIST'),
  description: z.string().max(500).optional(),
  retentionDays: z.number().int().min(1).max(540).default(90),
  rule: WebsiteRemarketingRuleSchema.optional(),
});
export type CreateCustomAudienceRequest = z.infer<typeof CreateCustomAudienceRequestSchema>;

export const UploadAudienceMembersRequestSchema = z.object({
  emails: z.array(z.string().min(3)).max(10000).default([]),
  phones: z.array(z.string().min(5)).max(10000).default([]),
  consent: ConsentConfigSchema.optional(), // Google Consent Mode v2 / DMA compliance
});
export type UploadAudienceMembersRequest = z.infer<typeof UploadAudienceMembersRequestSchema>;

export const CreateLookalikeAudienceRequestSchema = z.object({
  accountId: z.string().uuid(),
  sourceAudienceId: z.string().uuid(),
  name: z.string().min(1).max(160),
  country: z.string().length(2),
  ratio: z.number().min(0.01).max(0.2).default(0.01),
});
export type CreateLookalikeAudienceRequest = z.infer<typeof CreateLookalikeAudienceRequestSchema>;

export const AudienceItemSchema = z.object({
  id: z.string().uuid(),
  accountId: z.string().uuid(),
  platform: PlatformSchema,
  externalId: z.string(),
  name: z.string(),
  kind: AudienceKindSchema,
  description: z.string().nullable(),
  sourceAudienceId: z.string().nullable(),
  lookalikeSpec: z.record(z.unknown()).nullable(),
  memberCount: z.number().int(),
  status: EntityStatusSchema,
  createdAt: z.string(),
});
export type AudienceItem = z.infer<typeof AudienceItemSchema>;

export const AudiencesListResponseSchema = z.object({
  data: z.array(AudienceItemSchema),
});
export type AudiencesListResponse = z.infer<typeof AudiencesListResponseSchema>;

// ─── 3. Pixels, Conversion Trackers & Server-Side CAPI / Enhanced Conversions ───

export const ConversionTrackerKindSchema = z.enum([
  'PIXEL',
  'CUSTOM_CONVERSION',
  'GOOGLE_CONVERSION_ACTION',
]);
export type ConversionTrackerKindType = z.infer<typeof ConversionTrackerKindSchema>;

export const CreateConversionTrackerRequestSchema = z.object({
  accountId: z.string().uuid(),
  name: z.string().min(1).max(160),
  kind: ConversionTrackerKindSchema,
  category: z.enum(['PURCHASE', 'LEAD', 'ADD_TO_CART', 'INITIATE_CHECKOUT', 'SIGNUP']).default('PURCHASE'),
  rule: z.record(z.unknown()).optional(),
});
export type CreateConversionTrackerRequest = z.infer<typeof CreateConversionTrackerRequestSchema>;

export const ConversionTrackerItemSchema = z.object({
  id: z.string().uuid(),
  accountId: z.string().uuid(),
  platform: PlatformSchema,
  externalId: z.string(),
  name: z.string(),
  kind: ConversionTrackerKindSchema,
  category: z.string().nullable(),
  config: z.record(z.unknown()).nullable(),
  status: EntityStatusSchema,
  createdAt: z.string(),
});
export type ConversionTrackerItem = z.infer<typeof ConversionTrackerItemSchema>;

export const ConversionTrackersListResponseSchema = z.object({
  data: z.array(ConversionTrackerItemSchema),
});
export type ConversionTrackersListResponse = z.infer<typeof ConversionTrackersListResponseSchema>;

export const ServerConversionEventItemSchema = z.object({
  eventId: z.string().min(1).max(128), // Deduplication key
  eventName: z.string().min(1).max(80), // e.g. "Purchase", "Lead"
  eventTime: z.string(), // ISO 8601 UTC
  valueMicros: MicrosStringSchema.default('0'),
  currency: CurrencyCodeSchema,
  orderId: z.string().optional(),
  gclid: z.string().optional(),
  fbclid: z.string().optional(),
  fbp: z.string().optional(), // Meta browser _fbp cookie value
  email: z.string().optional(),
  phone: z.string().optional(),
  clientIpAddress: z.string().max(64).optional(), // Meta CAPI website event match parameter
  clientUserAgent: z.string().max(512).optional(), // Meta CAPI website event match parameter
  eventSourceUrl: z.string().url().optional(),
  consent: ConsentConfigSchema.optional(), // Google Consent Mode v2 / DMA compliance
});
export type ServerConversionEventItem = z.infer<typeof ServerConversionEventItemSchema>;

export const SendConversionEventsRequestSchema = z.object({
  trackerId: z.string().uuid(),
  events: z.array(ServerConversionEventItemSchema).min(1).max(500),
});
export type SendConversionEventsRequest = z.infer<typeof SendConversionEventsRequestSchema>;

export const SendConversionEventsResponseSchema = z.object({
  sent: z.number().int(),
  deduplicatedSkipped: z.number().int(),
  failures: z.array(z.object({ index: z.number().int().nonnegative(), message: z.string() })).optional(),
});
export type SendConversionEventsResponse = z.infer<typeof SendConversionEventsResponseSchema>;

// ─── 4. Targeting Autocomplete & Keyword Planner Forecasts ───

export const TargetingSearchQuerySchema = z.object({
  accountId: z.string().uuid(),
  q: z.string().min(1).max(100),
  type: z.enum(['INTEREST', 'BEHAVIOR', 'GEO']).default('INTEREST'),
});
export type TargetingSearchQuery = z.infer<typeof TargetingSearchQuerySchema>;

export const TargetingOptionItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.enum(['INTEREST', 'BEHAVIOR', 'GEO']),
  audienceSizeLower: z.number().int().nullable(),
  audienceSizeUpper: z.number().int().nullable(),
  path: z.array(z.string()).optional(),
});
export type TargetingOptionItem = z.infer<typeof TargetingOptionItemSchema>;

export const TargetingSearchResponseSchema = z.object({
  data: z.array(TargetingOptionItemSchema),
});
export type TargetingSearchResponse = z.infer<typeof TargetingSearchResponseSchema>;

export const KeywordIdeasRequestSchema = z.object({
  accountId: z.string().uuid(),
  seedKeywords: z.array(z.string().min(1)).min(1).max(20),
  pageUrl: z.string().url().optional(),
  languageId: z.string().default('1000'), // English
  geoTargetIds: z.array(z.string()).default(['2050']), // Bangladesh default
});
export type KeywordIdeasRequest = z.infer<typeof KeywordIdeasRequestSchema>;

export const KeywordIdeaItemSchema = z.object({
  text: z.string(),
  avgMonthlySearches: z.number().int(),
  competition: z.enum(['LOW', 'MEDIUM', 'HIGH', 'UNSPECIFIED']),
  lowTopOfPageBidMicros: MicrosStringSchema,
  highTopOfPageBidMicros: MicrosStringSchema,
  currency: CurrencyCodeSchema,
});
export type KeywordIdeaItem = z.infer<typeof KeywordIdeaItemSchema>;

export const KeywordIdeasResponseSchema = z.object({
  data: z.array(KeywordIdeaItemSchema),
});
export type KeywordIdeasResponse = z.infer<typeof KeywordIdeasResponseSchema>;

export const PromotablePagesQuerySchema = z.object({
  accountId: z.string().uuid(),
});
export type PromotablePagesQuery = z.infer<typeof PromotablePagesQuerySchema>;

export const PromotablePageItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.string().nullable().optional(),
  instagramActorId: z.string().nullable().optional(),
});
export type PromotablePageItem = z.infer<typeof PromotablePageItemSchema>;

export const PromotablePagesResponseSchema = z.object({
  data: z.array(PromotablePageItemSchema),
});
export type PromotablePagesResponse = z.infer<typeof PromotablePagesResponseSchema>;

// ─── 5. Extensions, Instant Lead Forms, Catalogs & Split-Test Experiments ───

export const ExtensionKindSchema = z.enum([
  'SITELINK',
  'CALLOUT',
  'GOOGLE_LEAD_FORM',
  'META_INSTANT_FORM',
]);
export type ExtensionKindType = z.infer<typeof ExtensionKindSchema>;

export const CreateExtensionRequestSchema = z.object({
  accountId: z.string().uuid(),
  campaignId: z.string().uuid().optional(),
  kind: ExtensionKindSchema,
  name: z.string().min(1).max(160),
  spec: z.record(z.unknown()),
});
export type CreateExtensionRequest = z.infer<typeof CreateExtensionRequestSchema>;

export const ExtensionItemSchema = z.object({
  id: z.string().uuid(),
  accountId: z.string().uuid(),
  campaignId: z.string().uuid().nullable(),
  platform: PlatformSchema,
  externalId: z.string(),
  kind: ExtensionKindSchema,
  name: z.string(),
  spec: z.record(z.unknown()),
  status: EntityStatusSchema,
  createdAt: z.string(),
});
export type ExtensionItem = z.infer<typeof ExtensionItemSchema>;

export const ExtensionsListResponseSchema = z.object({
  data: z.array(ExtensionItemSchema),
});
export type ExtensionsListResponse = z.infer<typeof ExtensionsListResponseSchema>;

export const LeadItemSchema = z.object({
  id: z.string().uuid(),
  extensionId: z.string().uuid(),
  platform: PlatformSchema,
  externalId: z.string(),
  submittedAt: z.string(),
  fieldData: z.array(
    z.object({
      name: z.string(),
      values: z.array(z.string()),
    }),
  ),
  campaignId: z.string().nullable(),
  adId: z.string().nullable(),
});
export type LeadItemDto = z.infer<typeof LeadItemSchema>;

export const LeadsListResponseSchema = z.object({
  data: z.array(LeadItemSchema),
});
export type LeadsListResponse = z.infer<typeof LeadsListResponseSchema>;

export const ProductCatalogItemSchema = z.object({
  id: z.string().uuid(),
  accountId: z.string().uuid(),
  platform: PlatformSchema,
  externalId: z.string(),
  name: z.string(),
  itemCount: z.number().int(),
  productSets: z.array(z.record(z.unknown())).nullable(),
});
export type ProductCatalogItem = z.infer<typeof ProductCatalogItemSchema>;

export const ProductCatalogsListResponseSchema = z.object({
  data: z.array(ProductCatalogItemSchema),
});
export type ProductCatalogsListResponse = z.infer<typeof ProductCatalogsListResponseSchema>;

export const ExperimentStatusSchema = z.enum(['SETUP', 'PAUSED', 'RUNNING', 'ENDED']);
export type ExperimentStatusType = z.infer<typeof ExperimentStatusSchema>;

export const CreateExperimentRequestSchema = z.object({
  accountId: z.string().uuid(),
  name: z.string().min(1).max(160),
  controlCampaignId: z.string().uuid(),
  treatmentCampaignId: z.string().uuid(),
  trafficSplitPct: z.number().int().min(1).max(99).default(50),
  startDate: IsoDateSchema.optional(),
  endDate: IsoDateSchema.optional(),
  hypothesis: z.string().max(500).optional(),
});
export type CreateExperimentRequest = z.infer<typeof CreateExperimentRequestSchema>;

export const ExperimentItemSchema = z.object({
  id: z.string().uuid(),
  accountId: z.string().uuid(),
  platform: PlatformSchema,
  externalId: z.string(),
  name: z.string(),
  status: ExperimentStatusSchema,
  controlCampaignId: z.string().uuid(),
  treatmentCampaignId: z.string().uuid(),
  trafficSplitPct: z.number().int(),
  startDate: IsoDateSchema.nullable(),
  endDate: IsoDateSchema.nullable(),
  hypothesis: z.string().nullable(),
  createdAt: z.string(),
});
export type ExperimentItem = z.infer<typeof ExperimentItemSchema>;

export const ExperimentsListResponseSchema = z.object({
  data: z.array(ExperimentItemSchema),
});
export type ExperimentsListResponse = z.infer<typeof ExperimentsListResponseSchema>;

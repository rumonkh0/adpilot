import {
  BreakdownType,
  ConnectionStatus,
  DraftKind,
  EntityStatus,
  EntityType,
  Money,
  OrderStatus,
  Platform,
  WebsiteRemarketingRule,
} from '@adpilot/shared';

export type CreativeTypeDomain =
  | 'RSA'
  | 'PMAX_ASSET_GROUP'
  | 'IMAGE'
  | 'VIDEO'
  | 'CAROUSEL'
  | 'YOUTUBE_VIDEO'
  | 'SHOPPING_PRODUCT'
  | 'DYNAMIC_CATALOG'
  | 'RESPONSIVE_DISPLAY';
export type TouchTypeDomain = 'CLICK' | 'VIEW';

export interface AdAccountDomain {
  readonly platform: Platform;
  readonly externalId: string;
  readonly name: string;
  readonly currency: string;
  readonly timezone: string;
  readonly status: EntityStatus;
  readonly managerId?: string | null;
}

export interface CampaignDomain {
  readonly accountExternalId: string;
  readonly platform: Platform;
  readonly externalId: string;
  readonly name: string;
  readonly objective?: string | null;
  readonly channelType?: string | null;
  readonly status: EntityStatus;
  readonly dailyBudgetMicros?: bigint | null;
  readonly lifetimeBudgetMicros?: bigint | null;
  readonly adSchedule?: AdScheduleWindowDomain[] | null;
  readonly platformConfig?: Record<string, unknown> | null;
  readonly biddingStrategy?: string | null;
  readonly startDate?: string | null;
  readonly endDate?: string | null;
  readonly raw?: Record<string, unknown> | null;
}

export interface AdGroupDomain {
  readonly campaignExternalId: string;
  readonly platform: Platform;
  readonly externalId: string;
  readonly name: string;
  readonly status: EntityStatus;
  readonly targeting?: Record<string, unknown> | null;
  readonly dailyBudgetMicros?: bigint | null;
  readonly lifetimeBudgetMicros?: bigint | null;
  readonly bidAmountMicros?: bigint | null;
  readonly adSchedule?: AdScheduleWindowDomain[] | null;
  readonly platformConfig?: Record<string, unknown> | null;
  readonly learningStatus?: string | null;
}

export interface CreativeAssetDomain {
  readonly text: string;
  readonly pinned?: number | null;
  readonly performanceLabel: 'BEST' | 'GOOD' | 'LOW';
}

export interface CreativeDomain {
  readonly accountExternalId: string;
  readonly platform: Platform;
  readonly externalId: string;
  readonly type: CreativeTypeDomain;
  readonly name: string;
  readonly headline?: string | null;
  readonly body?: string | null;
  readonly callToAction?: string | null;
  readonly landingUrl?: string | null;
  readonly mediaUrl?: string | null;
  readonly thumbnailUrl?: string | null;
  readonly assets?: CreativeAssetDomain[] | null;
}

export interface AdDomain {
  readonly adGroupExternalId: string;
  readonly creativeExternalId?: string | null;
  readonly platform: Platform;
  readonly externalId: string;
  readonly name: string;
  readonly status: EntityStatus;
  readonly qualityRanking?: string | null;
  readonly engagementRanking?: string | null;
  readonly conversionRanking?: string | null;
  readonly disapprovalReason?: string | null;
}

export interface KeywordDomain {
  readonly adGroupExternalId: string;
  readonly externalId: string;
  readonly text: string;
  readonly matchType: 'EXACT' | 'PHRASE' | 'BROAD';
  readonly status: EntityStatus;
  readonly qualityScore?: number | null;
  readonly expectedCtr?: 'BELOW_AVERAGE' | 'AVERAGE' | 'ABOVE_AVERAGE' | null;
  readonly adRelevance?: 'BELOW_AVERAGE' | 'AVERAGE' | 'ABOVE_AVERAGE' | null;
  readonly landingPageExperience?: 'BELOW_AVERAGE' | 'AVERAGE' | 'ABOVE_AVERAGE' | null;
  readonly avgCpcMicros?: bigint | null;
}

export interface NegativeKeywordDomain {
  readonly campaignExternalId: string;
  readonly externalId: string;
  readonly text: string;
  readonly matchType: 'EXACT' | 'PHRASE' | 'BROAD';
  readonly source: 'manual' | 'search_term_report';
}

export interface AccountStructure {
  readonly account: AdAccountDomain;
  readonly campaigns: CampaignDomain[];
  readonly adGroups: AdGroupDomain[];
  readonly creatives: CreativeDomain[];
  readonly ads: AdDomain[];
  readonly keywords: KeywordDomain[];
  readonly negativeKeywords: NegativeKeywordDomain[];
}

export interface MetricRow {
  readonly accountExternalId: string;
  readonly platform: Platform;
  readonly entityType: EntityType;
  readonly entityExternalId: string;
  readonly campaignExternalId?: string | null;
  readonly date: string; // YYYY-MM-DD in account timezone
  readonly currency: string;
  readonly impressions: number;
  readonly clicks: number;
  readonly costMicros: bigint;
  readonly conversions: string; // fixed 4 decimal places string
  readonly conversionValueMicros: bigint;
  // Meta-specific
  readonly reach?: number | null;
  readonly frequency?: string | null;
  readonly videoViews3s?: number | null;
  readonly thruPlays?: number | null;
  readonly videoP25?: number | null;
  readonly videoP50?: number | null;
  readonly videoP75?: number | null;
  readonly videoP100?: number | null;
  // Google-specific
  readonly impressionShare?: string | null;
  readonly lostIsBudget?: string | null;
  readonly lostIsRank?: string | null;
}

export interface BreakdownRow {
  readonly accountExternalId: string;
  readonly platform: Platform;
  readonly entityType: EntityType;
  readonly entityExternalId: string;
  readonly campaignExternalId?: string | null;
  readonly date: string;
  readonly breakdownType: BreakdownType;
  readonly breakdownValue: string;
  readonly impressions: number;
  readonly clicks: number;
  readonly costMicros: bigint;
  readonly conversions: string;
  readonly conversionValueMicros: bigint;
}

export interface SearchTermRow {
  readonly campaignExternalId: string;
  readonly adGroupExternalId: string;
  readonly date: string;
  readonly term: string;
  readonly matchType: 'EXACT' | 'PHRASE' | 'BROAD';
  readonly impressions: number;
  readonly clicks: number;
  readonly costMicros: bigint;
  readonly conversions: string;
  readonly conversionValueMicros: bigint;
}

export interface AuctionInsightRow {
  readonly campaignExternalId: string;
  readonly date: string;
  readonly competitorDomain: string;
  readonly impressionShare: string;
  readonly overlapRate: string;
  readonly outrankingShare: string;
}

export interface QualityRow {
  readonly entityType: 'AD' | 'KEYWORD';
  readonly entityExternalId: string;
  readonly platform: Platform;
  // Google keyword quality score
  readonly qualityScore?: number | null;
  readonly expectedCtr?: string | null;
  readonly adRelevance?: string | null;
  readonly landingPageExperience?: string | null;
  // Meta ad quality rankings
  readonly qualityRanking?: string | null;
  readonly engagementRanking?: string | null;
  readonly conversionRanking?: string | null;
}

export interface CustomerDomain {
  readonly externalId: string;
  readonly firstOrderAt: string; // ISO UTC
  readonly acquisitionChannel: string;
  readonly country: string;
}

export interface TouchPointDomain {
  readonly channel: string;
  readonly platform?: Platform | null;
  readonly campaignExternalId?: string | null;
  readonly adExternalId?: string | null;
  readonly touchType: TouchTypeDomain;
  readonly touchedAt: string; // ISO UTC
  readonly position: number;
}

export interface ProductDomain {
  readonly sku: string;
  readonly name: string;
  readonly currency: string;
  readonly priceMicros: bigint;
  readonly unitCogsMicros: bigint;
  readonly stockQuantity?: number;
  readonly category?: string | null;
  readonly isActive: boolean;
}

export interface OrderItemDomain {
  readonly sku: string;
  readonly name: string;
  readonly quantity: number;
  readonly unitPriceMicros: bigint;
  readonly unitCogsMicros: bigint;
  readonly discountMicros: bigint;
  readonly lineNetMicros: bigint;
  readonly lineCogsMicros: bigint;
}

export interface OrderDomain {
  readonly externalId: string;
  readonly customerExternalId: string;
  readonly orderedAt: string; // ISO UTC
  readonly status: OrderStatus;
  readonly grossRevenueMicros: bigint;
  readonly discountMicros: bigint;
  readonly shippingChargedMicros: bigint;
  readonly taxMicros: bigint;
  readonly refundedMicros: bigint;
  readonly revenueMicros: bigint;
  readonly currency: string;
  readonly cogsMicros: bigint;
  readonly isEstimatedCogs: boolean;
  readonly shippingCostMicros: bigint;
  readonly paymentFeeMicros: bigint;
  readonly grossProfitMicros: bigint;
  readonly isNewCustomer: boolean;
  readonly utmSource?: string | null;
  readonly utmCampaign?: string | null;
  readonly items: OrderItemDomain[];
  readonly touchpoints: TouchPointDomain[];
}

export interface AnnotationDomain {
  readonly date: string;
  readonly text: string;
  readonly platform?: Platform | null;
}

// ─── Adapter Query & Write Types ───

export interface MetricQuery {
  readonly accountExternalId: string;
  readonly from: string;
  readonly to: string;
  readonly level?: EntityType;
  readonly campaignExternalId?: string;
}

export interface BreakdownQuery {
  readonly accountExternalId: string;
  readonly from: string;
  readonly to: string;
  readonly breakdownType?: BreakdownType;
  readonly campaignExternalId?: string;
}

export interface SearchTermQuery {
  readonly accountExternalId: string;
  readonly from: string;
  readonly to: string;
  readonly campaignExternalId?: string;
}

export interface AuctionInsightQuery {
  readonly accountExternalId: string;
  readonly from: string;
  readonly to: string;
  readonly campaignExternalId?: string;
}

export interface QualityQuery {
  readonly accountExternalId: string;
}

export interface ExternalRef {
  readonly platform: Platform;
  readonly accountExternalId: string;
  readonly entityType: EntityType;
  readonly externalId: string;
  readonly parentExternalId?: string;
}

export interface DraftPayload {
  readonly accountExternalId: string;
  readonly platform: Platform;
  readonly kind: DraftKind;
  readonly payload: Record<string, unknown>;
}

export interface ValidationIssue {
  readonly path: string;
  readonly code: string;
  readonly message: string;
}

export interface ValidationResult {
  readonly valid: boolean;
  readonly errors: ValidationIssue[];
  readonly warnings: ValidationIssue[];
}

export interface KeywordInput {
  readonly text: string;
  readonly matchType: 'EXACT' | 'PHRASE' | 'BROAD';
}

export interface NegativeKeywordInput {
  readonly text: string;
  readonly matchType: 'EXACT' | 'PHRASE' | 'BROAD';
  readonly source?: 'manual' | 'search_term_report';
}

export interface ConnectionCheckItem {
  readonly name: string;
  readonly ok: boolean;
  readonly value?: string;
  readonly missing?: string[];
  readonly message?: string;
}

export interface ConnectionReport {
  readonly platform: Platform;
  readonly status: ConnectionStatus;
  readonly grantedScopes: string[];
  readonly accessLevel?: string | null;
  readonly tokenExpiresAt?: string | null;
  readonly checks: ConnectionCheckItem[];
  readonly whatToFix: string[];
}

export type MoneyDomain = Money;

// ─── Advanced Platform Capabilities Domain Types (M7.5) ───

export interface AdScheduleWindowDomain {
  readonly dayOfWeek: 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';
  readonly startHour: number;
  readonly endHour: number;
  readonly bidModifier?: number;
}

export interface PublishedCampaignTree {
  readonly campaignExternalId: string;
  readonly adGroups: ReadonlyArray<{
    readonly externalId: string;
    readonly name: string;
    readonly dailyBudgetMicros?: bigint | null;
    readonly lifetimeBudgetMicros?: bigint | null;
    readonly bidAmountMicros?: bigint | null;
    readonly targeting?: Record<string, unknown> | null;
    readonly adSchedule?: AdScheduleWindowDomain[] | null;
    readonly platformConfig?: Record<string, unknown> | null;
    readonly ads: ReadonlyArray<{
      readonly externalId: string;
      readonly name: string;
      readonly creative?: {
        readonly externalId: string;
        readonly type: CreativeTypeDomain;
        readonly name: string;
        readonly headline?: string | null;
        readonly body?: string | null;
        readonly callToAction?: string | null;
        readonly landingUrl?: string | null;
        readonly mediaUrl?: string | null;
        readonly assets?: CreativeAssetDomain[] | null;
      } | null;
    }>;
    readonly keywords: ReadonlyArray<{
      readonly externalId: string;
      readonly text: string;
      readonly matchType: 'EXACT' | 'PHRASE' | 'BROAD';
    }>;
  }>;
  readonly negativeKeywords: ReadonlyArray<{
    readonly externalId: string;
    readonly text: string;
    readonly matchType: 'EXACT' | 'PHRASE' | 'BROAD';
    readonly source: 'manual' | 'search_term_report';
  }>;
}

export interface UploadMediaAssetInput {
  readonly accountExternalId: string;
  readonly kind: 'IMAGE' | 'VIDEO';
  readonly name: string;
  readonly mimeType: string;
  readonly contentBase64?: string;
  readonly sourceUrl?: string;
}

export interface MediaAssetDomain {
  readonly accountExternalId: string;
  readonly platform: Platform;
  readonly externalId: string;
  readonly kind: 'IMAGE' | 'VIDEO';
  readonly name: string;
  readonly mimeType: string;
  readonly url?: string | null;
  readonly thumbnailUrl?: string | null;
}

export interface ConsentConfigDomain {
  readonly adUserData: 'GRANTED' | 'DENIED';
  readonly adPersonalization: 'GRANTED' | 'DENIED';
}

export interface PublishCreativeInput {
  readonly accountExternalId: string;
  readonly type: CreativeTypeDomain;
  readonly name: string;
  readonly headline?: string | null;
  readonly body?: string | null;
  readonly callToAction?: string | null;
  readonly landingUrl?: string | null;
  readonly mediaExternalId?: string | null;
  readonly mediaUrl?: string | null;
  readonly pageId?: string | null;
  readonly productSetId?: string | null;
  readonly assets?: Record<string, unknown>[] | null;
}

export interface AudienceDomain {
  readonly accountExternalId: string;
  readonly platform: Platform;
  readonly externalId: string;
  readonly name: string;
  readonly kind: 'CUSTOM_LIST' | 'WEBSITE_REMARKETING' | 'LOOKALIKE';
  readonly description?: string | null;
  readonly memberCount: number;
}

export interface CreateCustomAudienceInput {
  readonly accountExternalId: string;
  readonly name: string;
  readonly kind: 'CUSTOM_LIST' | 'WEBSITE_REMARKETING';
  readonly description?: string;
  readonly retentionDays: number;
  readonly rule?: WebsiteRemarketingRule;
}

export interface HashedAudienceMembersInput {
  readonly accountExternalId: string;
  readonly audienceExternalId: string;
  /** Strictly SHA-256 hex strings (64 lowercase hex chars). Never raw PII. */
  readonly sha256Emails: readonly string[];
  readonly sha256Phones: readonly string[];
  readonly consent?: ConsentConfigDomain;
}

export interface CreateLookalikeAudienceInput {
  readonly accountExternalId: string;
  readonly sourceAudienceExternalId: string;
  readonly name: string;
  readonly country: string;
  readonly ratio: number;
}

export interface ConversionTrackerDomain {
  readonly accountExternalId: string;
  readonly platform: Platform;
  readonly externalId: string;
  readonly name: string;
  readonly kind: 'PIXEL' | 'CUSTOM_CONVERSION' | 'GOOGLE_CONVERSION_ACTION';
  readonly category?: string | null;
}

export interface CreateConversionTrackerInput {
  readonly accountExternalId: string;
  readonly name: string;
  readonly kind: 'PIXEL' | 'CUSTOM_CONVERSION' | 'GOOGLE_CONVERSION_ACTION';
  readonly category: string;
  readonly rule?: Record<string, unknown>;
}

export interface HashedServerConversionEvent {
  readonly eventId: string;
  readonly eventName: string;
  readonly eventTimeIso: string;
  readonly valueMicros: bigint;
  readonly currency: string;
  readonly orderId?: string;
  readonly gclid?: string;
  readonly fbclid?: string;
  readonly fbp?: string;
  readonly sha256Email?: string;
  readonly sha256Phone?: string;
  readonly clientIpAddress?: string;
  readonly clientUserAgent?: string;
  readonly eventSourceUrl?: string;
  readonly consent?: ConsentConfigDomain;
}

export interface SendConversionEventsInput {
  readonly accountExternalId: string;
  readonly trackerExternalId: string;
  readonly events: readonly HashedServerConversionEvent[];
}

export interface SendConversionEventFailure {
  readonly index: number;
  readonly message: string;
}

export interface SendConversionEventsResult {
  readonly received: number;
  readonly failedIndices?: readonly SendConversionEventFailure[];
}

export interface TargetingSearchInput {
  readonly accountExternalId: string;
  readonly query: string;
  readonly type: 'INTEREST' | 'BEHAVIOR' | 'GEO';
}

export interface TargetingOptionDomain {
  readonly id: string;
  readonly name: string;
  readonly type: 'INTEREST' | 'BEHAVIOR' | 'GEO';
  readonly audienceSizeLower: number | null;
  readonly audienceSizeUpper: number | null;
  readonly path?: string[];
}

export interface PromotablePageDomain {
  readonly id: string;
  readonly name: string;
  readonly category?: string | null;
  readonly instagramActorId?: string | null;
}

export interface KeywordIdeasInput {
  readonly accountExternalId: string;
  readonly currency: string;
  readonly seedKeywords: readonly string[];
  readonly pageUrl?: string;
  readonly languageId: string;
  readonly geoTargetIds: readonly string[];
}

export interface KeywordIdeaDomain {
  readonly text: string;
  readonly avgMonthlySearches: number;
  readonly competition: 'LOW' | 'MEDIUM' | 'HIGH' | 'UNSPECIFIED';
  readonly lowTopOfPageBidMicros: bigint;
  readonly highTopOfPageBidMicros: bigint;
  readonly currency: string;
}

export interface CreateExtensionInput {
  readonly accountExternalId: string;
  readonly campaignExternalId?: string;
  readonly kind: 'SITELINK' | 'CALLOUT' | 'GOOGLE_LEAD_FORM' | 'META_INSTANT_FORM';
  readonly name: string;
  readonly spec: Record<string, unknown>;
}

export interface LeadRecordDomain {
  readonly externalId: string;
  readonly submittedAtIso: string;
  readonly fieldData: ReadonlyArray<{ readonly name: string; readonly values: readonly string[] }>;
  readonly campaignExternalId?: string | null;
  readonly adExternalId?: string | null;
}

export interface ProductCatalogDomain {
  readonly accountExternalId: string;
  readonly platform: Platform;
  readonly externalId: string;
  readonly name: string;
  readonly itemCount: number;
  readonly productSets: ReadonlyArray<Record<string, unknown>>;
}

export interface CreateExperimentInput {
  readonly accountExternalId: string;
  readonly name: string;
  readonly controlCampaignExternalId: string;
  readonly treatmentCampaignExternalId: string;
  readonly trafficSplitPct: number;
  readonly startDate?: string;
  readonly endDate?: string;
  readonly hypothesis?: string;
}

export interface UpdateCampaignBiddingInput {
  readonly strategy:
    | 'MAXIMIZE_CONVERSIONS'
    | 'TARGET_CPA'
    | 'MAXIMIZE_CONVERSION_VALUE'
    | 'TARGET_ROAS'
    | 'MANUAL_CPC'
    | 'MAXIMIZE_CLICKS'
    | 'LOWEST_COST_WITHOUT_CAP'
    | 'LOWEST_COST_WITH_BID_CAP'
    | 'COST_CAP';
  readonly targetCpaMicros?: bigint;
  readonly targetRoas?: number;
}

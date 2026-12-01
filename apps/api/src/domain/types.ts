import {
  BreakdownType,
  ConnectionStatus,
  DraftKind,
  EntityStatus,
  EntityType,
  Money,
  Platform,
} from '@adpilot/shared';

export type CreativeTypeDomain = 'RSA' | 'PMAX_ASSET_GROUP' | 'IMAGE' | 'VIDEO' | 'CAROUSEL';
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
  readonly bidAmountMicros?: bigint | null;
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
  readonly touchType: TouchTypeDomain;
  readonly touchedAt: string; // ISO UTC
  readonly position: number;
}

export interface OrderDomain {
  readonly externalId: string;
  readonly customerExternalId: string;
  readonly orderedAt: string; // ISO UTC
  readonly revenueMicros: bigint;
  readonly currency: string;
  readonly isNewCustomer: boolean;
  readonly utmSource?: string | null;
  readonly utmCampaign?: string | null;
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

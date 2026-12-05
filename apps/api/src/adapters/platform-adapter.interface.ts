import { EntityStatus, Money, Platform } from '@adpilot/shared';
import {
  AccountStructure,
  AdAccountDomain,
  AdScheduleWindowDomain,
  AudienceDomain,
  AuctionInsightQuery,
  AuctionInsightRow,
  BreakdownQuery,
  BreakdownRow,
  ConnectionReport,
  ConversionTrackerDomain,
  CreateConversionTrackerInput,
  CreateCustomAudienceInput,
  CreateExperimentInput,
  CreateExtensionInput,
  CreateLookalikeAudienceInput,
  DraftPayload,
  ExternalRef,
  HashedAudienceMembersInput,
  KeywordIdeaDomain,
  KeywordIdeasInput,
  KeywordInput,
  LeadRecordDomain,
  MediaAssetDomain,
  MetricQuery,
  MetricRow,
  NegativeKeywordInput,
  ProductCatalogDomain,
  PromotablePageDomain,
  PublishCreativeInput,
  PublishedCampaignTree,
  QualityQuery,
  QualityRow,
  SearchTermQuery,
  SearchTermRow,
  SendConversionEventsInput,
  SendConversionEventsResult,
  TargetingOptionDomain,
  TargetingSearchInput,
  UpdateCampaignBiddingInput,
  UploadMediaAssetInput,
  ValidationResult,
} from '../domain';

export const PLATFORM_ADAPTERS = Symbol('PLATFORM_ADAPTERS');

export interface AdapterHealth {
  readonly platform: Platform;
  checkConnection(): Promise<ConnectionReport>;
}

export interface PlatformReader {
  listAccounts(): Promise<AdAccountDomain[]>;
  listStructure(accountExternalId: string): Promise<AccountStructure>;
  fetchMetrics(q: MetricQuery): Promise<MetricRow[]>;
  fetchBreakdown(q: BreakdownQuery): Promise<BreakdownRow[]>;
  fetchSearchTerms(q: SearchTermQuery): Promise<SearchTermRow[]>; // Meta throws NotSupportedError
  fetchAuctionInsights(q: AuctionInsightQuery): Promise<AuctionInsightRow[]>; // Meta throws NotSupportedError
  fetchQuality(q: QualityQuery): Promise<QualityRow[]>;
}

export interface CampaignWriter {
  // --- Core Guarded Writes (all callers must pass GuardrailsService first) ---
  validateDraft(draft: DraftPayload): Promise<ValidationResult>;
  createCampaign(draft: DraftPayload): Promise<ExternalRef>; // ALWAYS created PAUSED
  publishCampaignTree(draft: DraftPayload): Promise<PublishedCampaignTree>; // Single-click nested tree, ALL PAUSED
  createAdGroup(draft: DraftPayload): Promise<ExternalRef>; // ALWAYS created PAUSED
  createAd(draft: DraftPayload): Promise<ExternalRef>; // ALWAYS created PAUSED
  setStatus(ref: ExternalRef, status: EntityStatus): Promise<void>;
  updateBudget(ref: ExternalRef, budget: Money, budgetKind?: 'DAILY' | 'LIFETIME'): Promise<void>;
  updateCampaignBidding(ref: ExternalRef, input: UpdateCampaignBiddingInput): Promise<void>;
  updateAdGroupBid(ref: ExternalRef, bid: Money, bidStrategy?: string): Promise<void>;
  updateSchedule(ref: ExternalRef, schedule: readonly AdScheduleWindowDomain[]): Promise<void>;
  updateTargeting(ref: ExternalRef, targeting: Record<string, unknown>): Promise<void>;
}

export interface KeywordWriter {
  addKeywords(ref: ExternalRef, keywords: KeywordInput[]): Promise<ExternalRef[]>; // Google only
  addNegativeKeywords(ref: ExternalRef, kws: NegativeKeywordInput[]): Promise<ExternalRef[]>; // Google only
  removeNegativeKeyword(ref: ExternalRef, negativeExternalId: string): Promise<void>; // Google only
}

export interface MediaPublisher {
  uploadMediaAsset(input: UploadMediaAssetInput): Promise<MediaAssetDomain>;
  publishCreative(input: PublishCreativeInput): Promise<ExternalRef>;
}

export interface AudienceManager {
  listAudiences(accountExternalId: string): Promise<AudienceDomain[]>;
  createCustomAudience(input: CreateCustomAudienceInput): Promise<AudienceDomain>;
  uploadAudienceMembers(input: HashedAudienceMembersInput): Promise<{ uploaded: number }>;
  createLookalikeAudience(input: CreateLookalikeAudienceInput): Promise<AudienceDomain>; // Meta only
}

export interface ConversionManager {
  listConversionTrackers(accountExternalId: string): Promise<ConversionTrackerDomain[]>;
  createConversionTracker(input: CreateConversionTrackerInput): Promise<ConversionTrackerDomain>;
  sendConversionEvents(input: SendConversionEventsInput): Promise<SendConversionEventsResult>;
}

export interface DiscoveryProvider {
  searchTargetingOptions(input: TargetingSearchInput): Promise<TargetingOptionDomain[]>;
  generateKeywordIdeas(input: KeywordIdeasInput): Promise<KeywordIdeaDomain[]>; // Google only
  listPromotablePages(accountExternalId: string): Promise<PromotablePageDomain[]>; // Meta only
}

export interface AdvancedFormatsManager {
  createExtension(input: CreateExtensionInput): Promise<ExternalRef>;
  fetchLeads(accountExternalId: string, formExternalId: string): Promise<LeadRecordDomain[]>;
  listProductCatalogs(accountExternalId: string): Promise<ProductCatalogDomain[]>;
  createExperiment(input: CreateExperimentInput): Promise<ExternalRef>; // ALWAYS created PAUSED
}

export interface PlatformAdapter
  extends AdapterHealth,
    PlatformReader,
    CampaignWriter,
    KeywordWriter,
    MediaPublisher,
    AudienceManager,
    ConversionManager,
    DiscoveryProvider,
    AdvancedFormatsManager {}

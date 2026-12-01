import { EntityStatus, Money, Platform } from '@adpilot/shared';
import {
  AccountStructure,
  AdAccountDomain,
  AuctionInsightQuery,
  AuctionInsightRow,
  BreakdownQuery,
  BreakdownRow,
  ConnectionReport,
  DraftPayload,
  ExternalRef,
  KeywordInput,
  MetricQuery,
  MetricRow,
  NegativeKeywordInput,
  QualityQuery,
  QualityRow,
  SearchTermQuery,
  SearchTermRow,
  ValidationResult,
} from '../domain';

export const PLATFORM_ADAPTERS = Symbol('PLATFORM_ADAPTERS');

export interface PlatformAdapter {
  readonly platform: Platform;

  // --- Read ---
  listAccounts(): Promise<AdAccountDomain[]>;
  listStructure(accountExternalId: string): Promise<AccountStructure>;
  fetchMetrics(q: MetricQuery): Promise<MetricRow[]>;
  fetchBreakdown(q: BreakdownQuery): Promise<BreakdownRow[]>;
  fetchSearchTerms(q: SearchTermQuery): Promise<SearchTermRow[]>; // Meta throws NotSupportedError
  fetchAuctionInsights(q: AuctionInsightQuery): Promise<AuctionInsightRow[]>; // Meta throws NotSupportedError
  fetchQuality(q: QualityQuery): Promise<QualityRow[]>;

  // --- Write (all callers must pass GuardrailsService first) ---
  validateDraft(draft: DraftPayload): Promise<ValidationResult>;
  createCampaign(draft: DraftPayload): Promise<ExternalRef>; // ALWAYS created PAUSED
  createAdGroup(draft: DraftPayload): Promise<ExternalRef>; // ALWAYS created PAUSED
  createAd(draft: DraftPayload): Promise<ExternalRef>; // ALWAYS created PAUSED
  setStatus(ref: ExternalRef, status: EntityStatus): Promise<void>;
  updateBudget(ref: ExternalRef, budget: Money): Promise<void>;
  updateTargeting(ref: ExternalRef, targeting: Record<string, unknown>): Promise<void>;
  addKeywords(ref: ExternalRef, keywords: KeywordInput[]): Promise<ExternalRef[]>; // Google only
  addNegativeKeywords(ref: ExternalRef, kws: NegativeKeywordInput[]): Promise<ExternalRef[]>; // Google only
  removeNegativeKeyword(ref: ExternalRef, negativeExternalId: string): Promise<void>; // Google only

  // --- Health ---
  checkConnection(): Promise<ConnectionReport>;
}

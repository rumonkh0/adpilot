import { randomUUID } from 'crypto';
import { EntityStatus, Money, parseMicros, Platform } from '@adpilot/shared';
import {
  NotFoundError,
  NotSupportedError,
  ValidationError,
} from '../../common/errors/adpilot.error';
import {
  AccountStructure,
  AdAccountDomain,
  AdDomain,
  AdGroupDomain,
  AuctionInsightQuery,
  AuctionInsightRow,
  BreakdownQuery,
  BreakdownRow,
  CampaignDomain,
  ConnectionReport,
  CreativeDomain,
  DraftPayload,
  ExternalRef,
  KeywordDomain,
  KeywordInput,
  MetricQuery,
  MetricRow,
  NegativeKeywordDomain,
  NegativeKeywordInput,
  QualityQuery,
  QualityRow,
  SearchTermQuery,
  SearchTermRow,
  ValidationIssue,
  ValidationResult,
} from '../../domain';
import { PlatformAdapter } from '../platform-adapter.interface';
import { getCachedMockDataset, MockDataset } from './generator/mock-dataset';

interface MutableStructure {
  account: AdAccountDomain;
  campaigns: CampaignDomain[];
  adGroups: AdGroupDomain[];
  creatives: CreativeDomain[];
  ads: AdDomain[];
  keywords: KeywordDomain[];
  negativeKeywords: NegativeKeywordDomain[];
}

export class MockAdapter implements PlatformAdapter {
  public readonly platform: Platform;
  private readonly dataset: MockDataset;
  private readonly state: MutableStructure;
  private writeSeq = 1;

  constructor(platform: Platform, dataset: MockDataset = getCachedMockDataset()) {
    this.platform = platform;
    this.dataset = dataset;

    const baseStructure =
      platform === 'GOOGLE' ? dataset.googleStructure : dataset.metaStructure;
    this.state = {
      account: { ...baseStructure.account },
      campaigns: baseStructure.campaigns.map((c) => ({ ...c })),
      adGroups: baseStructure.adGroups.map((g) => ({ ...g })),
      creatives: baseStructure.creatives.map((cr) => ({ ...cr })),
      ads: baseStructure.ads.map((a) => ({ ...a })),
      keywords: baseStructure.keywords.map((k) => ({ ...k })),
      negativeKeywords: baseStructure.negativeKeywords.map((n) => ({ ...n })),
    };
  }

  private assertAccountMatches(accountExternalId: string): void {
    if (accountExternalId !== this.state.account.externalId) {
      throw new NotFoundError(
        `Mock ${this.platform} ad account "${accountExternalId}" was not found.`,
      );
    }
  }

  private assertGoogleOnly(feature: string): void {
    if (this.platform !== 'GOOGLE') {
      throw new NotSupportedError(`${feature} is not supported on platform ${this.platform}.`, {
        platform: this.platform,
        feature,
      });
    }
  }

  private nextExternalId(prefix: string): string {
    const id = `${this.platform.toLowerCase()}-mock-${prefix}-${this.writeSeq}-${randomUUID().slice(0, 8)}`;
    this.writeSeq += 1;
    return id;
  }

  async listAccounts(): Promise<AdAccountDomain[]> {
    return [{ ...this.state.account }];
  }

  async listStructure(accountExternalId: string): Promise<AccountStructure> {
    this.assertAccountMatches(accountExternalId);
    return {
      account: { ...this.state.account },
      campaigns: this.state.campaigns.map((c) => ({ ...c })),
      adGroups: this.state.adGroups.map((g) => ({ ...g })),
      creatives: this.state.creatives.map((cr) => ({ ...cr })),
      ads: this.state.ads.map((a) => ({ ...a })),
      keywords: this.state.keywords.map((k) => ({ ...k })),
      negativeKeywords: this.state.negativeKeywords.map((n) => ({ ...n })),
    };
  }

  async fetchMetrics(q: MetricQuery): Promise<MetricRow[]> {
    this.assertAccountMatches(q.accountExternalId);
    const source =
      this.platform === 'GOOGLE' ? this.dataset.googleMetrics : this.dataset.metaMetrics;
    return source.filter((row) => {
      if (row.date < q.from || row.date > q.to) return false;
      if (q.level && row.entityType !== q.level) return false;
      if (q.campaignExternalId && row.campaignExternalId !== q.campaignExternalId) return false;
      return true;
    });
  }

  async fetchBreakdown(q: BreakdownQuery): Promise<BreakdownRow[]> {
    this.assertAccountMatches(q.accountExternalId);
    const source =
      this.platform === 'GOOGLE' ? this.dataset.googleBreakdowns : this.dataset.metaBreakdowns;
    return source.filter((row) => {
      if (row.date < q.from || row.date > q.to) return false;
      if (q.breakdownType && row.breakdownType !== q.breakdownType) return false;
      if (q.campaignExternalId && row.campaignExternalId !== q.campaignExternalId) return false;
      return true;
    });
  }

  async fetchSearchTerms(q: SearchTermQuery): Promise<SearchTermRow[]> {
    this.assertGoogleOnly('Search terms');
    this.assertAccountMatches(q.accountExternalId);
    return this.dataset.googleSearchTerms.filter((row) => {
      if (row.date < q.from || row.date > q.to) return false;
      if (q.campaignExternalId && row.campaignExternalId !== q.campaignExternalId) return false;
      return true;
    });
  }

  async fetchAuctionInsights(q: AuctionInsightQuery): Promise<AuctionInsightRow[]> {
    this.assertGoogleOnly('Auction insights');
    this.assertAccountMatches(q.accountExternalId);
    return this.dataset.googleAuctionInsights.filter((row) => {
      if (row.date < q.from || row.date > q.to) return false;
      if (q.campaignExternalId && row.campaignExternalId !== q.campaignExternalId) return false;
      return true;
    });
  }

  async fetchQuality(q: QualityQuery): Promise<QualityRow[]> {
    this.assertAccountMatches(q.accountExternalId);
    if (this.platform === 'GOOGLE') {
      return this.state.keywords.map((kw) => ({
        entityType: 'KEYWORD',
        entityExternalId: kw.externalId,
        platform: 'GOOGLE',
        qualityScore: kw.qualityScore ?? null,
        expectedCtr: kw.expectedCtr ?? null,
        adRelevance: kw.adRelevance ?? null,
        landingPageExperience: kw.landingPageExperience ?? null,
      }));
    }

    return this.state.ads.map((ad) => ({
      entityType: 'AD',
      entityExternalId: ad.externalId,
      platform: 'META',
      qualityRanking: ad.qualityRanking ?? null,
      engagementRanking: ad.engagementRanking ?? null,
      conversionRanking: ad.conversionRanking ?? null,
    }));
  }

  async validateDraft(draft: DraftPayload): Promise<ValidationResult> {
    this.assertAccountMatches(draft.accountExternalId);
    const errors: ValidationIssue[] = [];
    const warnings: ValidationIssue[] = [];

    if (draft.platform !== this.platform) {
      errors.push({
        path: 'platform',
        code: 'PLATFORM_MISMATCH',
        message: `Draft platform ${draft.platform} does not match adapter ${this.platform}.`,
      });
    }

    const payload = draft.payload;
    const name = payload['name'];
    if (
      (draft.kind === 'CAMPAIGN' || draft.kind === 'AD_GROUP' || draft.kind === 'AD') &&
      (typeof name !== 'string' || name.trim().length === 0)
    ) {
      errors.push({
        path: 'name',
        code: 'REQUIRED',
        message: 'Name is required.',
      });
    }

    if (draft.kind === 'CAMPAIGN') {
      const budgetRaw = payload['dailyBudgetMicros'];
      if (typeof budgetRaw !== 'string' && typeof budgetRaw !== 'bigint') {
        errors.push({
          path: 'dailyBudgetMicros',
          code: 'REQUIRED',
          message: 'dailyBudgetMicros must be provided as an integer string.',
        });
      } else {
        try {
          const parsed = parseMicros(budgetRaw);
          if (parsed <= 0n) {
            errors.push({
              path: 'dailyBudgetMicros',
              code: 'POSITIVE_REQUIRED',
              message: 'dailyBudgetMicros must be greater than zero.',
            });
          }
        } catch {
          errors.push({
            path: 'dailyBudgetMicros',
            code: 'INVALID_MICROS',
            message: 'dailyBudgetMicros must be an integer micros string.',
          });
        }
      }

      if (this.platform === 'GOOGLE') {
        const adGroups = Array.isArray(payload['adGroups']) ? payload['adGroups'] : [];
        adGroups.forEach((rawAg: unknown, agIdx: number) => {
          if (typeof rawAg !== 'object' || rawAg === null) return;
          const ag = rawAg as Record<string, unknown>;
          const ads = Array.isArray(ag['ads']) ? ag['ads'] : [];
          ads.forEach((rawAd: unknown, adIdx: number) => {
            if (typeof rawAd !== 'object' || rawAd === null) return;
            const ad = rawAd as Record<string, unknown>;
            if (ad['type'] === 'RSA') {
              const headlines = Array.isArray(ad['headlines']) ? ad['headlines'] : [];
              const descriptions = Array.isArray(ad['descriptions']) ? ad['descriptions'] : [];

              if (headlines.length < 3 || headlines.length > 15) {
                errors.push({
                  path: `adGroups[${agIdx}].ads[${adIdx}].headlines`,
                  code: 'RSA_HEADLINE_COUNT',
                  message: 'Google RSA requires between 3 and 15 headlines.',
                });
              } else if (headlines.length < 5) {
                warnings.push({
                  path: `adGroups[${agIdx}].ads[${adIdx}].headlines`,
                  code: 'FEW_HEADLINES',
                  message: 'Add more headlines (5+) for stronger RSA ad strength.',
                });
              }

              headlines.forEach((h: unknown, hIdx: number) => {
                if (typeof h !== 'string' || h.length > 30) {
                  errors.push({
                    path: `adGroups[${agIdx}].ads[${adIdx}].headlines[${hIdx}]`,
                    code: 'RSA_HEADLINE_LENGTH',
                    message: 'Each Google RSA headline must be <= 30 characters.',
                  });
                }
              });

              if (descriptions.length < 2 || descriptions.length > 4) {
                errors.push({
                  path: `adGroups[${agIdx}].ads[${adIdx}].descriptions`,
                  code: 'RSA_DESCRIPTION_COUNT',
                  message: 'Google RSA requires between 2 and 4 descriptions.',
                });
              }

              descriptions.forEach((d: unknown, dIdx: number) => {
                if (typeof d !== 'string' || d.length > 90) {
                  errors.push({
                    path: `adGroups[${agIdx}].ads[${adIdx}].descriptions[${dIdx}]`,
                    code: 'RSA_DESCRIPTION_LENGTH',
                    message: 'Each Google RSA description must be <= 90 characters.',
                  });
                }
              });
            }
          });
        });
      }

      if (this.platform === 'META') {
        if (typeof payload['objective'] !== 'string' || payload['objective'].length === 0) {
          errors.push({
            path: 'objective',
            code: 'REQUIRED',
            message: 'Meta campaign objective is required (e.g. OUTCOME_SALES).',
          });
        }
        const specialCategories = payload['specialAdCategories'];
        if (Array.isArray(specialCategories) && specialCategories.length > 0) {
          warnings.push({
            path: 'specialAdCategories',
            code: 'SPECIAL_AD_CATEGORY_RESTRICTIONS',
            message: 'Special Ad Categories restrict age, gender, and ZIP targeting on Meta.',
          });
        }
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
    };
  }

  async createCampaign(draft: DraftPayload): Promise<ExternalRef> {
    this.assertAccountMatches(draft.accountExternalId);
    const validation = await this.validateDraft(draft);
    if (!validation.valid) {
      throw new ValidationError('Draft failed platform validation.', {
        errors: validation.errors,
      });
    }

    const payload = draft.payload;
    const externalId = this.nextExternalId('cmp');
    const budgetRaw = payload['dailyBudgetMicros'];
    const dailyBudgetMicros =
      typeof budgetRaw === 'string' || typeof budgetRaw === 'bigint'
        ? parseMicros(budgetRaw)
        : null;

    // Non-negotiable rule: new campaigns are ALWAYS created PAUSED
    const createdCampaign: CampaignDomain = {
      accountExternalId: draft.accountExternalId,
      platform: this.platform,
      externalId,
      name: String(payload['name']),
      objective: typeof payload['objective'] === 'string' ? payload['objective'] : null,
      channelType:
        typeof payload['channelType'] === 'string'
          ? payload['channelType']
          : this.platform === 'GOOGLE'
            ? 'SEARCH'
            : 'SOCIAL',
      status: 'PAUSED',
      dailyBudgetMicros,
      biddingStrategy:
        typeof payload['bidding'] === 'object' &&
        payload['bidding'] !== null &&
        typeof (payload['bidding'] as Record<string, unknown>)['strategy'] === 'string'
          ? String((payload['bidding'] as Record<string, unknown>)['strategy'])
          : null,
      startDate: new Date().toISOString().slice(0, 10),
      endDate: null,
      raw: payload,
    };

    this.state.campaigns.push(createdCampaign);

    return {
      platform: this.platform,
      accountExternalId: draft.accountExternalId,
      entityType: 'CAMPAIGN',
      externalId,
    };
  }

  async createAdGroup(draft: DraftPayload): Promise<ExternalRef> {
    this.assertAccountMatches(draft.accountExternalId);
    const payload = draft.payload;
    const campaignExternalId = String(payload['campaignExternalId'] ?? payload['campaignId'] ?? '');
    if (!campaignExternalId) {
      throw new ValidationError('campaignExternalId is required to create an Ad Group / Ad Set.');
    }

    const externalId = this.nextExternalId('adg');
    const budgetRaw = payload['dailyBudgetMicros'];
    const dailyBudgetMicros =
      typeof budgetRaw === 'string' || typeof budgetRaw === 'bigint'
        ? parseMicros(budgetRaw)
        : null;

    this.state.adGroups.push({
      campaignExternalId,
      platform: this.platform,
      externalId,
      name: String(payload['name'] ?? 'Untitled Ad Group'),
      status: 'PAUSED',
      targeting:
        typeof payload['audience'] === 'object' && payload['audience'] !== null
          ? (payload['audience'] as Record<string, unknown>)
          : null,
      dailyBudgetMicros,
      bidAmountMicros: null,
      learningStatus: this.platform === 'META' ? 'LEARNING' : null,
    });

    return {
      platform: this.platform,
      accountExternalId: draft.accountExternalId,
      entityType: 'AD_GROUP',
      externalId,
    };
  }

  async createAd(draft: DraftPayload): Promise<ExternalRef> {
    this.assertAccountMatches(draft.accountExternalId);
    const payload = draft.payload;
    const adGroupExternalId = String(payload['adGroupExternalId'] ?? payload['adGroupId'] ?? '');
    if (!adGroupExternalId) {
      throw new ValidationError('adGroupExternalId is required to create an Ad.');
    }

    const externalId = this.nextExternalId('ad');
    this.state.ads.push({
      adGroupExternalId,
      creativeExternalId:
        typeof payload['creativeExternalId'] === 'string' ? payload['creativeExternalId'] : null,
      platform: this.platform,
      externalId,
      name: String(payload['name'] ?? 'Untitled Ad'),
      status: 'PAUSED',
    });

    return {
      platform: this.platform,
      accountExternalId: draft.accountExternalId,
      entityType: 'AD',
      externalId,
    };
  }

  async setStatus(ref: ExternalRef, status: EntityStatus): Promise<void> {
    this.assertAccountMatches(ref.accountExternalId);
    if (ref.entityType === 'CAMPAIGN') {
      const idx = this.state.campaigns.findIndex((c) => c.externalId === ref.externalId);
      if (idx === -1) throw new NotFoundError(`Campaign ${ref.externalId} not found.`);
      this.state.campaigns[idx] = { ...this.state.campaigns[idx]!, status };
      return;
    }
    if (ref.entityType === 'AD_GROUP') {
      const idx = this.state.adGroups.findIndex((g) => g.externalId === ref.externalId);
      if (idx === -1) throw new NotFoundError(`Ad Group ${ref.externalId} not found.`);
      this.state.adGroups[idx] = { ...this.state.adGroups[idx]!, status };
      return;
    }
    if (ref.entityType === 'AD') {
      const idx = this.state.ads.findIndex((a) => a.externalId === ref.externalId);
      if (idx === -1) throw new NotFoundError(`Ad ${ref.externalId} not found.`);
      this.state.ads[idx] = { ...this.state.ads[idx]!, status };
      return;
    }
    if (ref.entityType === 'KEYWORD') {
      this.assertGoogleOnly('Keyword status');
      const idx = this.state.keywords.findIndex((k) => k.externalId === ref.externalId);
      if (idx === -1) throw new NotFoundError(`Keyword ${ref.externalId} not found.`);
      this.state.keywords[idx] = { ...this.state.keywords[idx]!, status };
      return;
    }
    throw new NotSupportedError(`setStatus is not supported for entityType ${ref.entityType}.`);
  }

  async updateBudget(ref: ExternalRef, budget: Money): Promise<void> {
    this.assertAccountMatches(ref.accountExternalId);
    if (budget.currency !== this.state.account.currency) {
      throw new ValidationError(
        `Budget currency ${budget.currency} does not match account currency ${this.state.account.currency}.`,
      );
    }

    if (ref.entityType === 'CAMPAIGN') {
      const idx = this.state.campaigns.findIndex((c) => c.externalId === ref.externalId);
      if (idx === -1) throw new NotFoundError(`Campaign ${ref.externalId} not found.`);
      this.state.campaigns[idx] = {
        ...this.state.campaigns[idx]!,
        dailyBudgetMicros: budget.amountMicros,
      };
      return;
    }

    if (ref.entityType === 'AD_GROUP') {
      const idx = this.state.adGroups.findIndex((g) => g.externalId === ref.externalId);
      if (idx === -1) throw new NotFoundError(`Ad Group ${ref.externalId} not found.`);
      this.state.adGroups[idx] = {
        ...this.state.adGroups[idx]!,
        dailyBudgetMicros: budget.amountMicros,
      };
      return;
    }

    throw new NotSupportedError(`updateBudget is not supported for entityType ${ref.entityType}.`);
  }

  async updateTargeting(ref: ExternalRef, targeting: Record<string, unknown>): Promise<void> {
    this.assertAccountMatches(ref.accountExternalId);
    if (ref.entityType !== 'AD_GROUP') {
      throw new NotSupportedError('updateTargeting is only supported on AD_GROUP entities.');
    }
    const idx = this.state.adGroups.findIndex((g) => g.externalId === ref.externalId);
    if (idx === -1) throw new NotFoundError(`Ad Group ${ref.externalId} not found.`);
    this.state.adGroups[idx] = {
      ...this.state.adGroups[idx]!,
      targeting: { ...targeting },
    };
  }

  async addKeywords(ref: ExternalRef, keywords: KeywordInput[]): Promise<ExternalRef[]> {
    this.assertGoogleOnly('Keywords');
    this.assertAccountMatches(ref.accountExternalId);
    const createdRefs: ExternalRef[] = [];

    for (const kw of keywords) {
      const externalId = this.nextExternalId('kw');
      const entry: KeywordDomain = {
        adGroupExternalId: ref.externalId,
        externalId,
        text: kw.text,
        matchType: kw.matchType,
        status: 'ACTIVE',
      };
      this.state.keywords.push(entry);
      createdRefs.push({
        platform: 'GOOGLE',
        accountExternalId: ref.accountExternalId,
        entityType: 'KEYWORD',
        externalId,
      });
    }

    return createdRefs;
  }

  async addNegativeKeywords(
    ref: ExternalRef,
    kws: NegativeKeywordInput[],
  ): Promise<ExternalRef[]> {
    this.assertGoogleOnly('Negative keywords');
    this.assertAccountMatches(ref.accountExternalId);
    const createdRefs: ExternalRef[] = [];

    for (const kw of kws) {
      const externalId = this.nextExternalId('neg');
      const entry: NegativeKeywordDomain = {
        campaignExternalId: ref.externalId,
        externalId,
        text: kw.text,
        matchType: kw.matchType,
        source: kw.source ?? 'manual',
      };
      this.state.negativeKeywords.push(entry);
      createdRefs.push({
        platform: 'GOOGLE',
        accountExternalId: ref.accountExternalId,
        entityType: 'KEYWORD',
        externalId,
      });
    }

    return createdRefs;
  }

  async removeNegativeKeyword(ref: ExternalRef, negativeExternalId: string): Promise<void> {
    this.assertGoogleOnly('Negative keywords');
    this.assertAccountMatches(ref.accountExternalId);
    const idx = this.state.negativeKeywords.findIndex(
      (n) => n.campaignExternalId === ref.externalId && n.externalId === negativeExternalId,
    );
    if (idx === -1) {
      throw new NotFoundError(`Negative keyword ${negativeExternalId} not found.`);
    }
    this.state.negativeKeywords.splice(idx, 1);
  }

  async checkConnection(): Promise<ConnectionReport> {
    const scopes =
      this.platform === 'GOOGLE'
        ? ['https://www.googleapis.com/auth/adwords']
        : ['ads_read', 'ads_management', 'business_management'];

    return {
      platform: this.platform,
      status: 'HEALTHY',
      grantedScopes: scopes,
      accessLevel: 'DEMO',
      tokenExpiresAt: null,
      checks: [
        { name: 'token_valid', ok: true, message: 'Mock demo connection active.' },
        { name: 'required_scopes', ok: true },
        {
          name: 'ad_account_visible',
          ok: true,
          value: this.state.account.externalId,
        },
        { name: 'api_access_level', ok: true, value: 'DEMO' },
      ],
      whatToFix: [],
    };
  }
}

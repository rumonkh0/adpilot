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
  AdScheduleWindowDomain,
  AudienceDomain,
  AuctionInsightQuery,
  AuctionInsightRow,
  BreakdownQuery,
  BreakdownRow,
  CampaignDomain,
  ConnectionReport,
  ConversionTrackerDomain,
  CreateConversionTrackerInput,
  CreateCustomAudienceInput,
  CreateExperimentInput,
  CreateExtensionInput,
  CreateLookalikeAudienceInput,
  CreativeAssetDomain,
  CreativeDomain,
  CreativeTypeDomain,
  DraftPayload,
  ExternalRef,
  HashedAudienceMembersInput,
  KeywordDomain,
  KeywordIdeaDomain,
  KeywordIdeasInput,
  KeywordInput,
  LeadRecordDomain,
  MediaAssetDomain,
  MetricQuery,
  MetricRow,
  NegativeKeywordDomain,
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
  TargetingOptionDomain,
  TargetingSearchInput,
  UpdateCampaignBiddingInput,
  UploadMediaAssetInput,
  ValidationIssue,
  ValidationResult,
} from '../../domain';
import { PlatformAdapter } from '../platform-adapter.interface';
import { supportsBreakdownType } from '../platform-capabilities';
import { getCachedMockDataset, MockDataset } from './generator/mock-dataset';

interface MutableStructure {
  account: AdAccountDomain;
  campaigns: CampaignDomain[];
  adGroups: AdGroupDomain[];
  creatives: CreativeDomain[];
  ads: AdDomain[];
  keywords: KeywordDomain[];
  negativeKeywords: NegativeKeywordDomain[];
  mediaAssets: MediaAssetDomain[];
  audiences: AudienceDomain[];
  trackers: ConversionTrackerDomain[];
  catalogs: ProductCatalogDomain[];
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
    const accId = baseStructure.account.externalId;

    this.state = {
      account: { ...baseStructure.account },
      campaigns: baseStructure.campaigns.map((c) => ({ ...c })),
      adGroups: baseStructure.adGroups.map((g) => ({ ...g })),
      creatives: baseStructure.creatives.map((cr) => ({ ...cr })),
      ads: baseStructure.ads.map((a) => ({ ...a })),
      keywords: baseStructure.keywords.map((k) => ({ ...k })),
      negativeKeywords: baseStructure.negativeKeywords.map((n) => ({ ...n })),
      mediaAssets: [],
      audiences: [
        {
          accountExternalId: accId,
          platform,
          externalId: `${platform.toLowerCase()}-aud-seed-1`,
          name: 'Past 90d Purchasers',
          kind: 'CUSTOM_LIST',
          description: 'Seeded customer list of past buyers',
          memberCount: 4820,
        },
        {
          accountExternalId: accId,
          platform,
          externalId: `${platform.toLowerCase()}-aud-seed-2`,
          name: 'Cart Abandoners 30d',
          kind: 'WEBSITE_REMARKETING',
          description: 'Visitors who added to cart without purchasing',
          memberCount: 9150,
        },
      ],
      trackers: [
        {
          accountExternalId: accId,
          platform,
          externalId:
            platform === 'META' ? 'pixel_88442211' : 'conv_action_773311',
          name:
            platform === 'META'
              ? 'Global Brand Main Pixel'
              : 'Website Purchase (Primary)',
          kind: platform === 'META' ? 'PIXEL' : 'GOOGLE_CONVERSION_ACTION',
          category: 'PURCHASE',
        },
      ],
      catalogs: [
        {
          accountExternalId: accId,
          platform,
          externalId:
            platform === 'META' ? 'cat_meta_3001' : 'gmc_merchant_4001',
          name:
            platform === 'META'
              ? 'Global Brand Meta Product Catalog'
              : 'Global Brand Merchant Center Feed',
          itemCount: 340,
          productSets: [
            { id: 'set_all', name: 'All Products', itemCount: 340 },
            { id: 'set_winter', name: 'Winter Collection', itemCount: 85 },
          ],
        },
      ],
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

  private assertMetaOnly(feature: string): void {
    if (this.platform !== 'META') {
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
    if (q.level === 'KEYWORD') {
      this.assertGoogleOnly('Keyword-level metrics');
    }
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
    if (q.breakdownType && !supportsBreakdownType(this.platform, q.breakdownType)) {
      throw new NotSupportedError(
        `${q.breakdownType} breakdown is not supported on platform ${this.platform}.`,
        {
          platform: this.platform,
          breakdownType: q.breakdownType,
        },
      );
    }
    this.assertAccountMatches(q.accountExternalId);
    const source =
      this.platform === 'GOOGLE' ? this.dataset.googleBreakdowns : this.dataset.metaBreakdowns;
    return source.filter((row) => {
      if (row.date < q.from || row.date > q.to) return false;
      if (q.breakdownType && row.breakdownType !== q.breakdownType) return false;
      if (!q.breakdownType && !supportsBreakdownType(this.platform, row.breakdownType)) return false;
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
    if (draft.kind === 'BUDGET_CHANGE') {
      if (typeof payload['campaignId'] !== 'string' || payload['campaignId'].trim().length === 0) {
        errors.push({
          path: 'campaignId',
          code: 'REQUIRED',
          message: 'Target campaignId is required for BUDGET_CHANGE drafts.',
        });
      }
      const dailyRaw = payload['dailyBudgetMicros'];
      const lifetimeRaw = payload['lifetimeBudgetMicros'];
      if (dailyRaw === undefined && lifetimeRaw === undefined) {
        errors.push({
          path: 'dailyBudgetMicros',
          code: 'REQUIRED',
          message: 'Either dailyBudgetMicros or lifetimeBudgetMicros is required.',
        });
      }
      for (const [field, raw] of [
        ['dailyBudgetMicros', dailyRaw],
        ['lifetimeBudgetMicros', lifetimeRaw],
      ] as const) {
        if (raw === undefined || raw === null) continue;
        try {
          if (parseMicros(String(raw)) <= 0n) {
            errors.push({
              path: field,
              code: 'POSITIVE_REQUIRED',
              message: `${field} must be greater than zero.`,
            });
          }
        } catch {
          errors.push({
            path: field,
            code: 'INVALID_MICROS',
            message: `${field} must be an integer micros string.`,
          });
        }
      }
      return { valid: errors.length === 0, errors, warnings };
    }

    if (draft.kind === 'STATUS_CHANGE') {
      const hasTarget =
        typeof payload['campaignId'] === 'string' ||
        typeof payload['adGroupId'] === 'string' ||
        typeof payload['adId'] === 'string';
      if (!hasTarget) {
        errors.push({
          path: 'campaignId',
          code: 'REQUIRED',
          message: 'Target entity ID is required for STATUS_CHANGE drafts.',
        });
      }
      return { valid: errors.length === 0, errors, warnings };
    }

    const name = payload['name'];
    if (
      (draft.kind === 'CAMPAIGN' || draft.kind === 'AD_GROUP' || draft.kind === 'AD') &&
      (typeof name !== 'string' || name.trim().length === 0)
    ) {
      errors.push({ path: 'name', code: 'REQUIRED', message: 'Name is required.' });
    }

    if (draft.kind === 'CAMPAIGN') {
      const dailyRaw = payload['dailyBudgetMicros'];
      const lifetimeRaw = payload['lifetimeBudgetMicros'];
      if (dailyRaw === undefined && lifetimeRaw === undefined) {
        errors.push({
          path: 'dailyBudgetMicros',
          code: 'REQUIRED',
          message: 'Either dailyBudgetMicros or lifetimeBudgetMicros is required.',
        });
      }

      for (const [field, raw] of [
        ['dailyBudgetMicros', dailyRaw],
        ['lifetimeBudgetMicros', lifetimeRaw],
      ] as const) {
        if (raw === undefined || raw === null) continue;
        if (typeof raw !== 'string' && typeof raw !== 'bigint') {
          errors.push({
            path: field,
            code: 'INVALID_MICROS',
            message: `${field} must be provided as an integer micros string.`,
          });
        } else {
          try {
            if (parseMicros(raw) <= 0n) {
              errors.push({
                path: field,
                code: 'POSITIVE_REQUIRED',
                message: `${field} must be greater than zero.`,
              });
            }
          } catch {
            errors.push({
              path: field,
              code: 'INVALID_MICROS',
              message: `${field} must be an integer micros string.`,
            });
          }
        }
      }

      if (lifetimeRaw !== undefined && lifetimeRaw !== null && !payload['endDate']) {
        warnings.push({
          path: 'endDate',
          code: 'LIFETIME_BUDGET_RECOMMEND_END_DATE',
          message: 'Lifetime budgets on Meta/Google typically require an endDate.',
        });
      }

      if (this.platform === 'GOOGLE') {
        const channelType = String(payload['channelType'] ?? 'SEARCH');
        if (channelType === 'SHOPPING' && !payload['merchantId']) {
          errors.push({
            path: 'merchantId',
            code: 'MERCHANT_ID_REQUIRED',
            message: 'Google Shopping campaigns require a Merchant Center merchantId.',
          });
        }

        const adGroups = Array.isArray(payload['adGroups']) ? payload['adGroups'] : [];
        adGroups.forEach((rawAg: unknown, agIdx: number) => {
          if (typeof rawAg !== 'object' || rawAg === null) return;
          const ag = rawAg as Record<string, unknown>;
          const ads = Array.isArray(ag['ads']) ? ag['ads'] : [];
          ads.forEach((rawAd: unknown, adIdx: number) => {
            if (typeof rawAd !== 'object' || rawAd === null) return;
            const ad = rawAd as Record<string, unknown>;
            if (channelType === 'DISPLAY' || ad['type'] === 'RESPONSIVE_DISPLAY') {
              const headlines = Array.isArray(ad['headlines']) ? ad['headlines'] : [];
              const descriptions = Array.isArray(ad['descriptions']) ? ad['descriptions'] : [];
              const mktImages = Array.isArray(ad['marketingImageAssetIds'])
                ? ad['marketingImageAssetIds']
                : [];
              const sqImages = Array.isArray(ad['squareMarketingImageAssetIds'])
                ? ad['squareMarketingImageAssetIds']
                : [];
              if (headlines.length < 1 || headlines.length > 5) {
                errors.push({
                  path: `adGroups[${agIdx}].ads[${adIdx}].headlines`,
                  code: 'DISPLAY_HEADLINE_COUNT',
                  message: 'Google Responsive Display Ads require 1 to 5 short headlines.',
                });
              }
              if (typeof ad['longHeadline'] !== 'string' || ad['longHeadline'].trim().length === 0) {
                errors.push({
                  path: `adGroups[${agIdx}].ads[${adIdx}].longHeadline`,
                  code: 'DISPLAY_LONG_HEADLINE_REQUIRED',
                  message: 'Google Responsive Display Ads require a longHeadline.',
                });
              }
              if (descriptions.length < 1 || descriptions.length > 5) {
                errors.push({
                  path: `adGroups[${agIdx}].ads[${adIdx}].descriptions`,
                  code: 'DISPLAY_DESCRIPTION_COUNT',
                  message: 'Google Responsive Display Ads require 1 to 5 descriptions.',
                });
              }
              if (typeof ad['businessName'] !== 'string' || ad['businessName'].trim().length === 0) {
                errors.push({
                  path: `adGroups[${agIdx}].ads[${adIdx}].businessName`,
                  code: 'DISPLAY_BUSINESS_NAME_REQUIRED',
                  message: 'Google Responsive Display Ads require a businessName.',
                });
              }
              if (mktImages.length === 0 || sqImages.length === 0) {
                errors.push({
                  path: `adGroups[${agIdx}].ads[${adIdx}].marketingImageAssetIds`,
                  code: 'DISPLAY_IMAGES_REQUIRED',
                  message: 'Google Responsive Display Ads require marketingImageAssetIds and squareMarketingImageAssetIds.',
                });
              }
            }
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

    return { valid: errors.length === 0, errors, warnings };
  }

  async createCampaign(draft: DraftPayload): Promise<ExternalRef> {
    const tree = await this.publishCampaignTree(draft);
    return {
      platform: this.platform,
      accountExternalId: draft.accountExternalId,
      entityType: 'CAMPAIGN',
      externalId: tree.campaignExternalId,
    };
  }

  async publishCampaignTree(draft: DraftPayload): Promise<PublishedCampaignTree> {
    this.assertAccountMatches(draft.accountExternalId);
    const validation = await this.validateDraft(draft);
    if (!validation.valid) {
      throw new ValidationError('Draft failed platform validation.', {
        errors: validation.errors,
      });
    }

    const payload = draft.payload;
    const campaignExternalId = this.nextExternalId('cmp');
    const dailyRaw = payload['dailyBudgetMicros'];
    const lifetimeRaw = payload['lifetimeBudgetMicros'];
    const dailyBudgetMicros =
      typeof dailyRaw === 'string' || typeof dailyRaw === 'bigint' ? parseMicros(dailyRaw) : null;
    const lifetimeBudgetMicros =
      typeof lifetimeRaw === 'string' || typeof lifetimeRaw === 'bigint'
        ? parseMicros(lifetimeRaw)
        : null;

    const adSchedule = Array.isArray(payload['adSchedule'])
      ? (payload['adSchedule'] as AdScheduleWindowDomain[])
      : null;

    const platformConfig: Record<string, unknown> = {};
    for (const key of [
      'merchantId',
      'salesCountry',
      'advantagePlusShopping',
      'existingCustomerBudgetPct',
      'catalogId',
    ]) {
      if (payload[key] !== undefined) {
        platformConfig[key] = payload[key];
      }
    }

    // ALWAYS created PAUSED
    const createdCampaign: CampaignDomain = {
      accountExternalId: draft.accountExternalId,
      platform: this.platform,
      externalId: campaignExternalId,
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
      lifetimeBudgetMicros,
      adSchedule,
      platformConfig: Object.keys(platformConfig).length > 0 ? platformConfig : null,
      biddingStrategy:
        typeof payload['bidding'] === 'object' &&
        payload['bidding'] !== null &&
        typeof (payload['bidding'] as Record<string, unknown>)['strategy'] === 'string'
          ? String((payload['bidding'] as Record<string, unknown>)['strategy'])
          : null,
      startDate:
        typeof payload['startDate'] === 'string'
          ? payload['startDate']
          : new Date().toISOString().slice(0, 10),
      endDate: typeof payload['endDate'] === 'string' ? payload['endDate'] : null,
      raw: payload,
    };
    this.state.campaigns.push(createdCampaign);

    // Build nested Ad Groups / Ad Sets / PMax Asset Groups
    const rawGroups = Array.isArray(payload['adGroups'])
      ? payload['adGroups']
      : Array.isArray(payload['adSets'])
        ? payload['adSets']
        : Array.isArray(payload['assetGroups'])
          ? payload['assetGroups']
          : [];

    const publishedGroups: Array<PublishedCampaignTree['adGroups'][number]> = [];
    const publishedNegatives: Array<PublishedCampaignTree['negativeKeywords'][number]> = [];

    for (const rawGroup of rawGroups) {
      if (typeof rawGroup !== 'object' || rawGroup === null) continue;
      const g = rawGroup as Record<string, unknown>;
      const adGroupExtId = this.nextExternalId('adg');
      const gDaily =
        typeof g['dailyBudgetMicros'] === 'string' || typeof g['dailyBudgetMicros'] === 'bigint'
          ? parseMicros(g['dailyBudgetMicros'])
          : null;
      const gLifetime =
        typeof g['lifetimeBudgetMicros'] === 'string' ||
        typeof g['lifetimeBudgetMicros'] === 'bigint'
          ? parseMicros(g['lifetimeBudgetMicros'])
          : null;
      const gBid =
        typeof g['bidAmountMicros'] === 'string' || typeof g['bidAmountMicros'] === 'bigint'
          ? parseMicros(g['bidAmountMicros'])
          : null;
      const gTargeting =
        typeof g['audience'] === 'object' && g['audience'] !== null
          ? (g['audience'] as Record<string, unknown>)
          : typeof g['targeting'] === 'object' && g['targeting'] !== null
            ? (g['targeting'] as Record<string, unknown>)
            : null;
      const gSchedule = Array.isArray(g['adSchedule'])
        ? (g['adSchedule'] as AdScheduleWindowDomain[])
        : null;

      this.state.adGroups.push({
        campaignExternalId,
        platform: this.platform,
        externalId: adGroupExtId,
        name: String(g['name'] ?? 'Ad Group'),
        status: 'PAUSED',
        targeting: gTargeting,
        dailyBudgetMicros: gDaily,
        lifetimeBudgetMicros: gLifetime,
        bidAmountMicros: gBid,
        adSchedule: gSchedule,
        learningStatus: this.platform === 'META' ? 'LEARNING' : null,
      });

      // Ads + inline Creatives
      const rawAds = Array.isArray(g['ads']) ? g['ads'] : [];
      const createdAds: Array<PublishedCampaignTree['adGroups'][number]['ads'][number]> = [];

      for (const rawAd of rawAds) {
        if (typeof rawAd !== 'object' || rawAd === null) continue;
        const adObj = rawAd as Record<string, unknown>;
        const adExtId = this.nextExternalId('ad');

        let creativeSummary: PublishedCampaignTree['adGroups'][number]['ads'][number]['creative'] =
          null;
        let creativeExtId: string | null = null;

        if (
          adObj['type'] === 'RSA' ||
          adObj['type'] === 'YOUTUBE_VIDEO' ||
          adObj['type'] === 'SHOPPING_PRODUCT' ||
          adObj['type'] === 'RESPONSIVE_DISPLAY' ||
          (this.platform === 'GOOGLE' && createdCampaign.channelType === 'DISPLAY')
        ) {
          creativeExtId = this.nextExternalId('cr');
          const headlines = Array.isArray(adObj['headlines'])
            ? (adObj['headlines'] as string[])
            : [];
          const descriptions = Array.isArray(adObj['descriptions'])
            ? (adObj['descriptions'] as string[])
            : [];
          const assets: CreativeAssetDomain[] = headlines.map((text) => ({
            text,
            pinned: null,
            performanceLabel: 'GOOD',
          }));
          const crType: CreativeTypeDomain =
            typeof adObj['type'] === 'string'
              ? (adObj['type'] as CreativeTypeDomain)
              : createdCampaign.channelType === 'DISPLAY'
                ? 'RESPONSIVE_DISPLAY'
                : 'RSA';

          creativeSummary = {
            externalId: creativeExtId,
            type: crType,
            name: String(adObj['name'] ?? `${String(g['name'])} Creative`),
            headline: headlines[0] ?? null,
            body: descriptions[0] ?? null,
            callToAction:
              typeof adObj['callToAction'] === 'string' ? adObj['callToAction'] : null,
            landingUrl: typeof adObj['finalUrl'] === 'string' ? adObj['finalUrl'] : null,
            mediaUrl: typeof adObj['youtubeVideoUrl'] === 'string' ? adObj['youtubeVideoUrl'] : null,
            assets,
          };
          this.state.creatives.push({
            accountExternalId: draft.accountExternalId,
            platform: this.platform,
            ...creativeSummary,
          });
        } else if (typeof adObj['creative'] === 'object' && adObj['creative'] !== null) {
          const crIn = adObj['creative'] as Record<string, unknown>;
          creativeExtId = this.nextExternalId('cr');
          const crType: CreativeTypeDomain =
            typeof crIn['type'] === 'string'
              ? (crIn['type'] as CreativeTypeDomain)
              : 'IMAGE';
          creativeSummary = {
            externalId: creativeExtId,
            type: crType,
            name: String(adObj['name'] ?? 'Ad Creative'),
            headline: typeof crIn['headline'] === 'string' ? crIn['headline'] : null,
            body: typeof crIn['primaryText'] === 'string' ? crIn['primaryText'] : null,
            callToAction: typeof crIn['callToAction'] === 'string' ? crIn['callToAction'] : null,
            landingUrl: typeof crIn['linkUrl'] === 'string' ? crIn['linkUrl'] : null,
            mediaUrl: typeof crIn['mediaRef'] === 'string' ? crIn['mediaRef'] : null,
            assets: null,
          };
          this.state.creatives.push({
            accountExternalId: draft.accountExternalId,
            platform: this.platform,
            ...creativeSummary,
          });
        }

        this.state.ads.push({
          adGroupExternalId: adGroupExtId,
          creativeExternalId: creativeExtId,
          platform: this.platform,
          externalId: adExtId,
          name: String(adObj['name'] ?? `${String(g['name'])} Ad`),
          status: 'PAUSED',
        });

        createdAds.push({
          externalId: adExtId,
          name: String(adObj['name'] ?? `${String(g['name'])} Ad`),
          creative: creativeSummary,
        });
      }

      // Positive Keywords (Google)
      const rawKws = Array.isArray(g['keywords']) ? g['keywords'] : [];
      const createdKws: Array<PublishedCampaignTree['adGroups'][number]['keywords'][number]> = [];
      if (this.platform === 'GOOGLE') {
        for (const rawKw of rawKws) {
          if (typeof rawKw !== 'object' || rawKw === null) continue;
          const kw = rawKw as Record<string, unknown>;
          const kwExtId = this.nextExternalId('kw');
          const matchType =
            kw['matchType'] === 'EXACT' || kw['matchType'] === 'PHRASE'
              ? kw['matchType']
              : 'BROAD';
          const text = String(kw['text'] ?? '');
          if (!text) continue;
          this.state.keywords.push({
            adGroupExternalId: adGroupExtId,
            externalId: kwExtId,
            text,
            matchType,
            status: 'ACTIVE',
          });
          createdKws.push({ externalId: kwExtId, text, matchType });
        }

        // Negative Keywords on AdGroup/Campaign
        const rawNegs = Array.isArray(g['negativeKeywords']) ? g['negativeKeywords'] : [];
        for (const rawNeg of rawNegs) {
          if (typeof rawNeg !== 'object' || rawNeg === null) continue;
          const neg = rawNeg as Record<string, unknown>;
          const negExtId = this.nextExternalId('neg');
          const matchType =
            neg['matchType'] === 'EXACT' || neg['matchType'] === 'PHRASE'
              ? neg['matchType']
              : 'BROAD';
          const text = String(neg['text'] ?? '');
          if (!text) continue;
          this.state.negativeKeywords.push({
            campaignExternalId,
            externalId: negExtId,
            text,
            matchType,
            source: 'manual',
          });
          publishedNegatives.push({ externalId: negExtId, text, matchType, source: 'manual' });
        }
      }

      publishedGroups.push({
        externalId: adGroupExtId,
        name: String(g['name'] ?? 'Ad Group'),
        dailyBudgetMicros: gDaily,
        lifetimeBudgetMicros: gLifetime,
        bidAmountMicros: gBid,
        targeting: gTargeting,
        adSchedule: gSchedule,
        ads: createdAds,
        keywords: createdKws,
      });
    }

    return {
      campaignExternalId,
      adGroups: publishedGroups,
      negativeKeywords: publishedNegatives,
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

  async updateBudget(
    ref: ExternalRef,
    budget: Money,
    budgetKind: 'DAILY' | 'LIFETIME' = 'DAILY',
  ): Promise<void> {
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
        ...(budgetKind === 'LIFETIME'
          ? { lifetimeBudgetMicros: budget.amountMicros }
          : { dailyBudgetMicros: budget.amountMicros }),
      };
      return;
    }

    if (ref.entityType === 'AD_GROUP') {
      const idx = this.state.adGroups.findIndex((g) => g.externalId === ref.externalId);
      if (idx === -1) throw new NotFoundError(`Ad Group ${ref.externalId} not found.`);
      this.state.adGroups[idx] = {
        ...this.state.adGroups[idx]!,
        ...(budgetKind === 'LIFETIME'
          ? { lifetimeBudgetMicros: budget.amountMicros }
          : { dailyBudgetMicros: budget.amountMicros }),
      };
      return;
    }

    throw new NotSupportedError(`updateBudget is not supported for entityType ${ref.entityType}.`);
  }

  async updateCampaignBidding(ref: ExternalRef, input: UpdateCampaignBiddingInput): Promise<void> {
    this.assertAccountMatches(ref.accountExternalId);
    if (ref.entityType !== 'CAMPAIGN') {
      throw new NotSupportedError(`updateCampaignBidding not supported for ${ref.entityType}.`);
    }

    const metaStrategies = new Set(['LOWEST_COST_WITHOUT_CAP', 'LOWEST_COST_WITH_BID_CAP', 'COST_CAP']);
    if (this.platform === 'GOOGLE' && metaStrategies.has(input.strategy)) {
      throw new NotSupportedError(`Bidding strategy ${input.strategy} is Meta-only.`);
    }
    if (this.platform === 'META' && !metaStrategies.has(input.strategy)) {
      throw new NotSupportedError(`Bidding strategy ${input.strategy} is not supported on META.`);
    }

    const idx = this.state.campaigns.findIndex((c) => c.externalId === ref.externalId);
    if (idx === -1) throw new NotFoundError(`Campaign ${ref.externalId} not found.`);
    const existing = this.state.campaigns[idx]!;
    const existingCfg = existing.platformConfig ?? {};

    this.state.campaigns[idx] = {
      ...existing,
      biddingStrategy: input.strategy,
      platformConfig: {
        ...existingCfg,
        bidding: {
          strategy: input.strategy,
          ...(input.targetCpaMicros !== undefined
            ? { targetCpaMicros: input.targetCpaMicros.toString() }
            : {}),
          ...(input.targetRoas !== undefined ? { targetRoas: input.targetRoas } : {}),
        },
      },
    };
  }

  async updateAdGroupBid(ref: ExternalRef, bid: Money): Promise<void> {
    this.assertAccountMatches(ref.accountExternalId);
    if (ref.entityType !== 'AD_GROUP') {
      throw new NotSupportedError(`updateAdGroupBid not supported for ${ref.entityType}.`);
    }
    if (bid.currency !== this.state.account.currency) {
      throw new ValidationError(
        `Bid currency ${bid.currency} does not match account currency ${this.state.account.currency}.`,
      );
    }
    const idx = this.state.adGroups.findIndex((g) => g.externalId === ref.externalId);
    if (idx === -1) throw new NotFoundError(`Ad Group ${ref.externalId} not found.`);
    this.state.adGroups[idx] = {
      ...this.state.adGroups[idx]!,
      bidAmountMicros: bid.amountMicros,
    };
  }

  async updateSchedule(
    ref: ExternalRef,
    schedule: readonly AdScheduleWindowDomain[],
  ): Promise<void> {
    this.assertAccountMatches(ref.accountExternalId);
    if (ref.entityType === 'CAMPAIGN') {
      const idx = this.state.campaigns.findIndex((c) => c.externalId === ref.externalId);
      if (idx === -1) throw new NotFoundError(`Campaign ${ref.externalId} not found.`);
      this.state.campaigns[idx] = { ...this.state.campaigns[idx]!, adSchedule: [...schedule] };
      return;
    }
    if (ref.entityType === 'AD_GROUP') {
      const idx = this.state.adGroups.findIndex((g) => g.externalId === ref.externalId);
      if (idx === -1) throw new NotFoundError(`Ad Group ${ref.externalId} not found.`);
      this.state.adGroups[idx] = { ...this.state.adGroups[idx]!, adSchedule: [...schedule] };
      return;
    }
    throw new NotSupportedError(`updateSchedule is not supported for ${ref.entityType}.`);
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

  // ─── Media & Creative Publishing (B.1) ───

  async uploadMediaAsset(input: UploadMediaAssetInput): Promise<MediaAssetDomain> {
    this.assertAccountMatches(input.accountExternalId);
    const externalId = this.nextExternalId(input.kind === 'VIDEO' ? 'vid' : 'img');
    const asset: MediaAssetDomain = {
      accountExternalId: input.accountExternalId,
      platform: this.platform,
      externalId,
      kind: input.kind,
      name: input.name,
      mimeType: input.mimeType,
      url:
        input.sourceUrl ??
        `https://cdn.adpilot-demo.local/${this.platform.toLowerCase()}/${externalId}`,
      thumbnailUrl: `https://cdn.adpilot-demo.local/thumbs/${externalId}.jpg`,
    };
    this.state.mediaAssets.push(asset);
    return asset;
  }

  async publishCreative(input: PublishCreativeInput): Promise<ExternalRef> {
    this.assertAccountMatches(input.accountExternalId);
    const externalId = this.nextExternalId('cr');
    this.state.creatives.push({
      accountExternalId: input.accountExternalId,
      platform: this.platform,
      externalId,
      type: input.type,
      name: input.name,
      headline: input.headline ?? null,
      body: input.body ?? null,
      callToAction: input.callToAction ?? null,
      landingUrl: input.landingUrl ?? null,
      mediaUrl: input.mediaUrl ?? null,
      assets: null,
    });
    return {
      platform: this.platform,
      accountExternalId: input.accountExternalId,
      entityType: 'AD',
      externalId,
    };
  }

  // ─── Audiences, Pixels/Conversions & Discovery (B.3) ───

  async listAudiences(accountExternalId: string): Promise<AudienceDomain[]> {
    this.assertAccountMatches(accountExternalId);
    return this.state.audiences.map((a) => ({ ...a }));
  }

  async createCustomAudience(input: CreateCustomAudienceInput): Promise<AudienceDomain> {
    this.assertAccountMatches(input.accountExternalId);
    const created: AudienceDomain = {
      accountExternalId: input.accountExternalId,
      platform: this.platform,
      externalId: this.nextExternalId('aud'),
      name: input.name,
      kind: input.kind,
      description: input.description ?? null,
      memberCount: 0,
    };
    this.state.audiences.push(created);
    return created;
  }

  async uploadAudienceMembers(
    input: HashedAudienceMembersInput,
  ): Promise<{ uploaded: number }> {
    this.assertAccountMatches(input.accountExternalId);
    const count = Math.max(input.sha256Emails.length, input.sha256Phones.length);
    const idx = this.state.audiences.findIndex(
      (a) => a.externalId === input.audienceExternalId,
    );
    if (idx !== -1) {
      const existing = this.state.audiences[idx]!;
      this.state.audiences[idx] = {
        ...existing,
        memberCount: existing.memberCount + count,
      };
    }
    return { uploaded: count };
  }

  async createLookalikeAudience(input: CreateLookalikeAudienceInput): Promise<AudienceDomain> {
    this.assertMetaOnly('Lookalike Audiences');
    this.assertAccountMatches(input.accountExternalId);
    const created: AudienceDomain = {
      accountExternalId: input.accountExternalId,
      platform: 'META',
      externalId: this.nextExternalId('lal'),
      name: input.name,
      kind: 'LOOKALIKE',
      description: `${Math.round(input.ratio * 100)}% Lookalike in ${input.country}`,
      memberCount: Math.round(250_000 * (input.ratio * 100)),
    };
    this.state.audiences.push(created);
    return created;
  }

  async listConversionTrackers(accountExternalId: string): Promise<ConversionTrackerDomain[]> {
    this.assertAccountMatches(accountExternalId);
    return this.state.trackers.map((t) => ({ ...t }));
  }

  async createConversionTracker(
    input: CreateConversionTrackerInput,
  ): Promise<ConversionTrackerDomain> {
    this.assertAccountMatches(input.accountExternalId);
    const created: ConversionTrackerDomain = {
      accountExternalId: input.accountExternalId,
      platform: this.platform,
      externalId: this.nextExternalId('trk'),
      name: input.name,
      kind: input.kind,
      category: input.category,
    };
    this.state.trackers.push(created);
    return created;
  }

  async sendConversionEvents(input: SendConversionEventsInput): Promise<{ received: number }> {
    this.assertAccountMatches(input.accountExternalId);
    return { received: input.events.length };
  }

  async searchTargetingOptions(input: TargetingSearchInput): Promise<TargetingOptionDomain[]> {
    this.assertAccountMatches(input.accountExternalId);
    const q = input.query.trim();
    return [
      {
        id: `${this.platform.toLowerCase()}_${input.type.toLowerCase()}_1`,
        name: `${q} Enthusiasts`,
        type: input.type,
        audienceSizeLower: 120_000,
        audienceSizeUpper: 450_000,
        path: ['Interests', 'Shopping & Fashion', `${q} Enthusiasts`],
      },
      {
        id: `${this.platform.toLowerCase()}_${input.type.toLowerCase()}_2`,
        name: `Online ${q} Shoppers`,
        type: input.type,
        audienceSizeLower: 310_000,
        audienceSizeUpper: 890_000,
        path: ['Behaviors', 'Purchase Behavior', `Online ${q} Shoppers`],
      },
    ];
  }

  async generateKeywordIdeas(input: KeywordIdeasInput): Promise<KeywordIdeaDomain[]> {
    this.assertGoogleOnly('Keyword Planner Ideas');
    this.assertAccountMatches(input.accountExternalId);
    return input.seedKeywords.flatMap((seed, idx) => [
      {
        text: `buy ${seed.toLowerCase()} online`,
        avgMonthlySearches: 4400 + idx * 800,
        competition: 'HIGH' as const,
        lowTopOfPageBidMicros: 320_000n,
        highTopOfPageBidMicros: 980_000n,
        currency: input.currency,
      },
      {
        text: `best ${seed.toLowerCase()} price`,
        avgMonthlySearches: 2900 + idx * 500,
        competition: 'MEDIUM' as const,
        lowTopOfPageBidMicros: 210_000n,
        highTopOfPageBidMicros: 640_000n,
        currency: input.currency,
      },
    ]);
  }

  async listPromotablePages(accountExternalId: string): Promise<PromotablePageDomain[]> {
    this.assertMetaOnly('Promotable Facebook Pages');
    this.assertAccountMatches(accountExternalId);
    return [
      {
        id: '104829301928374',
        name: 'Global Brand Bangladesh',
        category: 'Electronics Store',
        instagramActorId: '178414001928374',
      },
      {
        id: '104829301928999',
        name: 'Global Brand Gaming & Laptops',
        category: 'Computers & Tech',
        instagramActorId: '178414001928999',
      },
    ];
  }

  // ─── Extensions, Instant Lead Forms, Catalogs & Experiments (B.4) ───

  async createExtension(input: CreateExtensionInput): Promise<ExternalRef> {
    this.assertAccountMatches(input.accountExternalId);
    if (this.platform === 'META' && input.kind !== 'META_INSTANT_FORM') {
      throw new NotSupportedError(`Extension kind ${input.kind} is not supported on META.`);
    }
    if (this.platform === 'GOOGLE' && input.kind === 'META_INSTANT_FORM') {
      throw new NotSupportedError('META_INSTANT_FORM is not supported on GOOGLE.');
    }
    return {
      platform: this.platform,
      accountExternalId: input.accountExternalId,
      entityType: 'CAMPAIGN',
      externalId: this.nextExternalId('ext'),
    };
  }

  async fetchLeads(
    accountExternalId: string,
    formExternalId: string,
  ): Promise<LeadRecordDomain[]> {
    this.assertAccountMatches(accountExternalId);
    return [
      {
        externalId: `lead-${formExternalId}-01`,
        submittedAtIso: '2026-11-28T10:15:00.000Z',
        fieldData: [
          { name: 'full_name', values: ['Tanvir Ahmed'] },
          { name: 'email', values: ['tanvir.demo@example.com'] },
          { name: 'phone_number', values: ['+8801711000111'] },
        ],
        campaignExternalId:
          this.platform === 'META' ? 'meta-cmp-06' : 'google-cmp-02',
        adExternalId: null,
      },
      {
        externalId: `lead-${formExternalId}-02`,
        submittedAtIso: '2026-11-29T14:40:00.000Z',
        fieldData: [
          { name: 'full_name', values: ['Nusrat Jahan'] },
          { name: 'email', values: ['nusrat.demo@example.com'] },
          { name: 'phone_number', values: ['+8801819222333'] },
        ],
        campaignExternalId:
          this.platform === 'META' ? 'meta-cmp-06' : 'google-cmp-02',
        adExternalId: null,
      },
    ];
  }

  async listProductCatalogs(accountExternalId: string): Promise<ProductCatalogDomain[]> {
    this.assertAccountMatches(accountExternalId);
    return this.state.catalogs.map((c) => ({ ...c }));
  }

  async createExperiment(input: CreateExperimentInput): Promise<ExternalRef> {
    this.assertAccountMatches(input.accountExternalId);
    return {
      platform: this.platform,
      accountExternalId: input.accountExternalId,
      entityType: 'CAMPAIGN',
      externalId: this.nextExternalId('exp'),
    };
  }

  async checkConnection(): Promise<ConnectionReport> {
    const scopes =
      this.platform === 'GOOGLE'
        ? ['https://www.googleapis.com/auth/adwords']
        : ['ads_read', 'ads_management', 'business_management', 'leads_retrieval'];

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

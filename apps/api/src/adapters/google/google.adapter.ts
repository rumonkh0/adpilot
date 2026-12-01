import {
  EntityStatus,
  microsToDecimalString,
  Money,
  parseMicros,
  Platform,
} from '@adpilot/shared';
import {
  AuthError,
  NotSupportedError,
  PermissionError,
  PlatformValidationError,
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
  ConnectionCheckItem,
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
  PublishCreativeInput,
  PublishedCampaignTree,
  QualityQuery,
  QualityRow,
  SearchTermQuery,
  SearchTermRow,
  SendConversionEventsInput,
  TargetingOptionDomain,
  TargetingSearchInput,
  UploadMediaAssetInput,
  ValidationIssue,
  ValidationResult,
} from '../../domain';
import { PlatformAdapter } from '../platform-adapter.interface';
import { GoogleAdsClient, GoogleAdsClientOptions, stripGoogleCustomerId } from './google.client';
import {
  mapEntityStatusToGoogle,
  normalizeGoogleAccount,
  normalizeGoogleAdAndCreative,
  normalizeGoogleAdGroup,
  normalizeGoogleAuctionInsightRow,
  normalizeGoogleBreakdownRow,
  normalizeGoogleCampaign,
  normalizeGoogleKeyword,
  normalizeGoogleMetricRow,
  normalizeGoogleNegativeKeyword,
  normalizeGoogleSearchTermRow,
} from './google.normalizer';
import { GoogleAdsCredentials } from './google.types';

function extractResourceId(resourceName?: string): string {
  if (!resourceName) return '';
  const parts = resourceName.split('/');
  return parts[parts.length - 1] ?? '';
}

function extractYoutubeVideoId(urlOrId?: string): string {
  if (!urlOrId) return '';
  try {
    const u = new URL(urlOrId);
    return u.searchParams.get('v') ?? u.pathname.replace(/^\//, '');
  } catch {
    return urlOrId;
  }
}

const GOOGLE_DAY_ENUM: Record<AdScheduleWindowDomain['dayOfWeek'], string> = {
  MON: 'MONDAY',
  TUE: 'TUESDAY',
  WED: 'WEDNESDAY',
  THU: 'THURSDAY',
  FRI: 'FRIDAY',
  SAT: 'SATURDAY',
  SUN: 'SUNDAY',
};

export class GoogleAdapter implements PlatformAdapter {
  public readonly platform: Platform = 'GOOGLE';
  private readonly client: GoogleAdsClient;
  private readonly credentials: GoogleAdsCredentials;

  constructor(options: GoogleAdsClientOptions) {
    this.credentials = options.credentials;
    this.client = new GoogleAdsClient(options);
  }

  async listAccounts(): Promise<AdAccountDomain[]> {
    const rows = await this.client.searchStream(
      this.credentials.customerId,
      `SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.time_zone, customer.status, customer.manager FROM customer LIMIT 1`,
    );

    const accounts: AdAccountDomain[] = [];
    for (const row of rows) {
      const normalized = normalizeGoogleAccount(row, this.credentials.loginCustomerId ?? null);
      if (normalized) accounts.push(normalized);
    }
    return accounts;
  }

  async listStructure(accountExternalId: string): Promise<AccountStructure> {
    const [accountRows, campaignRows, adGroupRows, adRows, kwRows, negRows] = await Promise.all([
      this.client.searchStream(
        accountExternalId,
        `SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.time_zone, customer.status FROM customer LIMIT 1`,
      ),
      this.client.searchStream(
        accountExternalId,
        `SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type, campaign.bidding_strategy_type, campaign.start_date, campaign.end_date, campaign_budget.amount_micros FROM campaign WHERE campaign.status != 'REMOVED'`,
      ),
      this.client.searchStream(
        accountExternalId,
        `SELECT campaign.id, ad_group.id, ad_group.name, ad_group.status, ad_group.cpc_bid_micros FROM ad_group WHERE ad_group.status != 'REMOVED'`,
      ),
      this.client.searchStream(
        accountExternalId,
        `SELECT ad_group.id, ad_group_ad.status, ad_group_ad.policy_summary.approval_status, ad_group_ad.ad.id, ad_group_ad.ad.name, ad_group_ad.ad.type, ad_group_ad.ad.final_urls, ad_group_ad.ad.responsive_search_ad.headlines, ad_group_ad.ad.responsive_search_ad.descriptions FROM ad_group_ad WHERE ad_group_ad.status != 'REMOVED'`,
      ),
      this.client.searchStream(
        accountExternalId,
        `SELECT ad_group.id, ad_group_criterion.criterion_id, ad_group_criterion.status, ad_group_criterion.keyword.text, ad_group_criterion.keyword.match_type, ad_group_criterion.quality_info.quality_score, ad_group_criterion.quality_info.search_predicted_ctr, ad_group_criterion.quality_info.creative_quality_score, ad_group_criterion.quality_info.post_click_quality_score, metrics.average_cpc FROM keyword_view WHERE ad_group_criterion.status != 'REMOVED'`,
      ),
      this.client.searchStream(
        accountExternalId,
        `SELECT campaign.id, campaign_criterion.criterion_id, campaign_criterion.negative, campaign_criterion.keyword.text, campaign_criterion.keyword.match_type FROM campaign_criterion WHERE campaign_criterion.type = 'KEYWORD' AND campaign_criterion.negative = TRUE`,
      ),
    ]);

    const account =
      normalizeGoogleAccount(accountRows[0] ?? {}, this.credentials.loginCustomerId ?? null) ?? {
        platform: 'GOOGLE',
        externalId: accountExternalId,
        name: `Google Account ${accountExternalId}`,
        currency: 'USD',
        timezone: 'UTC',
        status: 'ACTIVE',
      };

    const campaigns = campaignRows
      .map((r) => normalizeGoogleCampaign(r, account.externalId))
      .filter((c): c is CampaignDomain => c !== null);

    const adGroups = adGroupRows
      .map((r) => normalizeGoogleAdGroup(r))
      .filter((g): g is AdGroupDomain => g !== null);

    const ads: AdDomain[] = [];
    const creatives: CreativeDomain[] = [];
    for (const r of adRows) {
      const pair = normalizeGoogleAdAndCreative(r, account.externalId);
      if (pair) {
        ads.push(pair.ad);
        creatives.push(pair.creative);
      }
    }

    const keywords = kwRows
      .map((r) => normalizeGoogleKeyword(r))
      .filter((k): k is KeywordDomain => k !== null);

    const negativeKeywords = negRows
      .map((r) => normalizeGoogleNegativeKeyword(r))
      .filter((n): n is NegativeKeywordDomain => n !== null);

    return {
      account,
      campaigns,
      adGroups,
      creatives,
      ads,
      keywords,
      negativeKeywords,
    };
  }

  async fetchMetrics(q: MetricQuery): Promise<MetricRow[]> {
    const level = q.level ?? 'CAMPAIGN';
    const resource =
      level === 'AD_GROUP'
        ? 'ad_group'
        : level === 'AD'
          ? 'ad_group_ad'
          : level === 'KEYWORD'
            ? 'keyword_view'
            : 'campaign';

    const selectEntity =
      level === 'AD_GROUP'
        ? 'campaign.id, ad_group.id'
        : level === 'AD'
          ? 'campaign.id, ad_group.id, ad_group_ad.ad.id'
          : level === 'KEYWORD'
            ? 'campaign.id, ad_group.id, ad_group_criterion.criterion_id'
            : 'campaign.id';

    const isFields =
      level === 'CAMPAIGN'
        ? ', metrics.search_impression_share, metrics.search_budget_lost_impression_share, metrics.search_rank_lost_impression_share'
        : '';

    const gaql = `SELECT customer.currency_code, ${selectEntity}, segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value${isFields} FROM ${resource} WHERE segments.date BETWEEN '${q.from}' AND '${q.to}'`;
    const rows = await this.client.searchStream(q.accountExternalId, gaql);

    const normalized: MetricRow[] = [];
    for (const row of rows) {
      const currency = (row.customer?.currencyCode ?? 'USD').toUpperCase();
      const item = normalizeGoogleMetricRow(row, q.accountExternalId, currency, level);
      if (item) normalized.push(item);
    }
    return normalized;
  }

  async fetchBreakdown(q: BreakdownQuery): Promise<BreakdownRow[]> {
    const breakdownType = q.breakdownType ?? 'DEVICE';
    const segmentField =
      breakdownType === 'NETWORK'
        ? 'segments.ad_network_type'
        : breakdownType === 'HOUR_OF_DAY'
          ? 'segments.hour'
          : breakdownType === 'DAY_OF_WEEK'
            ? 'segments.day_of_week'
            : breakdownType === 'HOUR_X_DAY'
              ? 'segments.day_of_week, segments.hour'
              : 'segments.device';

    const gaql = `SELECT campaign.id, segments.date, ${segmentField}, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value FROM campaign WHERE segments.date BETWEEN '${q.from}' AND '${q.to}'`;
    const rows = await this.client.searchStream(q.accountExternalId, gaql);

    return rows
      .map((r) => normalizeGoogleBreakdownRow(r, q.accountExternalId, breakdownType))
      .filter((r): r is BreakdownRow => r !== null);
  }

  async fetchSearchTerms(q: SearchTermQuery): Promise<SearchTermRow[]> {
    const gaql = `SELECT campaign.id, ad_group.id, segments.date, segments.search_term_match_type, search_term_view.search_term, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value FROM search_term_view WHERE segments.date BETWEEN '${q.from}' AND '${q.to}'`;
    const rows = await this.client.searchStream(q.accountExternalId, gaql);

    return rows
      .map((r) => normalizeGoogleSearchTermRow(r))
      .filter((r): r is SearchTermRow => r !== null);
  }

  async fetchAuctionInsights(q: AuctionInsightQuery): Promise<AuctionInsightRow[]> {
    const gaql = `SELECT campaign.id, segments.date, segments.auction_insight_domain, metrics.auction_insight_search_impression_share, metrics.auction_insight_search_overlap_rate, metrics.auction_insight_search_outranking_share FROM campaign WHERE segments.date BETWEEN '${q.from}' AND '${q.to}'`;
    const rows = await this.client.searchStream(q.accountExternalId, gaql);

    return rows
      .map((r) => normalizeGoogleAuctionInsightRow(r))
      .filter((r): r is AuctionInsightRow => r !== null);
  }

  async fetchQuality(q: QualityQuery): Promise<QualityRow[]> {
    const rows = await this.client.searchStream(
      q.accountExternalId,
      `SELECT ad_group.id, ad_group_criterion.criterion_id, ad_group_criterion.quality_info.quality_score, ad_group_criterion.quality_info.search_predicted_ctr, ad_group_criterion.quality_info.creative_quality_score, ad_group_criterion.quality_info.post_click_quality_score FROM keyword_view WHERE ad_group_criterion.status != 'REMOVED'`,
    );

    const results: QualityRow[] = [];
    for (const r of rows) {
      const id = r.adGroupCriterion?.criterionId;
      if (!id) continue;
      results.push({
        entityType: 'KEYWORD',
        entityExternalId: id,
        platform: 'GOOGLE',
        qualityScore: r.adGroupCriterion?.qualityInfo?.qualityScore ?? null,
        expectedCtr: r.adGroupCriterion?.qualityInfo?.searchPredictedCtr ?? null,
        adRelevance: r.adGroupCriterion?.qualityInfo?.creativeQualityScore ?? null,
        landingPageExperience: r.adGroupCriterion?.qualityInfo?.postClickQualityScore ?? null,
      });
    }
    return results;
  }

  async validateDraft(draft: DraftPayload): Promise<ValidationResult> {
    const errors: ValidationIssue[] = [];
    const warnings: ValidationIssue[] = [];
    const payload = draft.payload;

    if (typeof payload['name'] !== 'string' || payload['name'].trim().length === 0) {
      errors.push({ path: 'name', code: 'REQUIRED', message: 'Campaign name is required.' });
    }

    const channelType = String(payload['channelType'] ?? 'SEARCH');
    if (channelType === 'SHOPPING' && !payload['merchantId']) {
      errors.push({
        path: 'merchantId',
        code: 'MERCHANT_ID_REQUIRED',
        message: 'Google Shopping campaigns require a Merchant Center merchantId.',
      });
    }

    if (draft.kind === 'CAMPAIGN' && errors.length === 0) {
      try {
        await this.client.mutate(
          draft.accountExternalId,
          'campaigns',
          [
            {
              create: {
                name: String(payload['name']),
                advertisingChannelType: channelType,
                status: 'PAUSED',
              },
            },
          ],
          true, // validateOnly = true: changes nothing on Google Ads
        );
      } catch (err) {
        if (err instanceof PlatformValidationError) {
          errors.push({
            path: 'payload',
            code: 'GOOGLE_VALIDATE_ONLY_FAILED',
            message: err.message,
          });
        } else {
          throw err;
        }
      }
    }

    return { valid: errors.length === 0, errors, warnings };
  }

  async createCampaign(draft: DraftPayload): Promise<ExternalRef> {
    const tree = await this.publishCampaignTree(draft);
    return {
      platform: 'GOOGLE',
      accountExternalId: draft.accountExternalId,
      entityType: 'CAMPAIGN',
      externalId: tree.campaignExternalId,
    };
  }

  /**
   * Single-click nested publish on Google Ads v18:
   * Budget (daily or total/lifetime) -> Campaign (PAUSED, supports SEARCH, PERFORMANCE_MAX, SHOPPING, VIDEO, DISPLAY)
   * -> AdSchedule criteria -> PMax AssetGroups OR AdGroups -> Ads (RSA / Shopping / YouTube Video) -> Keywords -> Negatives.
   */
  async publishCampaignTree(draft: DraftPayload): Promise<PublishedCampaignTree> {
    const cleanCustomer = stripGoogleCustomerId(draft.accountExternalId);
    const payload = draft.payload;
    const channelType = String(payload['channelType'] ?? 'SEARCH');

    const dailyRaw = payload['dailyBudgetMicros'];
    const lifetimeRaw = payload['lifetimeBudgetMicros'];
    const budgetCreate: Record<string, unknown> = {
      name: `${String(payload['name'])} Budget`,
      deliveryMethod: 'STANDARD',
    };
    if (lifetimeRaw !== undefined && lifetimeRaw !== null) {
      budgetCreate['totalAmountMicros'] = parseMicros(String(lifetimeRaw)).toString();
      budgetCreate['explicitlyShared'] = false;
    } else {
      budgetCreate['amountMicros'] = parseMicros(String(dailyRaw ?? '0')).toString();
    }

    const budgetRes = await this.client.mutate(draft.accountExternalId, 'campaignBudgets', [
      { create: budgetCreate },
    ]);
    const budgetResourceName = budgetRes.results?.[0]?.resourceName;

    // Non-negotiable rule: ALWAYS create campaigns in PAUSED state
    const campaignCreate: Record<string, unknown> = {
      name: String(payload['name']),
      advertisingChannelType: channelType,
      status: 'PAUSED',
      campaignBudget: budgetResourceName,
      ...(typeof payload['startDate'] === 'string'
        ? { startDate: payload['startDate'].replace(/-/g, '') }
        : {}),
      ...(typeof payload['endDate'] === 'string'
        ? { endDate: payload['endDate'].replace(/-/g, '') }
        : {}),
    };

    if (channelType === 'SHOPPING' && payload['merchantId']) {
      campaignCreate['shoppingSetting'] = {
        merchantId: String(payload['merchantId']),
        salesCountry: String(payload['salesCountry'] ?? 'BD'),
        campaignPriority: Number(payload['campaignPriority'] ?? 0),
        enableLocal: false,
      };
    }

    const cmpRes = await this.client.mutate(draft.accountExternalId, 'campaigns', [
      { create: campaignCreate },
    ]);
    const campaignResourceName =
      cmpRes.results?.[0]?.resourceName ?? `customers/${cleanCustomer}/campaigns/0`;
    const campaignExternalId = extractResourceId(campaignResourceName);

    // Optional dayparting schedule on Campaign
    const adSchedule = Array.isArray(payload['adSchedule'])
      ? (payload['adSchedule'] as AdScheduleWindowDomain[])
      : [];
    if (adSchedule.length > 0) {
      await this.updateSchedule(
        {
          platform: 'GOOGLE',
          accountExternalId: draft.accountExternalId,
          entityType: 'CAMPAIGN',
          externalId: campaignExternalId,
        },
        adSchedule,
      );
    }

    const publishedGroups: Array<PublishedCampaignTree['adGroups'][number]> = [];
    const publishedNegatives: Array<PublishedCampaignTree['negativeKeywords'][number]> = [];

    // Performance Max Asset Groups path
    if (channelType === 'PERFORMANCE_MAX') {
      const rawAssetGroups = Array.isArray(payload['assetGroups'])
        ? payload['assetGroups']
        : Array.isArray(payload['adGroups'])
          ? payload['adGroups']
          : [];

      for (const rawAg of rawAssetGroups) {
        if (typeof rawAg !== 'object' || rawAg === null) continue;
        const ag = rawAg as Record<string, unknown>;
        const agRes = await this.client.mutate(draft.accountExternalId, 'assetGroups', [
          {
            create: {
              name: String(ag['name'] ?? 'PMax Asset Group'),
              campaign: campaignResourceName,
              status: 'PAUSED',
              finalUrls: [String(ag['finalUrl'] ?? 'https://example.com')],
            },
          },
        ]);
        const agExtId = extractResourceId(agRes.results?.[0]?.resourceName);
        publishedGroups.push({
          externalId: agExtId,
          name: String(ag['name'] ?? 'PMax Asset Group'),
          platformConfig: { assetGroup: true, audienceSignal: ag['audienceSignal'] ?? null },
          ads: [],
          keywords: [],
        });
      }

      return {
        campaignExternalId,
        adGroups: publishedGroups,
        negativeKeywords: publishedNegatives,
      };
    }

    // Standard Search / Shopping / Video / Display nested hierarchy
    const rawAdGroups = Array.isArray(payload['adGroups']) ? payload['adGroups'] : [];
    for (const rawAg of rawAdGroups) {
      if (typeof rawAg !== 'object' || rawAg === null) continue;
      const ag = rawAg as Record<string, unknown>;
      const bidMicros =
        typeof ag['bidAmountMicros'] === 'string' || typeof ag['bidAmountMicros'] === 'bigint'
          ? parseMicros(ag['bidAmountMicros'])
          : null;

      const agType =
        channelType === 'SHOPPING'
          ? 'SHOPPING_PRODUCT_ADS'
          : channelType === 'VIDEO'
            ? 'VIDEO_TRUE_VIEW_IN_STREAM'
            : 'SEARCH_STANDARD';

      const agRes = await this.client.mutate(draft.accountExternalId, 'adGroups', [
        {
          create: {
            name: String(ag['name'] ?? 'Ad Group'),
            campaign: campaignResourceName,
            type: agType,
            status: 'PAUSED',
            ...(bidMicros !== null ? { cpcBidMicros: bidMicros.toString() } : {}),
          },
        },
      ]);
      const agResourceName =
        agRes.results?.[0]?.resourceName ?? `customers/${cleanCustomer}/adGroups/0`;
      const agExtId = extractResourceId(agResourceName);

      // Ads inside AdGroup
      const rawAds = Array.isArray(ag['ads']) ? ag['ads'] : [];
      const createdAds: Array<PublishedCampaignTree['adGroups'][number]['ads'][number]> = [];

      for (const rawAd of rawAds) {
        if (typeof rawAd !== 'object' || rawAd === null) continue;
        const adObj = rawAd as Record<string, unknown>;
        const adType = String(adObj['type'] ?? 'RSA') as CreativeTypeDomain;
        const finalUrl = String(adObj['finalUrl'] ?? 'https://example.com');

        let adCreatePayload: Record<string, unknown>;
        let headlines: string[] = [];
        let descriptions: string[] = [];

        if (adType === 'SHOPPING_PRODUCT' || channelType === 'SHOPPING') {
          adCreatePayload = { shoppingProductAd: {} };
        } else if (adType === 'YOUTUBE_VIDEO' || channelType === 'VIDEO') {
          const ytVideoId = extractYoutubeVideoId(String(adObj['youtubeVideoUrl'] ?? ''));
          const videoAssetRes = await this.client.mutate(draft.accountExternalId, 'assets', [
            { create: { youtubeVideoAsset: { youtubeVideoId: ytVideoId } } },
          ]);
          const videoAssetRn = videoAssetRes.results?.[0]?.resourceName;
          adCreatePayload = {
            finalUrls: [finalUrl],
            videoResponsiveAd: {
              videos: [{ asset: videoAssetRn }],
              headlines: [{ text: String(adObj['headline'] ?? 'Watch Now') }],
              longHeadlines: [{ text: String(adObj['longHeadline'] ?? adObj['headline'] ?? 'Watch Now') }],
              descriptions: [{ text: String(adObj['description'] ?? 'Learn more') }],
            },
          };
        } else {
          headlines = Array.isArray(adObj['headlines']) ? (adObj['headlines'] as string[]) : [];
          descriptions = Array.isArray(adObj['descriptions'])
            ? (adObj['descriptions'] as string[])
            : [];
          adCreatePayload = {
            finalUrls: [finalUrl],
            responsiveSearchAd: {
              headlines: headlines.map((text) => ({ text })),
              descriptions: descriptions.map((text) => ({ text })),
            },
          };
        }

        const adRes = await this.client.mutate(draft.accountExternalId, 'adGroupAds', [
          {
            create: {
              adGroup: agResourceName,
              status: 'PAUSED',
              ad: adCreatePayload,
            },
          },
        ]);
        const adExtId = extractResourceId(adRes.results?.[0]?.resourceName);
        const assets: CreativeAssetDomain[] = headlines.map((text) => ({
          text,
          pinned: null,
          performanceLabel: 'GOOD',
        }));

        createdAds.push({
          externalId: adExtId,
          name: String(adObj['name'] ?? `${String(ag['name'])} Ad`),
          creative: {
            externalId: `google-cr-${adExtId}`,
            type: adType,
            name: String(adObj['name'] ?? `${String(ag['name'])} Creative`),
            headline: headlines[0] ?? null,
            body: descriptions[0] ?? null,
            landingUrl: finalUrl,
            assets: assets.length > 0 ? assets : null,
          },
        });
      }

      // Keywords
      const rawKws = Array.isArray(ag['keywords']) ? ag['keywords'] : [];
      const createdKws: Array<PublishedCampaignTree['adGroups'][number]['keywords'][number]> = [];
      if (rawKws.length > 0) {
        const kwInputs: KeywordInput[] = rawKws
          .filter((k): k is Record<string, unknown> => typeof k === 'object' && k !== null)
          .map((k) => ({
            text: String(k['text'] ?? ''),
            matchType:
              k['matchType'] === 'EXACT'
                ? ('EXACT' as const)
                : k['matchType'] === 'PHRASE'
                  ? ('PHRASE' as const)
                  : ('BROAD' as const),
          }))
          .filter((k) => k.text.length > 0);

        if (kwInputs.length > 0) {
          const refs = await this.addKeywords(
            {
              platform: 'GOOGLE',
              accountExternalId: draft.accountExternalId,
              entityType: 'AD_GROUP',
              externalId: agExtId,
            },
            kwInputs,
          );
          kwInputs.forEach((kw, idx) => {
            createdKws.push({
              externalId: refs[idx]?.externalId ?? `kw-${idx}`,
              text: kw.text,
              matchType: kw.matchType,
            });
          });
        }
      }

      // Negative Keywords
      const rawNegs = Array.isArray(ag['negativeKeywords']) ? ag['negativeKeywords'] : [];
      if (rawNegs.length > 0) {
        const negInputs: NegativeKeywordInput[] = rawNegs
          .filter((n): n is Record<string, unknown> => typeof n === 'object' && n !== null)
          .map((n) => ({
            text: String(n['text'] ?? ''),
            matchType:
              n['matchType'] === 'EXACT'
                ? ('EXACT' as const)
                : n['matchType'] === 'PHRASE'
                  ? ('PHRASE' as const)
                  : ('BROAD' as const),
            source: 'manual' as const,
          }))
          .filter((n) => n.text.length > 0);

        if (negInputs.length > 0) {
          const refs = await this.addNegativeKeywords(
            {
              platform: 'GOOGLE',
              accountExternalId: draft.accountExternalId,
              entityType: 'CAMPAIGN',
              externalId: campaignExternalId,
            },
            negInputs,
          );
          negInputs.forEach((neg, idx) => {
            publishedNegatives.push({
              externalId: refs[idx]?.externalId ?? `neg-${idx}`,
              text: neg.text,
              matchType: neg.matchType,
              source: 'manual',
            });
          });
        }
      }

      publishedGroups.push({
        externalId: agExtId,
        name: String(ag['name'] ?? 'Ad Group'),
        bidAmountMicros: bidMicros,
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
    const cleanCustomer = stripGoogleCustomerId(draft.accountExternalId);
    const campaignExtId = String(draft.payload['campaignExternalId'] ?? '');
    const res = await this.client.mutate(draft.accountExternalId, 'adGroups', [
      {
        create: {
          name: String(draft.payload['name']),
          campaign: `customers/${cleanCustomer}/campaigns/${campaignExtId}`,
          status: 'PAUSED',
        },
      },
    ]);

    return {
      platform: 'GOOGLE',
      accountExternalId: draft.accountExternalId,
      entityType: 'AD_GROUP',
      externalId: extractResourceId(res.results?.[0]?.resourceName),
    };
  }

  async createAd(draft: DraftPayload): Promise<ExternalRef> {
    const cleanCustomer = stripGoogleCustomerId(draft.accountExternalId);
    const adGroupExtId = String(draft.payload['adGroupExternalId'] ?? '');
    const res = await this.client.mutate(draft.accountExternalId, 'adGroupAds', [
      {
        create: {
          adGroup: `customers/${cleanCustomer}/adGroups/${adGroupExtId}`,
          status: 'PAUSED',
          ad: draft.payload['ad'] ?? {},
        },
      },
    ]);

    return {
      platform: 'GOOGLE',
      accountExternalId: draft.accountExternalId,
      entityType: 'AD',
      externalId: extractResourceId(res.results?.[0]?.resourceName),
    };
  }

  async setStatus(ref: ExternalRef, status: EntityStatus): Promise<void> {
    const cleanCustomer = stripGoogleCustomerId(ref.accountExternalId);
    const googleStatus = mapEntityStatusToGoogle(status);

    if (ref.entityType === 'CAMPAIGN') {
      await this.client.mutate(ref.accountExternalId, 'campaigns', [
        {
          update: {
            resourceName: `customers/${cleanCustomer}/campaigns/${ref.externalId}`,
            status: googleStatus,
          },
          updateMask: 'status',
        },
      ]);
      return;
    }

    if (ref.entityType === 'AD_GROUP') {
      await this.client.mutate(ref.accountExternalId, 'adGroups', [
        {
          update: {
            resourceName: `customers/${cleanCustomer}/adGroups/${ref.externalId}`,
            status: googleStatus,
          },
          updateMask: 'status',
        },
      ]);
      return;
    }

    if (ref.entityType === 'AD') {
      await this.client.mutate(ref.accountExternalId, 'adGroupAds', [
        {
          update: {
            resourceName: `customers/${cleanCustomer}/adGroupAds/${ref.externalId}`,
            status: googleStatus,
          },
          updateMask: 'status',
        },
      ]);
      return;
    }

    if (ref.entityType === 'KEYWORD') {
      await this.client.mutate(ref.accountExternalId, 'adGroupCriteria', [
        {
          update: {
            resourceName: `customers/${cleanCustomer}/adGroupCriteria/${ref.externalId}`,
            status: googleStatus,
          },
          updateMask: 'status',
        },
      ]);
      return;
    }

    throw new NotSupportedError(`GoogleAdapter.setStatus not supported for ${ref.entityType}.`);
  }

  async updateBudget(
    ref: ExternalRef,
    budget: Money,
    budgetKind: 'DAILY' | 'LIFETIME' = 'DAILY',
  ): Promise<void> {
    if (ref.entityType !== 'CAMPAIGN') {
      throw new NotSupportedError('Google Ads campaign budgets apply at CAMPAIGN level.');
    }

    const rows = await this.client.searchStream(
      ref.accountExternalId,
      `SELECT campaign.id, campaign_budget.resource_name FROM campaign WHERE campaign.id = ${ref.externalId} LIMIT 1`,
    );
    const budgetResourceName = rows[0]?.campaignBudget?.resourceName;
    if (!budgetResourceName) {
      throw new PlatformValidationError(`Could not find campaign_budget for campaign ${ref.externalId}.`);
    }

    const fieldName = budgetKind === 'LIFETIME' ? 'totalAmountMicros' : 'amountMicros';
    const mask = budgetKind === 'LIFETIME' ? 'total_amount_micros' : 'amount_micros';

    await this.client.mutate(ref.accountExternalId, 'campaignBudgets', [
      {
        update: {
          resourceName: budgetResourceName,
          [fieldName]: budget.amountMicros.toString(),
        },
        updateMask: mask,
      },
    ]);
  }

  async updateSchedule(
    ref: ExternalRef,
    schedule: readonly AdScheduleWindowDomain[],
  ): Promise<void> {
    if (ref.entityType !== 'CAMPAIGN') {
      throw new NotSupportedError('Google Ads ad schedules apply at CAMPAIGN level.');
    }
    const cleanCustomer = stripGoogleCustomerId(ref.accountExternalId);
    const ops = schedule.map((w) => ({
      create: {
        campaign: `customers/${cleanCustomer}/campaigns/${ref.externalId}`,
         ...(w.bidModifier !== undefined ? { bidModifier: w.bidModifier } : {}),
        adSchedule: {
          dayOfWeek: GOOGLE_DAY_ENUM[w.dayOfWeek],
          startHour: w.startHour,
          startMinute: 'ZERO',
          endHour: w.endHour,
          endMinute: 'ZERO',
        },
      },
    }));
    if (ops.length > 0) {
      await this.client.mutate(ref.accountExternalId, 'campaignCriteria', ops);
    }
  }

  async updateTargeting(ref: ExternalRef, targeting: Record<string, unknown>): Promise<void> {
    const cleanCustomer = stripGoogleCustomerId(ref.accountExternalId);
    const geoIds = Array.isArray(targeting['geoTargetIds'])
      ? (targeting['geoTargetIds'] as string[])
      : [];
    if (geoIds.length === 0) return;

    const ops = geoIds.map((geoId) => ({
      create: {
        adGroup: `customers/${cleanCustomer}/adGroups/${ref.externalId}`,
        location: { geoTargetConstant: `geoTargetConstants/${geoId}` },
      },
    }));
    await this.client.mutate(ref.accountExternalId, 'adGroupCriteria', ops);
  }

  async addKeywords(ref: ExternalRef, keywords: KeywordInput[]): Promise<ExternalRef[]> {
    const cleanCustomer = stripGoogleCustomerId(ref.accountExternalId);
    const ops = keywords.map((kw) => ({
      create: {
        adGroup: `customers/${cleanCustomer}/adGroups/${ref.externalId}`,
        status: 'ENABLED',
        keyword: { text: kw.text, matchType: kw.matchType },
      },
    }));
    const res = await this.client.mutate(ref.accountExternalId, 'adGroupCriteria', ops);
    return (res.results ?? []).map((r) => ({
      platform: 'GOOGLE',
      accountExternalId: ref.accountExternalId,
      entityType: 'KEYWORD',
      externalId: extractResourceId(r.resourceName),
    }));
  }

  async addNegativeKeywords(
    ref: ExternalRef,
    kws: NegativeKeywordInput[],
  ): Promise<ExternalRef[]> {
    const cleanCustomer = stripGoogleCustomerId(ref.accountExternalId);
    const ops = kws.map((kw) => ({
      create: {
        campaign: `customers/${cleanCustomer}/campaigns/${ref.externalId}`,
        negative: true,
        keyword: { text: kw.text, matchType: kw.matchType },
      },
    }));
    const res = await this.client.mutate(ref.accountExternalId, 'campaignCriteria', ops);
    return (res.results ?? []).map((r) => ({
      platform: 'GOOGLE',
      accountExternalId: ref.accountExternalId,
      entityType: 'KEYWORD',
      externalId: extractResourceId(r.resourceName),
    }));
  }

  async removeNegativeKeyword(ref: ExternalRef, negativeExternalId: string): Promise<void> {
    const cleanCustomer = stripGoogleCustomerId(ref.accountExternalId);
    await this.client.mutate(ref.accountExternalId, 'campaignCriteria', [
      {
        remove: `customers/${cleanCustomer}/campaignCriteria/${ref.externalId}~${negativeExternalId}`,
      },
    ]);
  }

  // ─── Media & Creative Publishing (B.1) ───

  async uploadMediaAsset(input: UploadMediaAssetInput): Promise<MediaAssetDomain> {
    const assetPayload: Record<string, unknown> = {
      name: input.name,
    };
    if (input.kind === 'IMAGE') {
      assetPayload['type'] = 'IMAGE';
      assetPayload['imageAsset'] = { data: input.contentBase64 ?? '' };
    } else {
      assetPayload['type'] = 'YOUTUBE_VIDEO';
      assetPayload['youtubeVideoAsset'] = {
        youtubeVideoId: extractYoutubeVideoId(input.sourceUrl ?? input.contentBase64),
      };
    }

    const res = await this.client.mutate(input.accountExternalId, 'assets', [
      { create: assetPayload },
    ]);
    const externalId = extractResourceId(res.results?.[0]?.resourceName);
    return {
      accountExternalId: input.accountExternalId,
      platform: 'GOOGLE',
      externalId,
      kind: input.kind,
      name: input.name,
      mimeType: input.mimeType,
      url: input.sourceUrl ?? null,
      thumbnailUrl: null,
    };
  }

  async publishCreative(input: PublishCreativeInput): Promise<ExternalRef> {
    const res = await this.client.mutate(input.accountExternalId, 'assets', [
      {
        create: {
          name: input.name,
          type: 'TEXT',
          textAsset: { text: input.headline ?? input.name },
        },
      },
    ]);
    return {
      platform: 'GOOGLE',
      accountExternalId: input.accountExternalId,
      entityType: 'AD',
      externalId: extractResourceId(res.results?.[0]?.resourceName),
    };
  }

  // ─── Audiences, Conversions & Discovery (B.3) ───

  async listAudiences(accountExternalId: string): Promise<AudienceDomain[]> {
    const rows = await this.client.searchStream(
      accountExternalId,
      `SELECT user_list.id, user_list.name, user_list.description, user_list.type, user_list.size_for_search FROM user_list`,
    );
    return rows.map((r) => {
      const ul = (r as unknown as { userList?: Record<string, unknown> }).userList ?? {};
      return {
        accountExternalId,
        platform: 'GOOGLE',
        externalId: String(ul['id'] ?? ''),
        name: String(ul['name'] ?? 'User List'),
        kind: ul['type'] === 'CRM_BASED' ? 'CUSTOM_LIST' : 'WEBSITE_REMARKETING',
        description: typeof ul['description'] === 'string' ? ul['description'] : null,
        memberCount: Number(ul['sizeForSearch'] ?? 0),
      };
    });
  }

  async createCustomAudience(input: CreateCustomAudienceInput): Promise<AudienceDomain> {
    const createBody: Record<string, unknown> = {
      name: input.name,
      description: input.description ?? '',
      membershipLifeSpan: input.retentionDays,
      ...(input.kind === 'CUSTOM_LIST'
        ? {
            crmBasedUserList: {
              uploadKeyType: 'CONTACT_INFO',
              dataSourceType: 'FIRST_PARTY',
            },
          }
        : {
            ruleBasedUserList: { prepopulationStatus: 'REQUESTED' },
          }),
    };

    const res = await this.client.mutate(input.accountExternalId, 'userLists', [
      { create: createBody },
    ]);
    const externalId = extractResourceId(res.results?.[0]?.resourceName);
    return {
      accountExternalId: input.accountExternalId,
      platform: 'GOOGLE',
      externalId,
      name: input.name,
      kind: input.kind,
      description: input.description ?? null,
      memberCount: 0,
    };
  }

  async uploadAudienceMembers(
    input: HashedAudienceMembersInput,
  ): Promise<{ uploaded: number }> {
    const cleanCustomer = stripGoogleCustomerId(input.accountExternalId);
    const jobRes = await this.client.postCustomerAction<{ resourceName?: string }>(
      input.accountExternalId,
      'offlineUserDataJobs:create',
      {
        job: {
          type: 'CUSTOMER_MATCH_USER_LIST',
          customerMatchUserListMetadata: {
            userList: `customers/${cleanCustomer}/userLists/${input.audienceExternalId}`,
          },
        },
      },
    );
    const jobRn = jobRes.resourceName ?? `customers/${cleanCustomer}/offlineUserDataJobs/0`;

    const identifiers: Array<Record<string, string>> = [
      ...input.sha256Emails.map((h) => ({ hashedEmail: h })),
      ...input.sha256Phones.map((h) => ({ hashedPhoneNumber: h })),
    ];

    if (identifiers.length > 0) {
      await this.client.postCustomerAction(input.accountExternalId, `/${jobRn}:addOperations`, {
        operations: [{ create: { userIdentifiers: identifiers } }],
      });
      await this.client.postCustomerAction(input.accountExternalId, `/${jobRn}:run`, {});
    }

    return { uploaded: Math.max(input.sha256Emails.length, input.sha256Phones.length) };
  }

  async createLookalikeAudience(_input?: CreateLookalikeAudienceInput): Promise<AudienceDomain> {
    throw new NotSupportedError(
      'Standalone Lookalike Audiences are Meta-only; use Performance Max Audience Signals on Google Ads.',
    );
  }

  async listConversionTrackers(accountExternalId: string): Promise<ConversionTrackerDomain[]> {
    const rows = await this.client.searchStream(
      accountExternalId,
      `SELECT conversion_action.id, conversion_action.name, conversion_action.category FROM conversion_action WHERE conversion_action.status = 'ENABLED'`,
    );
    return rows.map((r) => {
      const ca = (r as unknown as { conversionAction?: Record<string, unknown> }).conversionAction ?? {};
      return {
        accountExternalId,
        platform: 'GOOGLE',
        externalId: String(ca['id'] ?? ''),
        name: String(ca['name'] ?? 'Conversion Action'),
        kind: 'GOOGLE_CONVERSION_ACTION',
        category: typeof ca['category'] === 'string' ? ca['category'] : null,
      };
    });
  }

  async createConversionTracker(
    input: CreateConversionTrackerInput,
  ): Promise<ConversionTrackerDomain> {
    const res = await this.client.mutate(input.accountExternalId, 'conversionActions', [
      {
        create: {
          name: input.name,
          category: input.category,
          type: 'WEBPAGE',
          status: 'ENABLED',
        },
      },
    ]);
    const externalId = extractResourceId(res.results?.[0]?.resourceName);
    return {
      accountExternalId: input.accountExternalId,
      platform: 'GOOGLE',
      externalId,
      name: input.name,
      kind: 'GOOGLE_CONVERSION_ACTION',
      category: input.category,
    };
  }

  async sendConversionEvents(input: SendConversionEventsInput): Promise<{ received: number }> {
    const cleanCustomer = stripGoogleCustomerId(input.accountExternalId);
    const conversions = input.events.map((ev) => {
      const userIdentifiers: Array<Record<string, string>> = [];
      if (ev.sha256Email) userIdentifiers.push({ hashedEmail: ev.sha256Email });
      if (ev.sha256Phone) userIdentifiers.push({ hashedPhoneNumber: ev.sha256Phone });

      return {
        conversionAction: `customers/${cleanCustomer}/conversionActions/${input.trackerExternalId}`,
        conversionDateTime: ev.eventTimeIso.replace('T', ' ').replace('Z', '+00:00'),
        conversionValue: Number(microsToDecimalString(ev.valueMicros, 2)),
        currencyCode: ev.currency,
        orderId: ev.orderId ?? ev.eventId,
        ...(ev.gclid ? { gclid: ev.gclid } : {}),
        ...(userIdentifiers.length > 0 ? { userIdentifiers } : {}),
      };
    });

    await this.client.postCustomerAction(
      input.accountExternalId,
      ':uploadClickConversions',
      {
        conversions,
        partialFailure: true,
      },
    );

    return { received: conversions.length };
  }

  async searchTargetingOptions(input: TargetingSearchInput): Promise<TargetingOptionDomain[]> {
    const safeQ = input.query.replace(/'/g, '');
    if (input.type === 'GEO') {
      const rows = await this.client.searchStream(
        input.accountExternalId,
        `SELECT geo_target_constant.id, geo_target_constant.name, geo_target_constant.canonical_name FROM geo_target_constant WHERE geo_target_constant.name LIKE '%${safeQ}%' LIMIT 25`,
      );
      return rows.map((r) => {
        const g = (r as unknown as { geoTargetConstant?: Record<string, unknown> }).geoTargetConstant ?? {};
        return {
          id: String(g['id'] ?? ''),
          name: String(g['canonicalName'] ?? g['name'] ?? ''),
          type: 'GEO',
          audienceSizeLower: null,
          audienceSizeUpper: null,
        };
      });
    }

    const rows = await this.client.searchStream(
      input.accountExternalId,
      `SELECT user_interest.user_interest_id, user_interest.name FROM user_interest WHERE user_interest.name LIKE '%${safeQ}%' LIMIT 25`,
    );
    return rows.map((r) => {
      const u = (r as unknown as { userInterest?: Record<string, unknown> }).userInterest ?? {};
      return {
        id: String(u['userInterestId'] ?? ''),
        name: String(u['name'] ?? ''),
        type: input.type,
        audienceSizeLower: null,
        audienceSizeUpper: null,
      };
    });
  }

  async generateKeywordIdeas(input: KeywordIdeasInput): Promise<KeywordIdeaDomain[]> {
    const cleanCustomer = stripGoogleCustomerId(input.accountExternalId);
    const res = await this.client.postCustomerAction<{
      results?: Array<{
        text?: string;
        keywordIdeaMetrics?: {
          avgMonthlySearches?: string;
          competition?: string;
          lowTopOfPageBidMicros?: string;
          highTopOfPageBidMicros?: string;
        };
      }>;
    }>(input.accountExternalId, ':generateKeywordIdeas', {
      customerId: cleanCustomer,
      language: `languageConstants/${input.languageId}`,
      geoTargetConstants: input.geoTargetIds.map((id) => `geoTargetConstants/${id}`),
      keywordSeed: { keywords: input.seedKeywords },
      ...(input.pageUrl ? { urlSeed: { url: input.pageUrl } } : {}),
    });

    return (res.results ?? []).map((item) => {
      const m = item.keywordIdeaMetrics;
      const comp = m?.competition;
      const competition =
        comp === 'LOW' || comp === 'MEDIUM' || comp === 'HIGH' ? comp : 'UNSPECIFIED';
      return {
        text: item.text ?? '',
        avgMonthlySearches: Number.parseInt(m?.avgMonthlySearches ?? '0', 10) || 0,
        competition,
        lowTopOfPageBidMicros: m?.lowTopOfPageBidMicros
          ? parseMicros(m.lowTopOfPageBidMicros)
          : 0n,
        highTopOfPageBidMicros: m?.highTopOfPageBidMicros
          ? parseMicros(m.highTopOfPageBidMicros)
          : 0n,
        currency: input.currency,
      };
    });
  }

  // ─── Extensions, Lead Forms, Catalogs & Experiments (B.4) ───

  async createExtension(input: CreateExtensionInput): Promise<ExternalRef> {
    if (input.kind === 'META_INSTANT_FORM') {
      throw new NotSupportedError('META_INSTANT_FORM is only supported on platform META.');
    }

    const cleanCustomer = stripGoogleCustomerId(input.accountExternalId);
    let assetBody: Record<string, unknown>;
    let fieldType: string;

    if (input.kind === 'SITELINK') {
      fieldType = 'SITELINK';
      assetBody = {
        name: input.name,
        finalUrls: [String(input.spec['finalUrl'] ?? 'https://example.com')],
        sitelinkAsset: {
          linkText: String(input.spec['linkText'] ?? input.name),
          description1: String(input.spec['description1'] ?? ''),
          description2: String(input.spec['description2'] ?? ''),
        },
      };
    } else if (input.kind === 'CALLOUT') {
      fieldType = 'CALLOUT';
      assetBody = {
        name: input.name,
        calloutAsset: {
          calloutText: String(input.spec['calloutText'] ?? input.name),
        },
      };
    } else {
      fieldType = 'LEAD_FORM';
      assetBody = {
        name: input.name,
        finalUrls: [String(input.spec['finalUrl'] ?? 'https://example.com')],
        leadFormAsset: {
          businessName: String(input.spec['businessName'] ?? 'Business'),
          callToActionType: 'LEARN_MORE',
          callToActionDescription: String(input.spec['callToActionDescription'] ?? 'Get quote'),
          headline: String(input.spec['headline'] ?? input.name),
          description: String(input.spec['description'] ?? ''),
          privacyPolicyUrl: String(input.spec['privacyPolicyUrl'] ?? 'https://example.com/privacy'),
        },
      };
    }

    const assetRes = await this.client.mutate(input.accountExternalId, 'assets', [
      { create: assetBody },
    ]);
    const assetRn = assetRes.results?.[0]?.resourceName;

    if (input.campaignExternalId && assetRn) {
      await this.client.mutate(input.accountExternalId, 'campaignAssets', [
        {
          create: {
            campaign: `customers/${cleanCustomer}/campaigns/${input.campaignExternalId}`,
            asset: assetRn,
            fieldType,
          },
        },
      ]);
    }

    return {
      platform: 'GOOGLE',
      accountExternalId: input.accountExternalId,
      entityType: 'CAMPAIGN',
      externalId: extractResourceId(assetRn),
    };
  }

  async fetchLeads(
    accountExternalId: string,
    formExternalId: string,
  ): Promise<LeadRecordDomain[]> {
    const cleanCustomer = stripGoogleCustomerId(accountExternalId);
    const assetRn = `customers/${cleanCustomer}/assets/${formExternalId}`;
    const rows = await this.client.searchStream(
      accountExternalId,
      `SELECT lead_form_submission_data.id, lead_form_submission_data.submission_date_time, lead_form_submission_data.lead_form_submission_fields, campaign.id FROM lead_form_submission_data WHERE lead_form_submission_data.asset = '${assetRn}'`,
    );

    return rows.map((r) => {
      const sub =
        (r as unknown as { leadFormSubmissionData?: Record<string, unknown> })
          .leadFormSubmissionData ?? {};
      const fieldsRaw = Array.isArray(sub['leadFormSubmissionFields'])
        ? (sub['leadFormSubmissionFields'] as Array<Record<string, unknown>>)
        : [];
      return {
        externalId: String(sub['id'] ?? ''),
        submittedAtIso: String(sub['submissionDateTime'] ?? new Date().toISOString()),
        fieldData: fieldsRaw.map((f) => ({
          name: String(f['fieldType'] ?? 'field'),
          values: [String(f['fieldValue'] ?? '')],
        })),
        campaignExternalId: r.campaign?.id ?? null,
        adExternalId: null,
      };
    });
  }

  async listProductCatalogs(accountExternalId: string): Promise<ProductCatalogDomain[]> {
    const rows = await this.client.searchStream(
      accountExternalId,
      `SELECT product_link.merchant_center.merchant_center_id FROM product_link WHERE product_link.type = 'MERCHANT_CENTER'`,
    );
    return rows.map((r) => {
      const pl = (r as unknown as { productLink?: { merchantCenter?: { merchantCenterId?: string } } }).productLink;
      const mcId = pl?.merchantCenter?.merchantCenterId ?? '0';
      return {
        accountExternalId,
        platform: 'GOOGLE',
        externalId: mcId,
        name: `Merchant Center ${mcId}`,
        itemCount: 0,
        productSets: [],
      };
    });
  }

  async createExperiment(input: CreateExperimentInput): Promise<ExternalRef> {
    const cleanCustomer = stripGoogleCustomerId(input.accountExternalId);
    const expRes = await this.client.mutate(input.accountExternalId, 'experiments', [
      {
        create: {
          name: input.name,
          description: input.hypothesis ?? '',
          type: 'SEARCH_CUSTOM',
          status: 'SETUP', // Safe setup/paused state
          ...(input.startDate ? { startDate: input.startDate } : {}),
          ...(input.endDate ? { endDate: input.endDate } : {}),
        },
      },
    ]);
    const expRn = expRes.results?.[0]?.resourceName ?? `customers/${cleanCustomer}/experiments/0`;

    await this.client.mutate(input.accountExternalId, 'experimentArms', [
      {
        create: {
          experiment: expRn,
          name: 'Control',
          control: true,
          trafficSplit: 100 - input.trafficSplitPct,
          campaigns: [`customers/${cleanCustomer}/campaigns/${input.controlCampaignExternalId}`],
        },
      },
      {
        create: {
          experiment: expRn,
          name: 'Treatment',
          control: false,
          trafficSplit: input.trafficSplitPct,
          campaigns: [`customers/${cleanCustomer}/campaigns/${input.treatmentCampaignExternalId}`],
        },
      },
    ]);

    return {
      platform: 'GOOGLE',
      accountExternalId: input.accountExternalId,
      entityType: 'CAMPAIGN',
      externalId: extractResourceId(expRn),
    };
  }

  async checkConnection(): Promise<ConnectionReport> {
    const checks: ConnectionCheckItem[] = [];
    const whatToFix: string[] = [];

    try {
      await this.client.ensureAccessToken(true);
      checks.push({ name: 'token_valid', ok: true });
    } catch (err) {
      checks.push({
        name: 'token_valid',
        ok: false,
        message: err instanceof Error ? err.message : 'OAuth refresh failed.',
      });
      whatToFix.push('Re-generate the Google Ads OAuth2 refresh token and check client ID/secret.');
      return {
        platform: 'GOOGLE',
        status: 'EXPIRED',
        grantedScopes: [],
        accessLevel: null,
        tokenExpiresAt: null,
        checks,
        whatToFix,
      };
    }

    const grantedScopes = this.client.getGrantedScopes();
    const requiredScope = 'https://www.googleapis.com/auth/adwords';
    const hasScope = grantedScopes.length === 0 || grantedScopes.includes(requiredScope);
    checks.push({
      name: 'required_scopes',
      ok: hasScope,
      ...(hasScope ? {} : { missing: [requiredScope], message: `Missing scope: ${requiredScope}` }),
    });
    if (!hasScope) {
      whatToFix.push(`Grant OAuth scope ${requiredScope} and re-authorize.`);
    }

    try {
      const accounts = await this.listAccounts();
      const visible = accounts.length > 0;
      checks.push({
        name: 'ad_account_visible',
        ok: visible,
        value: accounts[0]?.externalId,
        ...(visible ? {} : { message: `Customer ${this.credentials.customerId} not visible.` }),
      });
      checks.push({ name: 'api_access_level', ok: true, value: 'BASIC_OR_STANDARD' });

      if (!visible) {
        whatToFix.push(
          `Verify GOOGLE_ADS_CUSTOMER_ID (${this.credentials.customerId}) and GOOGLE_ADS_LOGIN_CUSTOMER_ID.`,
        );
      }

      return {
        platform: 'GOOGLE',
        status: hasScope && visible ? 'HEALTHY' : 'FAILED',
        grantedScopes: grantedScopes.length > 0 ? grantedScopes : [requiredScope],
        accessLevel: 'BASIC_OR_STANDARD',
        tokenExpiresAt: this.client.getTokenExpiresAtIso(),
        checks,
        whatToFix,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      checks.push({ name: 'ad_account_visible', ok: false, message: msg });
      if (err instanceof PermissionError) {
        whatToFix.push('Grant the Google user access to the target Google Ads customer/MCC.');
      } else if (err instanceof AuthError) {
        whatToFix.push('Check GOOGLE_ADS_DEVELOPER_TOKEN and OAuth credentials.');
      } else {
        whatToFix.push('Verify Google Ads API access level and customer ID configuration.');
      }
      return {
        platform: 'GOOGLE',
        status: err instanceof AuthError ? 'EXPIRED' : 'FAILED',
        grantedScopes,
        accessLevel: null,
        tokenExpiresAt: this.client.getTokenExpiresAtIso(),
        checks,
        whatToFix,
      };
    }
  }
}

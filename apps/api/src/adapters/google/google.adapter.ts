import {
  DayOfWeekEnumSchema,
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
  PromotablePageDomain,
  PublishCreativeInput,
  PublishedCampaignTree,
  QualityQuery,
  QualityRow,
  SearchTermQuery,
  SearchTermRow,
  SendConversionEventFailure,
  SendConversionEventsInput,
  SendConversionEventsResult,
  TargetingOptionDomain,
  TargetingSearchInput,
  UpdateCampaignBiddingInput,
  UploadMediaAssetInput,
  ValidationIssue,
  ValidationResult,
} from '../../domain';
import { aggregateBreakdownRows } from '../breakdown-aggregator';
import { PlatformAdapter } from '../platform-adapter.interface';
import { supportsBreakdownType } from '../platform-capabilities';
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
  resolveGoogleCountryCriterionId,
} from './google.normalizer';
import { GoogleAdsCredentials, GoogleGaqlRow } from './google.types';
import { GoogleCampaignPlan, GoogleMutationResults, records, requireResourceName } from './google-campaign-plan';

function extractResourceId(resourceName?: string): string {
  if (!resourceName) return '';
  const parts = resourceName.split('/');
  return parts[parts.length - 1] ?? '';
}

function extractYoutubeVideoId(urlOrId?: string): string {
  if (!urlOrId) return '';
  const trimmed = urlOrId.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const u = new URL(trimmed);
    const vParam = u.searchParams.get('v');
    if (vParam) return vParam;
    const segments = u.pathname.split('/').filter(Boolean);
    if (segments[0] === 'shorts' || segments[0] === 'embed') {
      return segments[1] ?? '';
    }
    return segments[0] ?? '';
  } catch {
    return trimmed;
  }
}

function buildGoogleBiddingFields(payload: Record<string, unknown>): Record<string, unknown> {
  const bidding =
    typeof payload['bidding'] === 'object' && payload['bidding'] !== null
      ? (payload['bidding'] as Record<string, unknown>)
      : {};
  const strategy = String(bidding['strategy'] ?? 'MAXIMIZE_CONVERSIONS').toUpperCase();

  if (strategy === 'MAXIMIZE_CONVERSION_VALUE' || strategy === 'TARGET_ROAS') {
    const targetRoas = typeof bidding['targetRoas'] === 'number' ? bidding['targetRoas'] : undefined;
    return {
      maximizeConversionValue: targetRoas !== undefined ? { targetRoas } : {},
    };
  }
  if (strategy === 'MANUAL_CPC') {
    return { manualCpc: { enhancedCpcEnabled: false } };
  }
  if (strategy === 'MAXIMIZE_CLICKS' || strategy === 'TARGET_SPEND') {
    return { targetSpend: {} };
  }

  const targetCpaRaw = bidding['targetCpaMicros'];
  const targetCpaMicros =
    typeof targetCpaRaw === 'string' || typeof targetCpaRaw === 'bigint'
      ? parseMicros(targetCpaRaw).toString()
      : undefined;
  return {
    maximizeConversions: targetCpaMicros ? { targetCpaMicros } : {},
  };
}

/**
 * Formats ISO-8601 timestamps into Google Ads API's exact UploadClickConversions
 * pattern `yyyy-mm-dd hh:mm:ss+|-hh:mm` (strictly without fractional milliseconds).
 */
function formatGoogleConversionDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return iso.replace('T', ' ').replace(/\.\d+/, '').replace('Z', '+00:00');
  }
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss}+00:00`;
}

const DEFAULT_GOOGLE_CONSENT = {
  adUserData: 'GRANTED' as const,
  adPersonalization: 'GRANTED' as const,
};

const GOOGLE_DAY_ENUM: Record<AdScheduleWindowDomain['dayOfWeek'], string> = {
  MON: 'MONDAY',
  TUE: 'TUESDAY',
  WED: 'WEDNESDAY',
  THU: 'THURSDAY',
  FRI: 'FRIDAY',
  SAT: 'SATURDAY',
  SUN: 'SUNDAY',
};

function buildScheduleOperations(campaign: string, schedule: readonly AdScheduleWindowDomain[]) {
  return schedule.map((window) => ({
    create: {
      campaign,
      ...(window.bidModifier !== undefined ? { bidModifier: window.bidModifier } : {}),
      adSchedule: {
        dayOfWeek: GOOGLE_DAY_ENUM[window.dayOfWeek],
        startHour: window.startHour,
        startMinute: 'ZERO',
        endHour: window.endHour,
        endMinute: 'ZERO',
      },
    },
  }));
}

const GOOGLE_SCHEDULE_MINUTE_FRACTIONS: Readonly<Record<string, number>> = {
  ZERO: 0,
  FIFTEEN: 0.25,
  THIRTY: 0.5,
  FORTY_FIVE: 0.75,
};

function normalizeScheduleWindow(row: GoogleGaqlRow): AdScheduleWindowDomain | undefined {
  const schedule = row.campaignCriterion?.adSchedule;
  const bidModifier = row.campaignCriterion?.bidModifier;
  const day = DayOfWeekEnumSchema.safeParse(schedule?.dayOfWeek?.slice(0, 3));
  if (!schedule || !day.success || schedule.endHour === undefined) return undefined;

  const startFraction = GOOGLE_SCHEDULE_MINUTE_FRACTIONS[schedule.startMinute ?? 'ZERO'] ?? 0;
  const endFraction = GOOGLE_SCHEDULE_MINUTE_FRACTIONS[schedule.endMinute ?? 'ZERO'] ?? 0;
  return {
    dayOfWeek: day.data,
    startHour: (schedule.startHour ?? 0) + startFraction,
    endHour: schedule.endHour + endFraction,
    ...(bidModifier !== undefined && bidModifier !== 1 ? { bidModifier } : {}),
  };
}

function scheduleKey(window: AdScheduleWindowDomain): string {
  return `${window.dayOfWeek}:${window.startHour}:${window.endHour}:${window.bidModifier ?? 1}`;
}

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

    if (rows.some((row) => row.customer?.manager === true)) {
      throw new PlatformValidationError('Use the Google Ads advertiser customer ID as the report target and the manager ID as the login customer ID.');
    }

    const accounts: AdAccountDomain[] = [];
    for (const row of rows) {
      const normalized = normalizeGoogleAccount(row, this.credentials.loginCustomerId ?? null);
      if (normalized) accounts.push(normalized);
    }
    return accounts;
  }

  async listStructure(accountExternalId: string): Promise<AccountStructure> {
    const [accountRows, campaignRows, adGroupRows, adRows, kwRows, negRows, scheduleRows] = await Promise.all([
      this.client.searchStream(
        accountExternalId,
        `SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.time_zone, customer.status FROM customer LIMIT 1`,
      ),
      this.client.searchStream(
        accountExternalId,
        `SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type, campaign.bidding_strategy_type, campaign.start_date_time, campaign.end_date_time, campaign_budget.amount_micros FROM campaign`,
      ),
      this.client.searchStream(
        accountExternalId,
        `SELECT campaign.id, ad_group.id, ad_group.name, ad_group.status, ad_group.cpc_bid_micros FROM ad_group`,
      ),
      this.client.searchStream(
        accountExternalId,
        `SELECT ad_group.id, ad_group_ad.status, ad_group_ad.policy_summary.approval_status, ad_group_ad.ad.id, ad_group_ad.ad.name, ad_group_ad.ad.type, ad_group_ad.ad.final_urls, ad_group_ad.ad.responsive_search_ad.headlines, ad_group_ad.ad.responsive_search_ad.descriptions, ad_group_ad.ad.responsive_display_ad.headlines, ad_group_ad.ad.responsive_display_ad.long_headline, ad_group_ad.ad.responsive_display_ad.descriptions, ad_group_ad.ad.responsive_display_ad.business_name, ad_group_ad.ad.video_responsive_ad.headlines FROM ad_group_ad`,
      ),
      this.client.searchStream(
        accountExternalId,
        `SELECT ad_group.id, ad_group_criterion.criterion_id, ad_group_criterion.status, ad_group_criterion.keyword.text, ad_group_criterion.keyword.match_type, ad_group_criterion.quality_info.quality_score, ad_group_criterion.quality_info.search_predicted_ctr, ad_group_criterion.quality_info.creative_quality_score, ad_group_criterion.quality_info.post_click_quality_score, metrics.average_cpc FROM keyword_view`,
      ),
      this.client.searchStream(
        accountExternalId,
        `SELECT campaign.id, campaign_criterion.criterion_id, campaign_criterion.negative, campaign_criterion.keyword.text, campaign_criterion.keyword.match_type FROM campaign_criterion WHERE campaign_criterion.type = 'KEYWORD' AND campaign_criterion.negative = TRUE`,
      ),
      this.listCampaignScheduleRows(accountExternalId),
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

    const schedulesByCampaign = new Map<string, AdScheduleWindowDomain[]>();
    for (const row of scheduleRows) {
      const campaignId = row.campaign?.id;
      const window = normalizeScheduleWindow(row);
      if (!campaignId || !window) continue;
      const schedule = schedulesByCampaign.get(campaignId) ?? [];
      schedule.push(window);
      schedulesByCampaign.set(campaignId, schedule);
    }

    const campaigns = campaignRows
      .map((r) => normalizeGoogleCampaign(r, account.externalId))
      .filter((c): c is CampaignDomain => c !== null)
      .map((campaign) => ({
        ...campaign,
        adSchedule: schedulesByCampaign.get(campaign.externalId) ?? [],
      }));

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

    const videoFields =
      level !== 'KEYWORD'
        ? ', metrics.video_trueview_views, metrics.video_quartile_p25_rate, metrics.video_quartile_p50_rate, metrics.video_quartile_p75_rate, metrics.video_quartile_p100_rate'
        : '';

    const gaql = `SELECT customer.currency_code, ${selectEntity}, segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value${isFields}${videoFields} FROM ${resource} WHERE segments.date BETWEEN '${q.from}' AND '${q.to}'`;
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
    if (!supportsBreakdownType('GOOGLE', breakdownType)) {
      throw new NotSupportedError(`${breakdownType} breakdown is not supported on platform GOOGLE.`, {
        platform: 'GOOGLE',
        breakdownType,
      });
    }

    let gaql: string;
    if (breakdownType === 'COUNTRY') {
      gaql = `SELECT campaign.id, segments.date, geographic_view.country_criterion_id, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value FROM geographic_view WHERE segments.date BETWEEN '${q.from}' AND '${q.to}' AND geographic_view.location_type = 'AREA_OF_INTEREST'`;
    } else if (breakdownType === 'REGION') {
      gaql = `SELECT campaign.id, segments.date, segments.geo_target_region, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value FROM geographic_view WHERE segments.date BETWEEN '${q.from}' AND '${q.to}' AND geographic_view.location_type = 'AREA_OF_INTEREST'`;
    } else {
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
      gaql = `SELECT campaign.id, segments.date, ${segmentField}, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value FROM campaign WHERE segments.date BETWEEN '${q.from}' AND '${q.to}'`;
    }

    const rows = await this.client.searchStream(q.accountExternalId, gaql);

    const normalized = rows
      .map((r) => normalizeGoogleBreakdownRow(r, q.accountExternalId, breakdownType))
      .filter((r): r is BreakdownRow => r !== null);
    return aggregateBreakdownRows(normalized);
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
    try {
      const rows = await this.client.searchStream(q.accountExternalId, gaql);
      return rows
        .map((r) => normalizeGoogleAuctionInsightRow(r))
        .filter((r): r is AuctionInsightRow => r !== null);
    } catch (err) {
      // segments.auction_insight_domain is restricted to Google-allowlisted developer tokens.
      // Return empty gracefully for non-allowlisted tokens so SEARCH_TERMS sync never fails.
      if (err instanceof PermissionError || err instanceof PlatformValidationError) {
        const msg = err.message.toLowerCase();
        if (
          msg.includes('auction_insight') ||
          msg.includes('not_enough_rights') ||
          msg.includes('prohibited') ||
          msg.includes('allowlist') ||
          msg.includes('unrecognized_field') ||
          err instanceof PermissionError
        ) {
          return [];
        }
      }
      throw err;
    }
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
      const agId = r.adGroup?.id;
      results.push({
        entityType: 'KEYWORD',
        entityExternalId: agId ? `${agId}~${id}` : id,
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

    if (draft.kind === 'BUDGET_CHANGE') {
      if (typeof payload['campaignId'] !== 'string' || payload['campaignId'].trim().length === 0) {
        errors.push({
          path: 'campaignId',
          code: 'REQUIRED',
          message: 'Target campaignId is required for BUDGET_CHANGE drafts.',
        });
      }
      if (
        payload['dailyBudgetMicros'] === undefined &&
        payload['lifetimeBudgetMicros'] === undefined
      ) {
        errors.push({
          path: 'dailyBudgetMicros',
          code: 'REQUIRED',
          message: 'Either dailyBudgetMicros or lifetimeBudgetMicros is required.',
        });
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

    if (channelType === 'PERFORMANCE_MAX') {
      const rawPmaxGroups = Array.isArray(payload['assetGroups']) ? payload['assetGroups'] : [];
      rawPmaxGroups.forEach((rawAg: unknown, idx: number) => {
        if (typeof rawAg !== 'object' || rawAg === null) return;
        const ag = rawAg as Record<string, unknown>;
        const headlines = Array.isArray(ag['headlines']) ? ag['headlines'] : [];
        const descriptions = Array.isArray(ag['descriptions']) ? ag['descriptions'] : [];
        const marketingImages = Array.isArray(ag['marketingImageAssetIds'])
          ? ag['marketingImageAssetIds']
          : [];
        const squareImages = Array.isArray(ag['squareMarketingImageAssetIds'])
          ? ag['squareMarketingImageAssetIds']
          : [];

        if (headlines.length < 3 || descriptions.length < 2) {
          warnings.push({
            path: `assetGroups[${idx}]`,
            code: 'PMAX_MIN_TEXT_ASSETS',
            message:
              'Performance Max asset groups require at least 3 headlines, 1 long headline, and 2 descriptions.',
          });
        }
        if (marketingImages.length === 0 || squareImages.length === 0) {
          warnings.push({
            path: `assetGroups[${idx}]`,
            code: 'PMAX_MIN_IMAGE_ASSETS',
            message:
              'Performance Max asset groups require at least 1 landscape marketing image and 1 square marketing image.',
          });
        }
      });
    }

    if (channelType === 'DISPLAY') {
      const rawDisplayGroups = Array.isArray(payload['adGroups']) ? payload['adGroups'] : [];
      rawDisplayGroups.forEach((rawAg: unknown, agIdx: number) => {
        if (typeof rawAg !== 'object' || rawAg === null) return;
        const ag = rawAg as Record<string, unknown>;
        const ads = Array.isArray(ag['ads']) ? ag['ads'] : [];
        ads.forEach((rawAd: unknown, adIdx: number) => {
          if (typeof rawAd !== 'object' || rawAd === null) return;
          const ad = rawAd as Record<string, unknown>;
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
              message: 'Google Responsive Display Ads require 1 to 5 short headlines (<=30 chars).',
            });
          }
          if (typeof ad['longHeadline'] !== 'string' || ad['longHeadline'].trim().length === 0) {
            errors.push({
              path: `adGroups[${agIdx}].ads[${adIdx}].longHeadline`,
              code: 'DISPLAY_LONG_HEADLINE_REQUIRED',
              message: 'Google Responsive Display Ads require a longHeadline (<=90 chars).',
            });
          }
          if (descriptions.length < 1 || descriptions.length > 5) {
            errors.push({
              path: `adGroups[${agIdx}].ads[${adIdx}].descriptions`,
              code: 'DISPLAY_DESCRIPTION_COUNT',
              message: 'Google Responsive Display Ads require 1 to 5 descriptions (<=90 chars).',
            });
          }
          if (typeof ad['businessName'] !== 'string' || ad['businessName'].trim().length === 0) {
            errors.push({
              path: `adGroups[${agIdx}].ads[${adIdx}].businessName`,
              code: 'DISPLAY_BUSINESS_NAME_REQUIRED',
              message: 'Google Responsive Display Ads require a businessName (<=25 chars).',
            });
          }
          if (mktImages.length === 0 || sqImages.length === 0) {
            errors.push({
              path: `adGroups[${agIdx}].ads[${adIdx}].marketingImageAssetIds`,
              code: 'DISPLAY_IMAGES_REQUIRED',
              message:
                'Google Responsive Display Ads require at least 1 marketingImageAssetId and 1 squareMarketingImageAssetId.',
            });
          }
        });
      });
    }

    if (channelType === 'SEARCH') {
      const rawSearchGroups = Array.isArray(payload['adGroups']) ? payload['adGroups'] : [];
      rawSearchGroups.forEach((rawAg: unknown, agIdx: number) => {
        if (typeof rawAg !== 'object' || rawAg === null) return;
        const ag = rawAg as Record<string, unknown>;
        const ads = Array.isArray(ag['ads']) ? ag['ads'] : [];
        ads.forEach((rawAd: unknown, adIdx: number) => {
          if (typeof rawAd !== 'object' || rawAd === null) return;
          const ad = rawAd as Record<string, unknown>;
          const adType = String(ad['type'] ?? 'RSA');
          if (adType !== 'RSA') return;
          const headlines = Array.isArray(ad['headlines'])
            ? ad['headlines'].map((h) => String(h ?? '').trim()).filter(Boolean)
            : [];
          const descriptions = Array.isArray(ad['descriptions'])
            ? ad['descriptions'].map((d) => String(d ?? '').trim()).filter(Boolean)
            : [];
          if (headlines.length < 3 || headlines.length > 15) {
            errors.push({
              path: `adGroups[${agIdx}].ads[${adIdx}].headlines`,
              code: 'RSA_HEADLINE_COUNT',
              message: 'Google Responsive Search Ads require 3 to 15 headlines.',
            });
          }
          if (headlines.some((h) => h.length > 30)) {
            errors.push({
              path: `adGroups[${agIdx}].ads[${adIdx}].headlines`,
              code: 'RSA_HEADLINE_TOO_LONG',
              message: 'Google Responsive Search Ad headlines must be <= 30 characters.',
            });
          }
          if (descriptions.length < 2 || descriptions.length > 4) {
            errors.push({
              path: `adGroups[${agIdx}].ads[${adIdx}].descriptions`,
              code: 'RSA_DESCRIPTION_COUNT',
              message: 'Google Responsive Search Ads require 2 to 4 descriptions.',
            });
          }
          if (descriptions.some((d) => d.length > 90)) {
            errors.push({
              path: `adGroups[${agIdx}].ads[${adIdx}].descriptions`,
              code: 'RSA_DESCRIPTION_TOO_LONG',
              message: 'Google Responsive Search Ad descriptions must be <= 90 characters.',
            });
          }
        });
      });
    }

    if (draft.kind === 'CAMPAIGN' && channelType === 'VIDEO') {
      errors.push({
        path: 'channelType',
        code: 'GOOGLE_VIDEO_CREATE_UNSUPPORTED',
        message: 'Google Ads supports reporting on existing Video campaigns only.',
      });
    }

    if (draft.kind === 'CAMPAIGN' && errors.length === 0) {
      try {
        const plan = await this.buildAtomicCampaignPlan(draft);
        await this.mutateCampaignPlan(draft.accountExternalId, plan.operations, true);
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
   * Single-click nested publish on Google Ads v26:
   * Budget (daily or total/lifetime) -> Campaign (PAUSED, explicit bidding, networkSettings, EU political declaration, startDateTime/endDateTime)
   * -> AdSchedule criteria -> PMax AssetGroups (+ AssetGroupAssets & AssetGroupSignals) OR AdGroups -> Ads (RSA / Shopping / YouTube Video) -> Keywords -> Negatives.
   */
  async publishCampaignTree(draft: DraftPayload): Promise<PublishedCampaignTree> {
    const cleanCustomer = stripGoogleCustomerId(draft.accountExternalId);
    const payload = draft.payload;
    const channelType = String(payload['channelType'] ?? 'SEARCH');

    if (channelType === 'VIDEO') {
      throw new NotSupportedError('Google Ads supports reporting on Video campaigns. Use a supported campaign type to publish.');
    }

    if (channelType === 'SEARCH' || channelType === 'PERFORMANCE_MAX') {
      const plan = await this.buildAtomicCampaignPlan(draft);
      const results = await this.mutateCampaignPlan(draft.accountExternalId, plan.operations, false);
      return plan.toPublishedTree(results);
    }

    const budgetRes = await this.client.mutate(draft.accountExternalId, 'campaignBudgets', [
      { create: this.buildCampaignBudget(payload) },
    ]);
    const budgetResourceName = requireResourceName(budgetRes.results?.[0]?.resourceName);
    const campaignCreate = this.buildCampaignResource(payload, channelType, budgetResourceName);

    const cmpRes = await this.client.mutate(draft.accountExternalId, 'campaigns', [
      { create: campaignCreate },
    ]);
    const campaignResourceName = requireResourceName(cmpRes.results?.[0]?.resourceName);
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

    // Optional Geo & Language campaign criteria (from AdPilot Builder geoTargets / languages)
    const campaignGeoOps = await this.buildGoogleGeoAndLanguageCriteriaOps(
      draft.accountExternalId,
      campaignResourceName,
      payload['geoTargets'],
      payload['languages'],
    );
    if (campaignGeoOps.length > 0) {
      await this.client.mutate(draft.accountExternalId, 'campaignCriteria', campaignGeoOps);
    }

    const publishedGroups: Array<PublishedCampaignTree['adGroups'][number]> = [];
    const publishedNegatives: Array<PublishedCampaignTree['negativeKeywords'][number]> = [];

    // Standard Shopping and Display nested hierarchy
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
          : 'DISPLAY_STANDARD';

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
        } else if (adType === 'YOUTUBE_VIDEO') {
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
        } else if (adType === 'RESPONSIVE_DISPLAY' || channelType === 'DISPLAY') {
          headlines = Array.isArray(adObj['headlines']) ? (adObj['headlines'] as string[]) : [];
          descriptions = Array.isArray(adObj['descriptions'])
            ? (adObj['descriptions'] as string[])
            : [];
          const mktImages = Array.isArray(adObj['marketingImageAssetIds'])
            ? (adObj['marketingImageAssetIds'] as string[])
            : [];
          const sqImages = Array.isArray(adObj['squareMarketingImageAssetIds'])
            ? (adObj['squareMarketingImageAssetIds'] as string[])
            : [];
          const logoImages = Array.isArray(adObj['logoAssetIds'])
            ? (adObj['logoAssetIds'] as string[])
            : [];
          const toAssetObj = (id: string) => ({
            asset: id.startsWith('customers/') ? id : `customers/${cleanCustomer}/assets/${id.trim()}`,
          });
          adCreatePayload = {
            finalUrls: [finalUrl],
            responsiveDisplayAd: {
              headlines: headlines.map((text) => ({ text })),
              longHeadline: { text: String(adObj['longHeadline'] ?? headlines[0] ?? 'Shop Now') },
              descriptions: descriptions.map((text) => ({ text })),
              businessName: String(adObj['businessName'] ?? 'Global Brand'),
              marketingImages: mktImages.map(toAssetObj),
              squareMarketingImages: sqImages.map(toAssetObj),
              ...(logoImages.length > 0 ? { logoImages: logoImages.map(toAssetObj) } : {}),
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

  private buildCampaignBudget(payload: Record<string, unknown>): Record<string, unknown> {
    const dailyRaw = payload['dailyBudgetMicros'];
    const lifetimeRaw = payload['lifetimeBudgetMicros'];
    const budgetCreate: Record<string, unknown> = {
      name: `${String(payload['name'])} Budget`,
      deliveryMethod: 'STANDARD',
      explicitlyShared: payload['explicitlyShared'] === true,
    };
    if (lifetimeRaw !== undefined && lifetimeRaw !== null) {
      budgetCreate['totalAmountMicros'] = parseMicros(String(lifetimeRaw)).toString();
    } else {
      budgetCreate['amountMicros'] = parseMicros(String(dailyRaw ?? '0')).toString();
    }

    return budgetCreate;
  }

  private buildCampaignResource(
    payload: Record<string, unknown>,
    channelType: string,
    budgetResourceName: string,
  ): Record<string, unknown> {
    const euPoliticalDeclaration =
      typeof payload['containsEuPoliticalAdvertising'] === 'string'
        ? payload['containsEuPoliticalAdvertising']
        : 'DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING';

    // Non-negotiable rule: ALWAYS create campaigns in PAUSED state
    const campaignCreate: Record<string, unknown> = {
      name: String(payload['name']),
      advertisingChannelType: channelType,
      status: 'PAUSED',
      campaignBudget: budgetResourceName,
      containsEuPoliticalAdvertising: euPoliticalDeclaration,
      ...buildGoogleBiddingFields(payload),
      ...(channelType === 'SEARCH'
        ? {
            networkSettings: {
              targetGoogleSearch: true,
              targetSearchNetwork: payload['targetSearchNetwork'] !== false,
              targetContentNetwork: payload['targetContentNetwork'] === true,
              targetPartnerSearchNetwork: false,
            },
          }
        : {}),
      ...(channelType === 'PERFORMANCE_MAX'
        ? { brandGuidelinesEnabled: payload['brandGuidelinesEnabled'] === true }
        : {}),
      ...(typeof payload['startDate'] === 'string'
        ? { startDateTime: `${payload['startDate']} 00:00:00` }
        : {}),
      ...(typeof payload['endDate'] === 'string'
        ? { endDateTime: `${payload['endDate']} 23:59:59` }
        : {}),
    };

    if (channelType === 'SHOPPING' && payload['merchantId']) {
      const legacyLabel = typeof payload['salesCountry'] === 'string' ? payload['salesCountry'] : '';
      const feedLabel = typeof payload['feedLabel'] === 'string'
        ? payload['feedLabel'].trim()
        : legacyLabel.trim().toUpperCase();
      campaignCreate['shoppingSetting'] = {
        merchantId: String(payload['merchantId']),
        campaignPriority: Number(payload['campaignPriority'] ?? 0),
        enableLocal: false,
        ...(feedLabel ? { feedLabel } : {}),
      };
    }

    return campaignCreate;
  }

  private async buildAtomicCampaignPlan(draft: DraftPayload) {
    const customer = `customers/${stripGoogleCustomerId(draft.accountExternalId)}`;
    const payload = draft.payload;
    const channelType = String(payload['channelType'] ?? 'SEARCH');
    const plan = new GoogleCampaignPlan(customer);
    const [budgetName] = plan.createResource('campaignBudgets', 'campaignBudget', this.buildCampaignBudget(payload));
    const [campaignName, campaignId] = plan.createResource(
      'campaigns',
      'campaign',
      this.buildCampaignResource(payload, channelType, budgetName),
    );

    const pmax = channelType === 'PERFORMANCE_MAX';
    const brandGuidelines = payload['brandGuidelinesEnabled'] === true;
    if (pmax && brandGuidelines) {
      const [asset] = plan.createResource('assets', 'asset', { textAsset: { text: payload['businessName'] } });
      plan.create('campaignAsset', { campaign: campaignName, asset, fieldType: 'BUSINESS_NAME' });
      plan.create('campaignAsset', {
        campaign: campaignName,
        asset: plan.assetName(String(payload['logoAssetId'] ?? '')),
        fieldType: 'LOGO',
      });
    }

    for (const op of await this.buildGoogleGeoAndLanguageCriteriaOps(
      draft.accountExternalId, campaignName, payload['geoTargets'], payload['languages'],
    )) {
      plan.addOperation('campaignCriterion', op);
    }
    const schedule = Array.isArray(payload['adSchedule'])
      ? (payload['adSchedule'] as AdScheduleWindowDomain[])
      : [];
    for (const op of buildScheduleOperations(campaignName, schedule)) {
      plan.addOperation('campaignCriterion', op);
    }

    if (pmax) {
      plan.addPerformanceMaxGroups(campaignName, records(payload['assetGroups'] ?? payload['adGroups']), brandGuidelines);
    } else if (channelType === 'SEARCH') {
      plan.addSearchGroups(campaignName, records(payload['adGroups']));
    }

    return {
      operations: plan.operations,
      toPublishedTree: (results: GoogleMutationResults) => plan.toPublishedTree(campaignId(results), results),
    };
  }

  private async mutateCampaignPlan(
    accountExternalId: string,
    operations: ReadonlyArray<Record<string, unknown>>,
    validateOnly: boolean,
  ): Promise<GoogleMutationResults> {
    const result = await this.client.postCustomerAction<{ mutateOperationResponses?: GoogleMutationResults }>(
      accountExternalId,
      'googleAds:mutate',
      { mutateOperations: operations, partialFailure: false, validateOnly },
    );
    return result.mutateOperationResponses ?? [];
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
    let adPayload = draft.payload['ad'] as Record<string, unknown> | undefined;
    if (!adPayload && typeof draft.payload['creative'] === 'object' && draft.payload['creative'] !== null) {
      const cr = draft.payload['creative'] as Record<string, unknown>;
      const finalUrl = String(cr['landingUrl'] ?? cr['finalUrl'] ?? 'https://example.com');
      const headline = String(cr['headline'] ?? cr['name'] ?? 'Official Store');
      const body = String(cr['body'] ?? 'Explore official products today.');
      adPayload = {
        finalUrls: [finalUrl],
        responsiveSearchAd: {
          headlines: [{ text: headline.slice(0, 30) }, { text: 'Shop Official Store' }, { text: 'Fast Delivery' }],
          descriptions: [{ text: body.slice(0, 90) }, { text: 'Order online with full warranty.' }],
        },
      };
    }
    const res = await this.client.mutate(draft.accountExternalId, 'adGroupAds', [
      {
        create: {
          adGroup: `customers/${cleanCustomer}/adGroups/${adGroupExtId}`,
          status: 'PAUSED',
          ad: adPayload ?? {},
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

  private async buildGoogleGeoAndLanguageCriteriaOps(
    accountExternalId: string,
    campaignResourceName: string,
    rawGeos: unknown,
    rawLangs: unknown,
  ): Promise<Array<Record<string, unknown>>> {
    const ops: Array<Record<string, unknown>> = [];

    if (Array.isArray(rawGeos)) {
      for (const entry of rawGeos) {
        const raw = String(entry ?? '').trim();
        if (!raw) continue;
        let id = resolveGoogleCountryCriterionId(raw);
        if (!id && /^[A-Za-z]{2}$/.test(raw)) {
          const rows = await this.client.searchStream(
            accountExternalId,
            `SELECT geo_target_constant.id FROM geo_target_constant WHERE geo_target_constant.country_code = '${raw.toUpperCase()}' AND geo_target_constant.target_type = 'Country' AND geo_target_constant.status = 'ENABLED' LIMIT 1`,
          );
          const found = (rows[0] as unknown as { geoTargetConstant?: { id?: string } })?.geoTargetConstant?.id;
          if (found) id = String(found);
        }
        if (id) {
          ops.push({
            create: {
              campaign: campaignResourceName,
              location: { geoTargetConstant: `geoTargetConstants/${id}` },
            },
          });
        }
      }
    }

    const COMMON_LANGUAGES: Readonly<Record<string, string>> = {
      en: '1000',
      es: '1003',
      fr: '1002',
      de: '1001',
      ar: '1019',
      bn: '1056',
      hi: '1023',
    };
    if (Array.isArray(rawLangs)) {
      for (const entry of rawLangs) {
        const raw = String(entry ?? '').trim().toLowerCase();
        if (!raw) continue;
        let langId = /^\d+$/.test(raw) ? raw : (COMMON_LANGUAGES[raw] ?? null);
        if (!langId && /^[a-z]{2,3}$/.test(raw)) {
          const rows = await this.client.searchStream(
            accountExternalId,
            `SELECT language_constant.id FROM language_constant WHERE language_constant.code = '${raw}' AND language_constant.targetable = TRUE LIMIT 1`,
          );
          const found = (rows[0] as unknown as { languageConstant?: { id?: string } })?.languageConstant?.id;
          if (found) langId = String(found);
        }
        if (langId) {
          ops.push({
            create: {
              campaign: campaignResourceName,
              language: { languageConstant: `languageConstants/${langId}` },
            },
          });
        }
      }
    }

    return ops;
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
      const compositeAdId = ref.externalId.includes('~')
        ? ref.externalId
        : ref.parentExternalId
          ? `${ref.parentExternalId}~${ref.externalId}`
          : null;
      if (!compositeAdId) {
        throw new PlatformValidationError(
          `Google Ads AD status update requires composite "{adGroupId}~{adId}" externalId or parentExternalId (got "${ref.externalId}").`,
        );
      }
      await this.client.mutate(ref.accountExternalId, 'adGroupAds', [
        {
          update: {
            resourceName: `customers/${cleanCustomer}/adGroupAds/${compositeAdId}`,
            status: googleStatus,
          },
          updateMask: 'status',
        },
      ]);
      return;
    }

    if (ref.entityType === 'KEYWORD') {
      const compositeKwId = ref.externalId.includes('~')
        ? ref.externalId
        : ref.parentExternalId
          ? `${ref.parentExternalId}~${ref.externalId}`
          : null;
      if (!compositeKwId) {
        throw new PlatformValidationError(
          `Google Ads KEYWORD status update requires composite "{adGroupId}~{criterionId}" externalId or parentExternalId (got "${ref.externalId}").`,
        );
      }
      await this.client.mutate(ref.accountExternalId, 'adGroupCriteria', [
        {
          update: {
            resourceName: `customers/${cleanCustomer}/adGroupCriteria/${compositeKwId}`,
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

  async updateCampaignBidding(ref: ExternalRef, input: UpdateCampaignBiddingInput): Promise<void> {
    if (ref.entityType !== 'CAMPAIGN') {
      throw new NotSupportedError('Google Ads campaign bidding strategies apply at CAMPAIGN level.');
    }
    if (
      input.strategy === 'LOWEST_COST_WITHOUT_CAP' ||
      input.strategy === 'LOWEST_COST_WITH_BID_CAP' ||
      input.strategy === 'COST_CAP'
    ) {
      throw new NotSupportedError(`Bidding strategy ${input.strategy} is Meta-only.`);
    }

    const cleanCustomer = stripGoogleCustomerId(ref.accountExternalId);
    const resourceName = `customers/${cleanCustomer}/campaigns/${ref.externalId}`;
    const updateBody: Record<string, unknown> = { resourceName };
    let updateMask: string;

    if (input.strategy === 'MAXIMIZE_CONVERSION_VALUE' || input.strategy === 'TARGET_ROAS') {
      updateBody['maximizeConversionValue'] =
        input.targetRoas !== undefined ? { targetRoas: input.targetRoas } : {};
      updateMask = 'maximize_conversion_value.target_roas';
    } else if (input.strategy === 'MANUAL_CPC') {
      updateBody['manualCpc'] = { enhancedCpcEnabled: false };
      updateMask = 'manual_cpc.enhanced_cpc_enabled';
    } else if (input.strategy === 'MAXIMIZE_CLICKS') {
      updateBody['targetSpend'] = {};
      updateMask = 'target_spend.cpc_bid_ceiling_micros';
    } else {
      updateBody['maximizeConversions'] =
        input.targetCpaMicros !== undefined
          ? { targetCpaMicros: input.targetCpaMicros.toString() }
          : {};
      updateMask = 'maximize_conversions.target_cpa_micros';
    }

    await this.client.mutate(ref.accountExternalId, 'campaigns', [
      {
        update: updateBody,
        updateMask,
      },
    ]);
  }

  async updateAdGroupBid(ref: ExternalRef, bid: Money): Promise<void> {
    if (ref.entityType !== 'AD_GROUP') {
      throw new NotSupportedError('Google Ads CPC bid updates apply at AD_GROUP level.');
    }
    const cleanCustomer = stripGoogleCustomerId(ref.accountExternalId);
    await this.client.mutate(ref.accountExternalId, 'adGroups', [
      {
        update: {
          resourceName: `customers/${cleanCustomer}/adGroups/${ref.externalId}`,
          cpcBidMicros: bid.amountMicros.toString(),
        },
        updateMask: 'cpc_bid_micros',
      },
    ]);
  }

  private listCampaignScheduleRows(
    accountExternalId: string,
    campaignId?: string,
  ): Promise<GoogleGaqlRow[]> {
    const campaignFilter = campaignId ? ` AND campaign.id = ${campaignId}` : '';
    return this.client.searchStream(
      accountExternalId,
      `SELECT campaign.id, campaign_criterion.resource_name, campaign_criterion.bid_modifier, campaign_criterion.ad_schedule.day_of_week, campaign_criterion.ad_schedule.start_hour, campaign_criterion.ad_schedule.start_minute, campaign_criterion.ad_schedule.end_hour, campaign_criterion.ad_schedule.end_minute FROM campaign_criterion WHERE campaign_criterion.type = 'AD_SCHEDULE' AND campaign_criterion.status != 'REMOVED'${campaignFilter}`,
    );
  }

  async updateSchedule(
    ref: ExternalRef,
    schedule: readonly AdScheduleWindowDomain[],
  ): Promise<void> {
    if (ref.entityType !== 'CAMPAIGN') {
      throw new NotSupportedError('Google Ads ad schedules apply at CAMPAIGN level.');
    }
    const cleanCustomer = stripGoogleCustomerId(ref.accountExternalId);
    const existing = await this.listCampaignScheduleRows(ref.accountExternalId, ref.externalId);
    const pending = new Map(schedule.map((window) => [scheduleKey(window), window]));
    const removals: Array<{ remove: string }> = [];
    for (const row of existing) {
      const currentWindow = normalizeScheduleWindow(row);
      if (currentWindow && pending.delete(scheduleKey(currentWindow))) continue;

      const name = row.campaignCriterion?.resourceName;
      if (!name) {
        throw new PlatformValidationError('Google returned an ad schedule without a resource name.');
      }
      removals.push({ remove: name });
    }
    const ops = [
      ...removals,
      ...buildScheduleOperations(
        `customers/${cleanCustomer}/campaigns/${ref.externalId}`,
        [...pending.values()],
      ),
    ];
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

    // Official Google Ads API spec: geo location criteria belong on CampaignCriterion (campaignCriteria), not AdGroupCriterion.
    let campaignExternalId =
      ref.entityType === 'CAMPAIGN' ? ref.externalId : (ref.parentExternalId ?? '');
    if (!campaignExternalId && ref.entityType === 'AD_GROUP') {
      const rows = await this.client.searchStream(
        ref.accountExternalId,
        `SELECT campaign.id FROM ad_group WHERE ad_group.id = ${ref.externalId} LIMIT 1`,
      );
      campaignExternalId = rows[0]?.campaign?.id ?? '';
    }
    if (!campaignExternalId) {
      throw new PlatformValidationError(
        `Google Ads geo targeting update requires a campaignExternalId (pass parentExternalId for AD_GROUP ref "${ref.externalId}").`,
      );
    }

    const ops = geoIds.map((geoId) => ({
      create: {
        campaign: `customers/${cleanCustomer}/campaigns/${campaignExternalId}`,
        location: {
          geoTargetConstant: geoId.startsWith('geoTargetConstants/')
            ? geoId
            : `geoTargetConstants/${geoId}`,
        },
      },
    }));
    await this.client.mutate(ref.accountExternalId, 'campaignCriteria', ops);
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
    const compositeId = negativeExternalId.includes('~')
      ? negativeExternalId
      : `${ref.externalId}~${negativeExternalId}`;
    await this.client.mutate(ref.accountExternalId, 'campaignCriteria', [
      {
        remove: `customers/${cleanCustomer}/campaignCriteria/${compositeId}`,
      },
    ]);
  }

  // ─── Media & Creative Publishing (B.1) ───

  async uploadMediaAsset(input: UploadMediaAssetInput): Promise<MediaAssetDomain> {
    const assetPayload: Record<string, unknown> = {
      name: input.name,
    };
    if (input.kind === 'IMAGE') {
      if (!input.contentBase64) {
        throw new PlatformValidationError(
          'Google Ads IMAGE asset upload requires base64-encoded image bytes in contentBase64.',
        );
      }
      assetPayload['type'] = 'IMAGE';
      assetPayload['imageAsset'] = { data: input.contentBase64 };
    } else {
      // Official Google Ads API rule: raw .mp4 binary uploads are NOT accepted by assets:mutate.
      // Videos must be uploaded via YouTube Data API v3 / YouTube Studio and linked by 11-char YouTube Video ID.
      if (!input.sourceUrl) {
        throw new NotSupportedError(
          'Google Ads API does not accept raw .mp4 binary uploads directly. Upload the video to YouTube (YouTube Data API v3 or YouTube Studio) first and pass the YouTube URL or 11-character video ID in sourceUrl.',
        );
      }
      const ytId = extractYoutubeVideoId(input.sourceUrl);
      if (!/^[A-Za-z0-9_-]{11}$/.test(ytId)) {
        throw new PlatformValidationError(
          `Invalid YouTube video URL/ID "${input.sourceUrl}". Google Ads requires a valid 11-character YouTube video ID.`,
        );
      }
      assetPayload['type'] = 'YOUTUBE_VIDEO';
      assetPayload['youtubeVideoAsset'] = {
        youtubeVideoId: ytId,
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
    const urlSubstring = input.rule?.urlSubstring.trim();
    if (input.kind === 'WEBSITE_REMARKETING' && !urlSubstring) {
      throw new ValidationError('Google website remarketing requires a URL_CONTAINS rule.');
    }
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
            ruleBasedUserList: {
              prepopulationStatus: 'REQUESTED',
              flexibleRuleUserList: {
                inclusiveRuleOperator: 'AND',
                inclusiveOperands: [
                  {
                    lookbackWindowDays: String(input.retentionDays),
                    rule: {
                      ruleItemGroups: [{
                        ruleItems: [{
                          name: 'url__',
                          stringRuleItem: { operator: 'CONTAINS', value: urlSubstring },
                        }],
                      }],
                    },
                  },
                ],
              },
            },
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
    const consent = input.consent ?? DEFAULT_GOOGLE_CONSENT;

    const jobRes = await this.client.postCustomerAction<{ resourceName?: string }>(
      input.accountExternalId,
      'offlineUserDataJobs:create',
      {
        job: {
          type: 'CUSTOMER_MATCH_USER_LIST',
          customerMatchUserListMetadata: {
            userList: `customers/${cleanCustomer}/userLists/${input.audienceExternalId}`,
            consent,
          },
        },
      },
    );
    const jobRn = jobRes.resourceName ?? `customers/${cleanCustomer}/offlineUserDataJobs/0`;

    // Official Google Ads API spec: each UserData operation represents a single customer (max 20 identifiers per UserData; max 100k identifiers per addOperations request).
    const operations: Array<{
      create: { userIdentifiers: Array<Record<string, string>>; consent: typeof consent };
    }> = [];
    if (
      input.sha256Emails.length > 0 &&
      input.sha256Emails.length === input.sha256Phones.length
    ) {
      for (let i = 0; i < input.sha256Emails.length; i += 1) {
        operations.push({
          create: {
            userIdentifiers: [
              { hashedEmail: input.sha256Emails[i]! },
              { hashedPhoneNumber: input.sha256Phones[i]! },
            ],
            consent,
          },
        });
      }
    } else {
      for (const email of input.sha256Emails) {
        operations.push({ create: { userIdentifiers: [{ hashedEmail: email }], consent } });
      }
      for (const phone of input.sha256Phones) {
        operations.push({ create: { userIdentifiers: [{ hashedPhoneNumber: phone }], consent } });
      }
    }

    const BATCH_SIZE = 10_000;
    if (operations.length > 0) {
      for (let offset = 0; offset < operations.length; offset += BATCH_SIZE) {
        await this.client.postCustomerAction(input.accountExternalId, `/${jobRn}:addOperations`, {
          operations: operations.slice(offset, offset + BATCH_SIZE),
        });
      }
      await this.client.postCustomerAction(input.accountExternalId, `/${jobRn}:run`, {});
    }

    return { uploaded: operations.length };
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

  async sendConversionEvents(
    input: SendConversionEventsInput,
  ): Promise<SendConversionEventsResult> {
    const cleanCustomer = stripGoogleCustomerId(input.accountExternalId);
    const conversions = input.events.map((ev) => {
      const userIdentifiers: Array<Record<string, string>> = [];
      if (ev.sha256Email) userIdentifiers.push({ hashedEmail: ev.sha256Email });
      if (ev.sha256Phone) userIdentifiers.push({ hashedPhoneNumber: ev.sha256Phone });

      return {
        conversionAction: `customers/${cleanCustomer}/conversionActions/${input.trackerExternalId}`,
        conversionDateTime: formatGoogleConversionDateTime(ev.eventTimeIso),
        conversionValue: Number(microsToDecimalString(ev.valueMicros, 2)),
        currencyCode: ev.currency,
        orderId: ev.orderId ?? ev.eventId,
        consent: ev.consent ?? DEFAULT_GOOGLE_CONSENT,
        ...(ev.gclid ? { gclid: ev.gclid } : {}),
        ...(userIdentifiers.length > 0 ? { userIdentifiers } : {}),
      };
    });

    interface GoogleUploadClickConversionsResponse {
      results?: Array<Record<string, unknown>>;
      partialFailureError?: {
        code?: number;
        message?: string;
        details?: Array<{
          errors?: Array<{
            message?: string;
            errorCode?: Record<string, string>;
            location?: {
              fieldPathElements?: Array<{
                fieldName?: string;
                index?: number;
              }>;
            };
          }>;
        }>;
      };
    }

    const res = await this.client.postCustomerAction<GoogleUploadClickConversionsResponse>(
      input.accountExternalId,
      ':uploadClickConversions',
      {
        conversions,
        partialFailure: true,
      },
    );

    const failedByIndex = new Map<number, string>();
    const pf = res?.partialFailureError;
    if (pf) {
      let unindexedMessage: string | undefined;
      for (const detail of pf.details ?? []) {
        for (const err of detail.errors ?? []) {
          const convPath = err.location?.fieldPathElements?.find(
            (el) => el.fieldName === 'conversions' && typeof el.index === 'number',
          );
          const errCode = err.errorCode ? Object.values(err.errorCode).join(':') : '';
          const msg = [errCode, err.message ?? pf.message ?? 'Google conversion upload error']
            .filter(Boolean)
            .join(' — ');
          const index = convPath?.index;
          if (index !== undefined && Number.isInteger(index) && index >= 0 && index < conversions.length) {
            const existing = failedByIndex.get(index);
            failedByIndex.set(index, existing ? `${existing}; ${msg}` : msg);
          } else {
            unindexedMessage ??= msg;
          }
        }
      }

      // Google leaves failed result slots empty, including errors without an index.
      const results = Array.isArray(res.results) ? res.results : [];
      for (let idx = 0; idx < conversions.length; idx += 1) {
        const slot = results[idx];
        if (!failedByIndex.has(idx) && (!slot || Object.keys(slot).length === 0)) {
          failedByIndex.set(idx, unindexedMessage ?? pf.message ?? 'Google click conversion partial failure.');
        }
      }
    }

    const failedIndices: SendConversionEventFailure[] = Array.from(failedByIndex.entries())
      .sort(([a], [b]) => a - b)
      .map(([index, message]) => ({ index, message }));
    const received = Math.max(0, conversions.length - failedIndices.length);

    return {
      received,
      ...(failedIndices.length > 0 ? { failedIndices } : {}),
    };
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
    const seedPayload =
      input.seedKeywords.length > 0 && input.pageUrl
        ? { keywordAndUrlSeed: { keywords: input.seedKeywords, url: input.pageUrl } }
        : input.pageUrl
          ? { urlSeed: { url: input.pageUrl } }
          : { keywordSeed: { keywords: input.seedKeywords } };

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
      ...seedPayload,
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

  async listPromotablePages(_accountExternalId?: string): Promise<PromotablePageDomain[]> {
    throw new NotSupportedError('Promotable Facebook Pages are only supported on platform META.');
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
      const rawFields = Array.isArray(input.spec['fields'])
        ? (input.spec['fields'] as Array<Record<string, unknown>>)
        : [{ inputType: 'EMAIL' }, { inputType: 'FULL_NAME' }];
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
          fields: rawFields,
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
    const suffix = `[exp-${Date.now().toString().slice(-6)}]`;
    const expRes = await this.client.mutate(input.accountExternalId, 'experiments', [
      {
        create: {
          name: input.name,
          description: input.hypothesis ?? '',
          type: 'SEARCH_CUSTOM',
          status: 'SETUP', // Safe setup/paused state
          suffix,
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
      await this.client.verifySandboxAccount(stripGoogleCustomerId(this.credentials.customerId));
      const accounts = await this.listAccounts();
      const visible = accounts.length > 0;
      checks.push({
        name: 'ad_account_visible',
        ok: visible,
        value: accounts[0]?.externalId,
        ...(visible ? {} : { message: `Customer ${this.credentials.customerId} not visible.` }),
      });

      if (!visible) {
        whatToFix.push(
          `Verify GOOGLE_ADS_CUSTOMER_ID (${this.credentials.customerId}) and GOOGLE_ADS_LOGIN_CUSTOMER_ID.`,
        );
      }

      return {
        platform: 'GOOGLE',
        status: hasScope && visible ? 'HEALTHY' : 'FAILED',
        grantedScopes: grantedScopes.length > 0 ? grantedScopes : [requiredScope],
        accessLevel: null,
        tokenExpiresAt: this.client.getTokenExpiresAtIso(),
        checks,
        whatToFix,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      checks.push({ name: 'ad_account_visible', ok: false, message: msg });
      if (err instanceof PermissionError) {
        whatToFix.push(msg.includes('test advertiser')
          ? 'Use a Google Ads test advertiser ID for this sandbox connection.'
          : 'Grant the Google user access to the target Google Ads customer/MCC.');
      } else if (err instanceof AuthError) {
        whatToFix.push('Check OAuth credentials (client ID/secret, refresh token) and customer ID.');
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

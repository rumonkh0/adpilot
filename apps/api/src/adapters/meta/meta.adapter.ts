import {
  EntityStatus,
  microsToDecimalString,
  Money,
  parseMicros,
  Platform,
} from '@adpilot/shared';
import { AuthError, NotSupportedError, PermissionError } from '../../common/errors/adpilot.error';
import {
  AccountStructure,
  AdAccountDomain,
  AdDomain,
  AdGroupDomain,
  AdScheduleWindowDomain,
  AudienceDomain,
  AuctionInsightRow,
  BreakdownQuery,
  BreakdownRow,
  ConnectionCheckItem,
  ConnectionReport,
  ConversionTrackerDomain,
  CreateConversionTrackerInput,
  CreateCustomAudienceInput,
  CreateExperimentInput,
  CreateExtensionInput,
  CreateLookalikeAudienceInput,
  CreativeDomain,
  CreativeTypeDomain,
  DraftPayload,
  ExternalRef,
  HashedAudienceMembersInput,
  KeywordIdeaDomain,
  KeywordIdeasInput,
  LeadRecordDomain,
  MediaAssetDomain,
  MetricQuery,
  MetricRow,
  ProductCatalogDomain,
  PublishCreativeInput,
  PublishedCampaignTree,
  QualityQuery,
  QualityRow,
  SearchTermRow,
  SendConversionEventsInput,
  TargetingOptionDomain,
  TargetingSearchInput,
  UploadMediaAssetInput,
  ValidationIssue,
  ValidationResult,
} from '../../domain';
import { PlatformAdapter } from '../platform-adapter.interface';
import { ensureMetaActPrefix, MetaAdsClient, MetaAdsClientOptions } from './meta.client';
import {
  mapEntityStatusToMeta,
  microsToMetaMinorUnits,
  normalizeMetaAccount,
  normalizeMetaAd,
  normalizeMetaAdSet,
  normalizeMetaBreakdownRow,
  normalizeMetaCampaign,
  normalizeMetaCreative,
  normalizeMetaInsightRow,
} from './meta.normalizer';
import {
  MetaAdAccountRaw,
  MetaAdRaw,
  MetaAdSetRaw,
  MetaAdsCredentials,
  MetaCampaignRaw,
  MetaPermissionRaw,
} from './meta.types';

const REQUIRED_META_SCOPES = ['ads_read', 'ads_management'] as const;

const META_DAY_INDEX: Record<AdScheduleWindowDomain['dayOfWeek'], number> = {
  SUN: 0,
  MON: 1,
  TUE: 2,
  WED: 3,
  THU: 4,
  FRI: 5,
  SAT: 6,
};

function convertScheduleToMeta(
  schedule: readonly AdScheduleWindowDomain[],
): Array<Record<string, unknown>> {
  return schedule.map((w) => ({
    start_minute: w.startHour * 60,
    end_minute: w.endHour * 60,
    days: [META_DAY_INDEX[w.dayOfWeek]],
    timezone_type: 'USER',
  }));
}

export class MetaAdapter implements PlatformAdapter {
  public readonly platform: Platform = 'META';
  private readonly client: MetaAdsClient;
  private readonly credentials: MetaAdsCredentials;

  constructor(options: MetaAdsClientOptions) {
    this.credentials = options.credentials;
    this.client = new MetaAdsClient(options);
  }

  async listAccounts(): Promise<AdAccountDomain[]> {
    const actId = ensureMetaActPrefix(this.credentials.adAccountId);
    const raw = await this.client.requestJson<MetaAdAccountRaw>('GET', `/${actId}`, {
      fields: 'id,name,currency,timezone_name,account_status',
    });
    return [normalizeMetaAccount(raw)];
  }

  async listStructure(accountExternalId: string): Promise<AccountStructure> {
    const actId = ensureMetaActPrefix(accountExternalId);

    const [accountRaw, campaignsRaw, adSetsRaw, adsRaw] = await Promise.all([
      this.client.requestJson<MetaAdAccountRaw>('GET', `/${actId}`, {
        fields: 'id,name,currency,timezone_name,account_status',
      }),
      this.client.paginateAll<MetaCampaignRaw>(`/${actId}/campaigns`, {
        fields:
          'id,name,objective,status,effective_status,daily_budget,lifetime_budget,bid_strategy,start_time,stop_time',
        limit: '200',
      }),
      this.client.paginateAll<MetaAdSetRaw>(`/${actId}/adsets`, {
        fields:
          'id,campaign_id,name,status,effective_status,daily_budget,lifetime_budget,bid_amount,targeting,learning_stage_info',
        limit: '200',
      }),
      this.client.paginateAll<MetaAdRaw>(`/${actId}/ads`, {
        fields:
          'id,adset_id,name,status,effective_status,quality_ranking,engagement_rate_ranking,conversion_rate_ranking,issues_info,creative{id,name,title,body,call_to_action_type,link_url,image_url,thumbnail_url,video_id,object_type}',
        limit: '200',
      }),
    ]);

    const account = normalizeMetaAccount(accountRaw);
    const campaigns = campaignsRaw.map((c) => normalizeMetaCampaign(c, account.externalId));
    const adGroups = adSetsRaw
      .map((s) => normalizeMetaAdSet(s))
      .filter((g): g is AdGroupDomain => g !== null);

    const creativesMap = new Map<string, CreativeDomain>();
    const ads: AdDomain[] = [];
    for (const rawAd of adsRaw) {
      if (rawAd.creative?.id && !creativesMap.has(rawAd.creative.id)) {
        creativesMap.set(
          rawAd.creative.id,
          normalizeMetaCreative(rawAd.creative, account.externalId),
        );
      }
      const normAd = normalizeMetaAd(rawAd);
      if (normAd) ads.push(normAd);
    }

    return {
      account,
      campaigns,
      adGroups,
      creatives: Array.from(creativesMap.values()),
      ads,
      keywords: [],
      negativeKeywords: [],
    };
  }

  async fetchMetrics(q: MetricQuery): Promise<MetricRow[]> {
    const level = q.level ?? 'CAMPAIGN';
    if (level === 'KEYWORD') {
      throw new NotSupportedError('Keyword-level metrics are not supported on platform META.');
    }

    const metaLevel =
      level === 'AD_GROUP'
        ? 'adset'
        : level === 'AD'
          ? 'ad'
          : level === 'ACCOUNT'
            ? 'account'
            : 'campaign';

    const actId = ensureMetaActPrefix(q.accountExternalId);
    const account = await this.client.requestJson<MetaAdAccountRaw>('GET', `/${actId}`, {
      fields: 'id,currency',
    });
    const currency = (account.currency ?? 'USD').toUpperCase();

    const rowsRaw = await this.client.fetchInsightsAsync(actId, {
      level: metaLevel,
      time_increment: 1,
      time_range: { since: q.from, until: q.to },
      fields: [
        'date_start',
        'campaign_id',
        'adset_id',
        'ad_id',
        'impressions',
        'clicks',
        'spend',
        'reach',
        'frequency',
        'actions',
        'action_values',
        'video_play_actions',
        'video_thruplay_watched_actions',
        'video_p25_watched_actions',
        'video_p50_watched_actions',
        'video_p75_watched_actions',
        'video_p100_watched_actions',
      ].join(','),
    });

    return rowsRaw
      .map((r) =>
        normalizeMetaInsightRow(
          r,
          actId,
          currency,
          level,
          this.credentials.conversionActionType,
        ),
      )
      .filter((r): r is MetricRow => r !== null);
  }

  async fetchBreakdown(q: BreakdownQuery): Promise<BreakdownRow[]> {
    const breakdownType = q.breakdownType ?? 'PLACEMENT';
    if (breakdownType === 'NETWORK') {
      throw new NotSupportedError('NETWORK breakdown is not supported on platform META.');
    }

    const metaBreakdowns: Record<string, string> = {
      DEVICE: 'device_platform',
      PLACEMENT: 'publisher_platform,platform_position',
      AGE_GENDER: 'age,gender',
      COUNTRY: 'country',
      REGION: 'region',
      HOUR_OF_DAY: 'hourly_stats_aggregated_by_advertiser_time_zone',
    };
    const breakdownParam = metaBreakdowns[breakdownType] ?? 'publisher_platform,platform_position';

    const actId = ensureMetaActPrefix(q.accountExternalId);
    const rowsRaw = await this.client.fetchInsightsAsync(actId, {
      level: 'campaign',
      time_increment: 1,
      time_range: { since: q.from, until: q.to },
      breakdowns: breakdownParam,
      fields: 'date_start,campaign_id,impressions,clicks,spend,actions,action_values',
    });

    return rowsRaw
      .map((r) =>
        normalizeMetaBreakdownRow(
          r,
          actId,
          breakdownType,
          this.credentials.conversionActionType,
        ),
      )
      .filter((r): r is BreakdownRow => r !== null);
  }

  async fetchSearchTerms(): Promise<SearchTermRow[]> {
    throw new NotSupportedError('Search terms are not supported on platform META.');
  }

  async fetchAuctionInsights(): Promise<AuctionInsightRow[]> {
    throw new NotSupportedError('Auction insights are not supported on platform META.');
  }

  async fetchQuality(q: QualityQuery): Promise<QualityRow[]> {
    const actId = ensureMetaActPrefix(q.accountExternalId);
    const adsRaw = await this.client.paginateAll<MetaAdRaw>(`/${actId}/ads`, {
      fields: 'id,quality_ranking,engagement_rate_ranking,conversion_rate_ranking',
      limit: '200',
    });

    return adsRaw.map((ad) => ({
      entityType: 'AD',
      entityExternalId: ad.id,
      platform: 'META',
      qualityRanking: ad.quality_ranking ?? null,
      engagementRanking: ad.engagement_rate_ranking ?? null,
      conversionRanking: ad.conversion_rate_ranking ?? null,
    }));
  }

  async validateDraft(draft: DraftPayload): Promise<ValidationResult> {
    const errors: ValidationIssue[] = [];
    const warnings: ValidationIssue[] = [];
    const payload = draft.payload;

    if (typeof payload['name'] !== 'string' || payload['name'].trim().length === 0) {
      errors.push({ path: 'name', code: 'REQUIRED', message: 'Campaign name is required.' });
    }
    if (draft.kind === 'CAMPAIGN' && typeof payload['objective'] !== 'string') {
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
        message: 'Special Ad Categories restrict age, gender, and ZIP code targeting on Meta.',
      });
    }

    return { valid: errors.length === 0, errors, warnings };
  }

  async createCampaign(draft: DraftPayload): Promise<ExternalRef> {
    const actId = ensureMetaActPrefix(draft.accountExternalId);
    const tree = await this.publishCampaignTree(draft);
    return {
      platform: 'META',
      accountExternalId: actId,
      entityType: 'CAMPAIGN',
      externalId: tree.campaignExternalId,
    };
  }

  /**
   * Single-click nested publish on Meta Marketing API v21.0:
   * Campaign (PAUSED, daily/lifetime minor units, Advantage+ Shopping, DPA catalog)
   * -> Ad Sets (PAUSED, targeting, dayparting schedule, promoted_object)
   * -> AdCreatives (object_story_spec) -> Ads (PAUSED).
   */
  async publishCampaignTree(draft: DraftPayload): Promise<PublishedCampaignTree> {
    const actId = ensureMetaActPrefix(draft.accountExternalId);
    const payload = draft.payload;

    const dailyBudgetMicros =
      payload['dailyBudgetMicros'] !== undefined && payload['dailyBudgetMicros'] !== null
        ? parseMicros(String(payload['dailyBudgetMicros']))
        : 0n;
    const lifetimeBudgetMicros =
      payload['lifetimeBudgetMicros'] !== undefined && payload['lifetimeBudgetMicros'] !== null
        ? parseMicros(String(payload['lifetimeBudgetMicros']))
        : 0n;

    const campaignBody: Record<string, unknown> = {
      name: String(payload['name']),
      objective: String(payload['objective'] ?? 'OUTCOME_SALES'),
      status: 'PAUSED', // Non-negotiable: ALWAYS created PAUSED
      special_ad_categories: Array.isArray(payload['specialAdCategories'])
        ? payload['specialAdCategories']
        : [],
    };

    if (lifetimeBudgetMicros > 0n) {
      campaignBody['lifetime_budget'] = microsToMetaMinorUnits(lifetimeBudgetMicros);
    } else if (dailyBudgetMicros > 0n) {
      campaignBody['daily_budget'] = microsToMetaMinorUnits(dailyBudgetMicros);
    }

    if (payload['advantagePlusShopping'] === true) {
      campaignBody['smart_promotion_type'] = 'GUIDED_CREATION';
      if (typeof payload['existingCustomerBudgetPct'] === 'number') {
        campaignBody['existing_customer_budget_percentage'] = payload['existingCustomerBudgetPct'];
      }
    }

    if (typeof payload['catalogId'] === 'string' && payload['catalogId'].length > 0) {
      campaignBody['promoted_object'] = { product_catalog_id: payload['catalogId'] };
    }

    if (typeof payload['startDate'] === 'string') {
      campaignBody['start_time'] = `${payload['startDate']}T00:00:00+0000`;
    }
    if (typeof payload['endDate'] === 'string') {
      campaignBody['stop_time'] = `${payload['endDate']}T23:59:59+0000`;
    }

    const createdCampaign = await this.client.requestJson<{ id: string }>(
      'POST',
      `/${actId}/campaigns`,
      undefined,
      campaignBody,
    );
    const campaignExternalId = createdCampaign.id;

    const rawSets = Array.isArray(payload['adSets'])
      ? payload['adSets']
      : Array.isArray(payload['adGroups'])
        ? payload['adGroups']
        : [];

    const publishedGroups: Array<PublishedCampaignTree['adGroups'][number]> = [];

    for (const rawSet of rawSets) {
      if (typeof rawSet !== 'object' || rawSet === null) continue;
      const s = rawSet as Record<string, unknown>;

      const setDaily =
        typeof s['dailyBudgetMicros'] === 'string' || typeof s['dailyBudgetMicros'] === 'bigint'
          ? parseMicros(s['dailyBudgetMicros'])
          : null;
      const setLifetime =
        typeof s['lifetimeBudgetMicros'] === 'string' ||
        typeof s['lifetimeBudgetMicros'] === 'bigint'
          ? parseMicros(s['lifetimeBudgetMicros'])
          : null;
      const setBid =
        typeof s['bidAmountMicros'] === 'string' || typeof s['bidAmountMicros'] === 'bigint'
          ? parseMicros(s['bidAmountMicros'])
          : null;

      const targeting =
        typeof s['audience'] === 'object' && s['audience'] !== null
          ? (s['audience'] as Record<string, unknown>)
          : typeof s['targeting'] === 'object' && s['targeting'] !== null
            ? (s['targeting'] as Record<string, unknown>)
            : {};

      const schedule = Array.isArray(s['adSchedule'])
        ? (s['adSchedule'] as AdScheduleWindowDomain[])
        : null;

      const adSetBody: Record<string, unknown> = {
        name: String(s['name'] ?? 'Ad Set'),
        campaign_id: campaignExternalId,
        status: 'PAUSED',
        billing_event: 'IMPRESSIONS',
        optimization_goal: String(s['optimizationGoal'] ?? 'OFFSITE_CONVERSIONS'),
        targeting,
      };

      if (setLifetime !== null && setLifetime > 0n) {
        adSetBody['lifetime_budget'] = microsToMetaMinorUnits(setLifetime);
      } else if (setDaily !== null && setDaily > 0n) {
        adSetBody['daily_budget'] = microsToMetaMinorUnits(setDaily);
      }

      if (setBid !== null && setBid > 0n) {
        adSetBody['bid_amount'] = microsToMetaMinorUnits(setBid);
      }

      if (schedule && schedule.length > 0) {
        adSetBody['adset_schedule'] = convertScheduleToMeta(schedule);
      }

      if (typeof s['pixelId'] === 'string' && s['pixelId'].length > 0) {
        adSetBody['promoted_object'] = {
          pixel_id: s['pixelId'],
          custom_event_type: String(s['conversionEvent'] ?? 'PURCHASE'),
        };
      } else if (typeof s['productSetId'] === 'string' && s['productSetId'].length > 0) {
        adSetBody['promoted_object'] = { product_set_id: s['productSetId'] };
      }

      const createdAdSet = await this.client.requestJson<{ id: string }>(
        'POST',
        `/${actId}/adsets`,
        undefined,
        adSetBody,
      );
      const adSetExtId = createdAdSet.id;

      const rawAds = Array.isArray(s['ads']) ? s['ads'] : [];
      const createdAds: Array<PublishedCampaignTree['adGroups'][number]['ads'][number]> = [];

      for (const rawAd of rawAds) {
        if (typeof rawAd !== 'object' || rawAd === null) continue;
        const adObj = rawAd as Record<string, unknown>;
        const adName = String(adObj['name'] ?? `${String(s['name'] ?? 'Ad Set')} Ad`);

        let creativeExternalId =
          typeof adObj['creativeExternalId'] === 'string' ? adObj['creativeExternalId'] : '';
        let creativeSummary: PublishedCampaignTree['adGroups'][number]['ads'][number]['creative'] =
          null;

        if (!creativeExternalId && typeof adObj['creative'] === 'object' && adObj['creative'] !== null) {
          const crIn = adObj['creative'] as Record<string, unknown>;
          const crType: CreativeTypeDomain =
            typeof crIn['type'] === 'string'
              ? (crIn['type'] as CreativeTypeDomain)
              : 'IMAGE';
          const headline = typeof crIn['headline'] === 'string' ? crIn['headline'] : null;
          const body = typeof crIn['primaryText'] === 'string' ? crIn['primaryText'] : null;
          const landingUrl = typeof crIn['linkUrl'] === 'string' ? crIn['linkUrl'] : null;
          const callToAction = typeof crIn['callToAction'] === 'string' ? crIn['callToAction'] : null;
          const mediaRef = typeof crIn['mediaRef'] === 'string' ? crIn['mediaRef'] : null;
          const pageId = typeof crIn['pageId'] === 'string' ? crIn['pageId'] : null;

          const publishedCr = await this.publishCreative({
            accountExternalId: actId,
            type: crType,
            name: `${adName} Creative`,
            headline,
            body,
            callToAction,
            landingUrl,
            mediaExternalId: mediaRef && !mediaRef.startsWith('http') ? mediaRef : null,
            mediaUrl: mediaRef && mediaRef.startsWith('http') ? mediaRef : null,
            pageId,
          });
          creativeExternalId = publishedCr.externalId;
          creativeSummary = {
            externalId: creativeExternalId,
            type: crType,
            name: `${adName} Creative`,
            headline,
            body,
            callToAction,
            landingUrl,
            mediaUrl: mediaRef,
            assets: null,
          };
        }

        const createdAd = await this.client.requestJson<{ id: string }>(
          'POST',
          `/${actId}/ads`,
          undefined,
          {
            name: adName,
            adset_id: adSetExtId,
            status: 'PAUSED',
            creative: { creative_id: creativeExternalId },
          },
        );

        createdAds.push({
          externalId: createdAd.id,
          name: adName,
          creative: creativeSummary,
        });
      }

      publishedGroups.push({
        externalId: adSetExtId,
        name: String(s['name'] ?? 'Ad Set'),
        dailyBudgetMicros: setDaily,
        lifetimeBudgetMicros: setLifetime,
        bidAmountMicros: setBid,
        targeting,
        adSchedule: schedule,
        ads: createdAds,
        keywords: [],
      });
    }

    return {
      campaignExternalId,
      adGroups: publishedGroups,
      negativeKeywords: [],
    };
  }

  async createAdGroup(draft: DraftPayload): Promise<ExternalRef> {
    const actId = ensureMetaActPrefix(draft.accountExternalId);
    const payload = draft.payload;
    const budgetMicros = payload['dailyBudgetMicros']
      ? parseMicros(String(payload['dailyBudgetMicros']))
      : 0n;

    const created = await this.client.requestJson<{ id: string }>(
      'POST',
      `/${actId}/adsets`,
      undefined,
      {
        name: String(payload['name']),
        campaign_id: String(payload['campaignExternalId'] ?? ''),
        status: 'PAUSED',
        ...(budgetMicros > 0n ? { daily_budget: microsToMetaMinorUnits(budgetMicros) } : {}),
        targeting: payload['audience'] ?? {},
      },
    );

    return {
      platform: 'META',
      accountExternalId: actId,
      entityType: 'AD_GROUP',
      externalId: created.id,
    };
  }

  async createAd(draft: DraftPayload): Promise<ExternalRef> {
    const actId = ensureMetaActPrefix(draft.accountExternalId);
    const payload = draft.payload;
    const created = await this.client.requestJson<{ id: string }>(
      'POST',
      `/${actId}/ads`,
      undefined,
      {
        name: String(payload['name']),
        adset_id: String(payload['adGroupExternalId'] ?? ''),
        status: 'PAUSED',
        creative: { creative_id: String(payload['creativeExternalId'] ?? '') },
      },
    );

    return {
      platform: 'META',
      accountExternalId: actId,
      entityType: 'AD',
      externalId: created.id,
    };
  }

  async setStatus(ref: ExternalRef, status: EntityStatus): Promise<void> {
    if (ref.entityType !== 'CAMPAIGN' && ref.entityType !== 'AD_GROUP' && ref.entityType !== 'AD') {
      throw new NotSupportedError(`MetaAdapter.setStatus not supported for ${ref.entityType}.`);
    }
    await this.client.requestJson('POST', `/${ref.externalId}`, undefined, {
      status: mapEntityStatusToMeta(status),
    });
  }

  async updateBudget(
    ref: ExternalRef,
    budget: Money,
    budgetKind: 'DAILY' | 'LIFETIME' = 'DAILY',
  ): Promise<void> {
    if (ref.entityType !== 'CAMPAIGN' && ref.entityType !== 'AD_GROUP') {
      throw new NotSupportedError(`MetaAdapter.updateBudget not supported for ${ref.entityType}.`);
    }
    const fieldName = budgetKind === 'LIFETIME' ? 'lifetime_budget' : 'daily_budget';
    await this.client.requestJson('POST', `/${ref.externalId}`, undefined, {
      [fieldName]: microsToMetaMinorUnits(budget.amountMicros),
    });
  }

  async updateSchedule(
    ref: ExternalRef,
    schedule: readonly AdScheduleWindowDomain[],
  ): Promise<void> {
    if (ref.entityType !== 'AD_GROUP') {
      throw new NotSupportedError(
        'Meta ad scheduling (adset_schedule) applies at the Ad Set (AD_GROUP) level.',
      );
    }
    await this.client.requestJson('POST', `/${ref.externalId}`, undefined, {
      adset_schedule: convertScheduleToMeta(schedule),
    });
  }

  async updateTargeting(ref: ExternalRef, targeting: Record<string, unknown>): Promise<void> {
    if (ref.entityType !== 'AD_GROUP') {
      throw new NotSupportedError('Meta targeting updates apply to Ad Sets (AD_GROUP) only.');
    }
    await this.client.requestJson('POST', `/${ref.externalId}`, undefined, { targeting });
  }

  async addKeywords(): Promise<ExternalRef[]> {
    throw new NotSupportedError('Keywords are not supported on platform META.');
  }

  async addNegativeKeywords(): Promise<ExternalRef[]> {
    throw new NotSupportedError('Negative keywords are not supported on platform META.');
  }

  async removeNegativeKeyword(): Promise<void> {
    throw new NotSupportedError('Negative keywords are not supported on platform META.');
  }

  // ─── Media & Creative Publishing (B.1) ───

  async uploadMediaAsset(input: UploadMediaAssetInput): Promise<MediaAssetDomain> {
    const actId = ensureMetaActPrefix(input.accountExternalId);

    if (input.kind === 'IMAGE') {
      const res = await this.client.requestJson<{
        images?: Record<string, { hash?: string; url?: string }>;
        hash?: string;
        url?: string;
      }>('POST', `/${actId}/adimages`, undefined, {
        name: input.name,
        ...(input.contentBase64 ? { bytes: input.contentBase64 } : {}),
        ...(input.sourceUrl ? { url: input.sourceUrl } : {}),
      });

      const firstImg = res.images ? Object.values(res.images)[0] : undefined;
      const hash = firstImg?.hash ?? res.hash ?? '';
      const url = firstImg?.url ?? res.url ?? input.sourceUrl ?? null;

      return {
        accountExternalId: actId,
        platform: 'META',
        externalId: hash,
        kind: 'IMAGE',
        name: input.name,
        mimeType: input.mimeType,
        url,
        thumbnailUrl: url,
      };
    }

    const res = await this.client.requestJson<{ id: string; picture?: string }>(
      'POST',
      `/${actId}/advideos`,
      undefined,
      {
        title: input.name,
        ...(input.sourceUrl ? { file_url: input.sourceUrl } : {}),
        ...(input.contentBase64 ? { source: input.contentBase64 } : {}),
      },
    );

    return {
      accountExternalId: actId,
      platform: 'META',
      externalId: res.id,
      kind: 'VIDEO',
      name: input.name,
      mimeType: input.mimeType,
      url: input.sourceUrl ?? null,
      thumbnailUrl: res.picture ?? null,
    };
  }

  async publishCreative(input: PublishCreativeInput): Promise<ExternalRef> {
    const actId = ensureMetaActPrefix(input.accountExternalId);
    const pageId = input.pageId ?? '0';

    const objectStorySpec: Record<string, unknown> = {
      page_id: pageId,
    };

    if (input.type === 'VIDEO') {
      objectStorySpec['video_data'] = {
        video_id: input.mediaExternalId ?? '',
        title: input.headline ?? input.name,
        message: input.body ?? '',
        call_to_action: {
          type: input.callToAction ?? 'LEARN_MORE',
          value: { link: input.landingUrl ?? 'https://example.com' },
        },
      };
    } else {
      objectStorySpec['link_data'] = {
        link: input.landingUrl ?? 'https://example.com',
        message: input.body ?? '',
        name: input.headline ?? input.name,
        ...(input.mediaExternalId ? { image_hash: input.mediaExternalId } : {}),
        ...(input.mediaUrl ? { picture: input.mediaUrl } : {}),
        ...(input.callToAction ? { call_to_action: { type: input.callToAction } } : {}),
      };
    }

    const created = await this.client.requestJson<{ id: string }>(
      'POST',
      `/${actId}/adcreatives`,
      undefined,
      {
        name: input.name,
        object_story_spec: objectStorySpec,
      },
    );

    return {
      platform: 'META',
      accountExternalId: actId,
      entityType: 'AD',
      externalId: created.id,
    };
  }

  // ─── Audiences, Pixels/Conversions & Discovery (B.3) ───

  async listAudiences(accountExternalId: string): Promise<AudienceDomain[]> {
    const actId = ensureMetaActPrefix(accountExternalId);
    const rows = await this.client.paginateAll<{
      id: string;
      name?: string;
      subtype?: string;
      description?: string;
      approximate_count_lower_bound?: number;
    }>(`/${actId}/customaudiences`, {
      fields: 'id,name,subtype,description,approximate_count_lower_bound',
      limit: '200',
    });

    return rows.map((r) => ({
      accountExternalId: actId,
      platform: 'META',
      externalId: r.id,
      name: r.name ?? `Audience ${r.id}`,
      kind:
        r.subtype === 'LOOKALIKE'
          ? 'LOOKALIKE'
          : r.subtype === 'WEBSITE'
            ? 'WEBSITE_REMARKETING'
            : 'CUSTOM_LIST',
      description: r.description ?? null,
      memberCount: r.approximate_count_lower_bound ?? 0,
    }));
  }

  async createCustomAudience(input: CreateCustomAudienceInput): Promise<AudienceDomain> {
    const actId = ensureMetaActPrefix(input.accountExternalId);
    const created = await this.client.requestJson<{ id: string }>(
      'POST',
      `/${actId}/customaudiences`,
      undefined,
      {
        name: input.name,
        description: input.description ?? '',
        subtype: input.kind === 'WEBSITE_REMARKETING' ? 'WEBSITE' : 'CUSTOM',
        customer_file_source: 'USER_PROVIDED_ONLY',
        retention_days: input.retentionDays,
      },
    );

    return {
      accountExternalId: actId,
      platform: 'META',
      externalId: created.id,
      name: input.name,
      kind: input.kind,
      description: input.description ?? null,
      memberCount: 0,
    };
  }

  async uploadAudienceMembers(
    input: HashedAudienceMembersInput,
  ): Promise<{ uploaded: number }> {
    let schema: string[];
    let data: string[][];

    if (input.sha256Emails.length > 0 && input.sha256Phones.length === 0) {
      schema = ['EMAIL'];
      data = input.sha256Emails.map((e) => [e]);
    } else if (input.sha256Phones.length > 0 && input.sha256Emails.length === 0) {
      schema = ['PHONE'];
      data = input.sha256Phones.map((p) => [p]);
    } else {
      schema = ['EMAIL', 'PHONE'];
      const len = Math.max(input.sha256Emails.length, input.sha256Phones.length);
      data = Array.from({ length: len }, (_, idx) => [
        input.sha256Emails[idx] ?? '',
        input.sha256Phones[idx] ?? '',
      ]);
    }

    if (data.length > 0) {
      await this.client.requestJson<{ audience_id?: string; num_received?: number }>(
        'POST',
        `/${input.audienceExternalId}/users`,
        undefined,
        {
          payload: { schema, data },
        },
      );
    }

    return { uploaded: data.length };
  }

  async createLookalikeAudience(input: CreateLookalikeAudienceInput): Promise<AudienceDomain> {
    const actId = ensureMetaActPrefix(input.accountExternalId);
    const created = await this.client.requestJson<{ id: string }>(
      'POST',
      `/${actId}/customaudiences`,
      undefined,
      {
        name: input.name,
        subtype: 'LOOKALIKE',
        origin_audience_id: input.sourceAudienceExternalId,
        lookalike_spec: {
          type: 'similarity',
          country: input.country.toUpperCase(),
          ratio: input.ratio,
        },
      },
    );

    return {
      accountExternalId: actId,
      platform: 'META',
      externalId: created.id,
      name: input.name,
      kind: 'LOOKALIKE',
      description: `${Math.round(input.ratio * 100)}% Lookalike in ${input.country.toUpperCase()}`,
      memberCount: 0,
    };
  }

  async listConversionTrackers(accountExternalId: string): Promise<ConversionTrackerDomain[]> {
    const actId = ensureMetaActPrefix(accountExternalId);
    const [pixels, customConvs] = await Promise.all([
      this.client.paginateAll<{ id: string; name?: string }>(`/${actId}/adspixels`, {
        fields: 'id,name',
        limit: '100',
      }),
      this.client.paginateAll<{ id: string; name?: string; custom_event_type?: string }>(
        `/${actId}/customconversions`,
        {
          fields: 'id,name,custom_event_type',
          limit: '100',
        },
      ),
    ]);

    return [
      ...pixels.map((p) => ({
        accountExternalId: actId,
        platform: 'META' as const,
        externalId: p.id,
        name: p.name ?? `Pixel ${p.id}`,
        kind: 'PIXEL' as const,
        category: 'PURCHASE',
      })),
      ...customConvs.map((c) => ({
        accountExternalId: actId,
        platform: 'META' as const,
        externalId: c.id,
        name: c.name ?? `Custom Conversion ${c.id}`,
        kind: 'CUSTOM_CONVERSION' as const,
        category: c.custom_event_type ?? null,
      })),
    ];
  }

  async createConversionTracker(
    input: CreateConversionTrackerInput,
  ): Promise<ConversionTrackerDomain> {
    if (input.kind === 'GOOGLE_CONVERSION_ACTION') {
      throw new NotSupportedError('GOOGLE_CONVERSION_ACTION is not supported on platform META.');
    }

    const actId = ensureMetaActPrefix(input.accountExternalId);
    if (input.kind === 'PIXEL') {
      const created = await this.client.requestJson<{ id: string }>(
        'POST',
        `/${actId}/adspixels`,
        undefined,
        { name: input.name },
      );
      return {
        accountExternalId: actId,
        platform: 'META',
        externalId: created.id,
        name: input.name,
        kind: 'PIXEL',
        category: input.category,
      };
    }

    const created = await this.client.requestJson<{ id: string }>(
      'POST',
      `/${actId}/customconversions`,
      undefined,
      {
        name: input.name,
        custom_event_type: input.category,
        ...(input.rule ? { rule: JSON.stringify(input.rule) } : {}),
      },
    );

    return {
      accountExternalId: actId,
      platform: 'META',
      externalId: created.id,
      name: input.name,
      kind: 'CUSTOM_CONVERSION',
      category: input.category,
    };
  }

  async sendConversionEvents(input: SendConversionEventsInput): Promise<{ received: number }> {
    const data = input.events.map((ev) => ({
      event_name: ev.eventName,
      event_time: Math.floor(new Date(ev.eventTimeIso).getTime() / 1000),
      event_id: ev.eventId,
      action_source: 'website',
      ...(ev.eventSourceUrl ? { event_source_url: ev.eventSourceUrl } : {}),
      user_data: {
        ...(ev.sha256Email ? { em: [ev.sha256Email] } : {}),
        ...(ev.sha256Phone ? { ph: [ev.sha256Phone] } : {}),
        ...(ev.fbclid ? { fbc: ev.fbclid } : {}),
      },
      custom_data: {
        currency: ev.currency,
        value: Number(microsToDecimalString(ev.valueMicros, 2)),
        ...(ev.orderId ? { order_id: ev.orderId } : {}),
      },
    }));

    const res = await this.client.requestJson<{ events_received?: number }>(
      'POST',
      `/${input.trackerExternalId}/events`,
      undefined,
      { data },
    );

    return { received: res.events_received ?? data.length };
  }

  async searchTargetingOptions(input: TargetingSearchInput): Promise<TargetingOptionDomain[]> {
    const metaType =
      input.type === 'GEO'
        ? 'adgeolocation'
        : input.type === 'BEHAVIOR'
          ? 'adbehavior'
          : 'adinterest';

    const res = await this.client.requestJson<{
      data?: Array<{
        id?: string;
        key?: string;
        name?: string;
        audience_size_lower_bound?: number;
        audience_size_upper_bound?: number;
        path?: string[];
      }>;
    }>('GET', '/search', {
      type: metaType,
      q: input.query,
      limit: '25',
    });

    return (res.data ?? []).map((item) => ({
      id: item.id ?? item.key ?? '',
      name: item.name ?? '',
      type: input.type,
      audienceSizeLower: item.audience_size_lower_bound ?? null,
      audienceSizeUpper: item.audience_size_upper_bound ?? null,
      ...(item.path ? { path: item.path } : {}),
    }));
  }

  async generateKeywordIdeas(_input?: KeywordIdeasInput): Promise<KeywordIdeaDomain[]> {
    throw new NotSupportedError(
      'Keyword Planner ideas are Google-only; use searchTargetingOptions on META.',
    );
  }

  // ─── Extensions, Instant Lead Forms, Catalogs & Experiments (B.4) ───

  async createExtension(input: CreateExtensionInput): Promise<ExternalRef> {
    if (input.kind !== 'META_INSTANT_FORM') {
      throw new NotSupportedError(`Extension kind ${input.kind} is not supported on platform META.`);
    }

    const actId = ensureMetaActPrefix(input.accountExternalId);
    const pageId = String(input.spec['pageId'] ?? '0');

    const created = await this.client.requestJson<{ id: string }>(
      'POST',
      `/${pageId}/leadgen_forms`,
      undefined,
      {
        name: input.name,
        questions: Array.isArray(input.spec['questions'])
          ? input.spec['questions']
          : [{ type: 'EMAIL' }, { type: 'FULL_NAME' }],
        privacy_policy: {
          url: String(input.spec['privacyPolicyUrl'] ?? 'https://example.com/privacy'),
        },
        ...(typeof input.spec['followUpActionUrl'] === 'string'
          ? { follow_up_action_url: input.spec['followUpActionUrl'] }
          : {}),
      },
    );

    return {
      platform: 'META',
      accountExternalId: actId,
      entityType: 'CAMPAIGN',
      externalId: created.id,
    };
  }

  async fetchLeads(
    _accountExternalId: string,
    formExternalId: string,
  ): Promise<LeadRecordDomain[]> {
    const rows = await this.client.paginateAll<{
      id: string;
      created_time?: string;
      campaign_id?: string;
      ad_id?: string;
      field_data?: Array<{ name?: string; values?: string[] }>;
    }>(`/${formExternalId}/leads`, {
      fields: 'id,created_time,field_data,campaign_id,ad_id',
      limit: '200',
    });

    return rows.map((r) => ({
      externalId: r.id,
      submittedAtIso: r.created_time ?? new Date().toISOString(),
      fieldData: (r.field_data ?? []).map((f) => ({
        name: f.name ?? 'field',
        values: f.values ?? [],
      })),
      campaignExternalId: r.campaign_id ?? null,
      adExternalId: r.ad_id ?? null,
    }));
  }

  async listProductCatalogs(accountExternalId: string): Promise<ProductCatalogDomain[]> {
    const actId = ensureMetaActPrefix(accountExternalId);
    const rows = await this.client.paginateAll<{
      id: string;
      name?: string;
      product_count?: number;
      product_sets?: { data?: Array<Record<string, unknown>> };
    }>(`/${actId}/product_catalogs`, {
      fields: 'id,name,product_count,product_sets{id,name,product_count}',
      limit: '100',
    });

    return rows.map((r) => ({
      accountExternalId: actId,
      platform: 'META',
      externalId: r.id,
      name: r.name ?? `Catalog ${r.id}`,
      itemCount: r.product_count ?? 0,
      productSets: r.product_sets?.data ?? [],
    }));
  }

  async createExperiment(input: CreateExperimentInput): Promise<ExternalRef> {
    const actId = ensureMetaActPrefix(input.accountExternalId);
    const startUnix = input.startDate
      ? Math.floor(new Date(`${input.startDate}T00:00:00Z`).getTime() / 1000)
      : Math.floor(Date.now() / 1000) + 86_400; // Future start = paused/scheduled state
    const endUnix = input.endDate
      ? Math.floor(new Date(`${input.endDate}T23:59:59Z`).getTime() / 1000)
      : startUnix + 14 * 86_400;

    const created = await this.client.requestJson<{ id: string }>(
      'POST',
      `/${actId}/ad_studies`,
      undefined,
      {
        name: input.name,
        description: input.hypothesis ?? '',
        type: 'SPLIT_TEST',
        start_time: startUnix,
        end_time: endUnix,
        cells: [
          {
            name: 'Control',
            treatment_percentage: 100 - input.trafficSplitPct,
            campaigns: [input.controlCampaignExternalId],
          },
          {
            name: 'Treatment',
            treatment_percentage: input.trafficSplitPct,
            campaigns: [input.treatmentCampaignExternalId],
          },
        ],
      },
    );

    return {
      platform: 'META',
      accountExternalId: actId,
      entityType: 'CAMPAIGN',
      externalId: created.id,
    };
  }

  async checkConnection(): Promise<ConnectionReport> {
    const checks: ConnectionCheckItem[] = [];
    const whatToFix: string[] = [];
    let grantedScopes: string[] = [];

    // 1. Check token validity + granted scopes via /me/permissions
    try {
      const permsRes = await this.client.requestJson<{ data?: MetaPermissionRaw[] }>(
        'GET',
        '/me/permissions',
      );
      grantedScopes = (permsRes.data ?? [])
        .filter((p) => p.status === 'granted')
        .map((p) => p.permission);

      checks.push({ name: 'token_valid', ok: true });
    } catch (err) {
      checks.push({
        name: 'token_valid',
        ok: false,
        message: err instanceof Error ? err.message : 'Meta System User token invalid.',
      });
      whatToFix.push('Generate a new System User token in Meta Business Settings.');
      return {
        platform: 'META',
        status: err instanceof AuthError ? 'EXPIRED' : 'FAILED',
        grantedScopes: [],
        accessLevel: null,
        tokenExpiresAt: null,
        checks,
        whatToFix,
      };
    }

    const missingScopes = REQUIRED_META_SCOPES.filter((s) => !grantedScopes.includes(s));
    if (missingScopes.length > 0) {
      checks.push({
        name: 'required_scopes',
        ok: false,
        missing: [...missingScopes],
        message: `Meta: ${missingScopes.join(', ')} permission is missing.`,
      });
      whatToFix.push(`Grant ${missingScopes.join(', ')} to the System User.`);
    } else {
      checks.push({ name: 'required_scopes', ok: true });
    }

    // 2. Check ad account visibility
    const actId = ensureMetaActPrefix(this.credentials.adAccountId);
    let accountVisible = false;
    try {
      const account = await this.client.requestJson<MetaAdAccountRaw>('GET', `/${actId}`, {
        fields: 'id,name,currency,timezone_name,account_status',
      });
      accountVisible = Boolean(account.id);
      checks.push({ name: 'ad_account_visible', ok: accountVisible, value: account.id });
    } catch (err) {
      const msg =
        err instanceof PermissionError
          ? err.message
          : `Ad account ${actId} is not accessible with this token.`;
      checks.push({ name: 'ad_account_visible', ok: false, message: msg });
      whatToFix.push(`Assign ad account ${actId} to the System User in Meta Business Settings.`);
    }

    checks.push({ name: 'api_access_level', ok: true, value: 'STANDARD' });

    const allOk = missingScopes.length === 0 && accountVisible;
    return {
      platform: 'META',
      status: allOk ? 'HEALTHY' : 'FAILED',
      grantedScopes,
      accessLevel: 'STANDARD',
      tokenExpiresAt: null,
      checks,
      whatToFix,
    };
  }
}

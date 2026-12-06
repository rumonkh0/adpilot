import {
  BreakdownType,
  EntityStatus,
  microsToDecimalString,
  Money,
  parseMicros,
  Platform,
} from '@adpilot/shared';
import {
  AdPilotError,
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
  PromotablePageDomain,
  PublishCreativeInput,
  PublishedCampaignTree,
  QualityQuery,
  QualityRow,
  SearchTermRow,
  SendConversionEventsInput,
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


const EU_DSA_COUNTRIES = new Set([
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE',
  'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE',
]);

const META_CATEGORIES_WITH_RESTRICTED_AGES = new Set([
  'HOUSING', 'EMPLOYMENT', 'CREDIT', 'FINANCIAL_PRODUCTS_SERVICES',
]);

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

function formatMetaTimestamp(dateOrIso: string, endOfDay = false): string {
  if (dateOrIso.includes('T')) return dateOrIso;
  return endOfDay ? `${dateOrIso}T23:59:59+0000` : `${dateOrIso}T00:00:00+0000`;
}

/**
 * Official Meta Conversions API `fbc` format: `fb.1.<creation_time_ms>.<fbclid>`.
 * Preserves already-formatted `fb.1.*` values as-is.
 */
function formatMetaFbc(rawFbclid: string, eventTimeIso: string): string {
  const trimmed = rawFbclid.trim();
  if (/^fb\.1\.\d+\./.test(trimmed)) return trimmed;
  const parsedMs = new Date(eventTimeIso).getTime();
  const creationTimeMs = Number.isFinite(parsedMs) ? parsedMs : Date.now();
  return `fb.1.${creationTimeMs}.${trimmed}`;
}

function ensureImageFilename(name: string, mimeType: string): string {
  const trimmed = name.trim() || 'ad-image';
  if (/\.(png|jpe?g|gif|webp|bmp)$/i.test(trimmed)) return trimmed;
  const lowerMime = mimeType.toLowerCase();
  if (lowerMime.includes('png')) return `${trimmed}.png`;
  if (lowerMime.includes('webp')) return `${trimmed}.webp`;
  if (lowerMime.includes('gif')) return `${trimmed}.gif`;
  return `${trimmed}.jpg`;
}

function extractTargetedCountries(targeting: Record<string, unknown>): string[] {
  const geoLocs = targeting['geo_locations'];
  if (typeof geoLocs === 'object' && geoLocs !== null) {
    const countries = (geoLocs as Record<string, unknown>)['countries'];
    if (Array.isArray(countries)) return countries.map((c) => String(c).toUpperCase());
  }
  if (Array.isArray(targeting['geo'])) {
    return (targeting['geo'] as unknown[]).map((c) => String(c).toUpperCase());
  }
  return [];
}

function metaAdSetOptimizationGoal(adSet: Record<string, unknown>): string {
  return String(adSet['optimizationGoal'] ?? 'OFFSITE_CONVERSIONS');
}

function buildMetaPromotedObject(adSet: Record<string, unknown>): Record<string, string> | undefined {
  const pixelId = typeof adSet['pixelId'] === 'string' ? adSet['pixelId'].trim() : '';
  const productSetId = typeof adSet['productSetId'] === 'string' ? adSet['productSetId'].trim() : '';
  if (pixelId) {
    return {
      pixel_id: pixelId,
      custom_event_type: String(adSet['conversionEvent'] ?? '').trim() || 'PURCHASE',
    };
  }
  return productSetId ? { product_set_id: productSetId } : undefined;
}

const META_PLACEMENT_MAP: Readonly<
  Record<
    string,
    {
      platform: 'facebook' | 'instagram' | 'audience_network' | 'messenger';
      positionKey?: 'facebook_positions' | 'instagram_positions' | 'audience_network_positions';
      position?: string;
    }
  >
> = {
  facebook_feed: { platform: 'facebook', positionKey: 'facebook_positions', position: 'feed' },
  facebook_stories: { platform: 'facebook', positionKey: 'facebook_positions', position: 'story' },
  facebook_reels: {
    platform: 'facebook',
    positionKey: 'facebook_positions',
    position: 'facebook_reels',
  },
  facebook_marketplace: {
    platform: 'facebook',
    positionKey: 'facebook_positions',
    position: 'marketplace',
  },
  instagram_feed: { platform: 'instagram', positionKey: 'instagram_positions', position: 'stream' },
  instagram_stories: {
    platform: 'instagram',
    positionKey: 'instagram_positions',
    position: 'story',
  },
  instagram_reels: { platform: 'instagram', positionKey: 'instagram_positions', position: 'reels' },
  instagram_explore: {
    platform: 'instagram',
    positionKey: 'instagram_positions',
    position: 'explore',
  },
  audience_network: {
    platform: 'audience_network',
    positionKey: 'audience_network_positions',
    position: 'classic',
  },
};

function parseMetaTargetingEntities(raw: unknown): Array<{ id: string; name?: string }> {
  if (!Array.isArray(raw)) return [];
  const items: Array<{ id: string; name?: string }> = [];
  for (const entry of raw) {
    if (typeof entry === 'object' && entry !== null) {
      const obj = entry as Record<string, unknown>;
      const id = typeof obj['id'] === 'string' ? obj['id'].trim() : '';
      const name = typeof obj['name'] === 'string' ? obj['name'].trim() : undefined;
      if (id.length > 0) {
        items.push({ id, ...(name ? { name } : {}) });
      }
    } else if (typeof entry === 'string') {
      const trimmed = entry.trim();
      if (/^\d+$/.test(trimmed)) {
        items.push({ id: trimmed });
      }
    }
  }
  return items;
}

/**
 * Translates AdPilot's camelCase Wizard `audience` + `placements` structure into the
 * official Meta Marketing API `targeting` spec. Already-native Meta `targeting` objects
 * (`geo_locations`, `flexible_spec`, `publisher_platforms`, `age_min`) pass through unchanged.
 */
export function buildMetaTargetingSpec(
  rawInput: Record<string, unknown> | null | undefined,
  rawPlacements?: unknown,
): Record<string, unknown> {
  const src = rawInput ?? {};
  const isAlreadyMetaNative =
    src['geo_locations'] !== undefined ||
    src['flexible_spec'] !== undefined ||
    src['publisher_platforms'] !== undefined ||
    src['age_min'] !== undefined;

  if (isAlreadyMetaNative && src['ageMin'] === undefined && src['geo'] === undefined) {
    return src;
  }

  const out: Record<string, unknown> = {};

  if (typeof src['ageMin'] === 'number' && Number.isFinite(src['ageMin'])) {
    out['age_min'] = Math.max(13, Math.min(65, Math.round(src['ageMin'])));
  }
  if (typeof src['ageMax'] === 'number' && Number.isFinite(src['ageMax'])) {
    out['age_max'] = Math.max(18, Math.min(65, Math.round(src['ageMax'])));
  }

  if (Array.isArray(src['genders'])) {
    const mappedGenders = (src['genders'] as unknown[])
      .map((g) => String(g).toUpperCase())
      .flatMap((g) => (g === 'MALE' || g === '1' ? [1] : g === 'FEMALE' || g === '2' ? [2] : []));
    if (mappedGenders.length > 0 && mappedGenders.length < 2) {
      out['genders'] = mappedGenders;
    }
  }

  const countries = Array.isArray(src['geo'])
    ? (src['geo'] as unknown[])
        .map((c) => String(c).trim().toUpperCase())
        .filter((c) => /^[A-Z]{2}$/.test(c))
    : [];
  const customAudiences = Array.isArray(src['customAudienceIds'])
    ? (src['customAudienceIds'] as unknown[])
        .map((id) => String(id).trim())
        .filter(Boolean)
        .map((id) => ({ id }))
    : [];

  if (countries.length > 0) {
    out['geo_locations'] = { countries };
  } else if (customAudiences.length === 0) {
    out['geo_locations'] = { countries: ['BD'] };
  }

  if (customAudiences.length > 0) {
    out['custom_audiences'] = customAudiences;
  }

  const flexibleSpec: Array<Record<string, unknown>> = [];
  const interests = parseMetaTargetingEntities(src['interests']);
  if (interests.length > 0) {
    flexibleSpec.push({ interests });
  }
  const behaviors = parseMetaTargetingEntities(src['behaviors']);
  if (behaviors.length > 0) {
    flexibleSpec.push({ behaviors });
  }
  if (flexibleSpec.length > 0) {
    out['flexible_spec'] = flexibleSpec;
  }

  if (Array.isArray(rawPlacements) && rawPlacements.length > 0) {
    const platforms = new Set<string>();
    const positionsByKey: Record<string, Set<string>> = {};
    for (const p of rawPlacements) {
      const spec = META_PLACEMENT_MAP[String(p).toLowerCase()];
      if (!spec) continue;
      platforms.add(spec.platform);
      if (spec.positionKey && spec.position) {
        positionsByKey[spec.positionKey] ??= new Set<string>();
        positionsByKey[spec.positionKey]!.add(spec.position);
      }
    }
    if (platforms.size > 0) {
      out['publisher_platforms'] = Array.from(platforms);
      for (const [k, set] of Object.entries(positionsByKey)) {
        out[k] = Array.from(set);
      }
    }
  }

  return out;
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
          'id,adset_id,name,status,effective_status,issues_info,creative{id,name,title,body,call_to_action_type,link_url,image_url,thumbnail_url,video_id,object_type}',
        limit: '200',
      }),
    ]);

    const account = normalizeMetaAccount(accountRaw);
    const campaigns = campaignsRaw.map((c) =>
      normalizeMetaCampaign(c, account.externalId, account.currency),
    );
    const adGroups = adSetsRaw
      .map((s) => normalizeMetaAdSet(s, account.currency))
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
    if (!supportsBreakdownType('META', breakdownType)) {
      throw new NotSupportedError(`${breakdownType} breakdown is not supported on platform META.`, {
        platform: 'META',
        breakdownType,
      });
    }

    const metaBreakdowns: Partial<Record<BreakdownType, string>> = {
      DEVICE: 'device_platform',
      PLACEMENT: 'publisher_platform,platform_position',
      AGE_GENDER: 'age,gender',
      COUNTRY: 'country',
      REGION: 'region',
      HOUR_OF_DAY: 'hourly_stats_aggregated_by_advertiser_time_zone',
      HOUR_X_DAY: 'hourly_stats_aggregated_by_advertiser_time_zone',
    };
    const breakdownParam = metaBreakdowns[breakdownType];

    const actId = ensureMetaActPrefix(q.accountExternalId);
    const rowsRaw = await this.client.fetchInsightsAsync(actId, {
      level: 'campaign',
      time_increment: 1,
      time_range: { since: q.from, until: q.to },
      ...(breakdownParam ? { breakdowns: breakdownParam } : {}),
      fields: 'date_start,campaign_id,impressions,clicks,spend,actions,action_values',
    });

    const normalized = rowsRaw
      .map((r) =>
        normalizeMetaBreakdownRow(
          r,
          actId,
          breakdownType,
          this.credentials.conversionActionType,
        ),
      )
      .filter((r): r is BreakdownRow => r !== null);
    return aggregateBreakdownRows(normalized);
  }

  async fetchSearchTerms(): Promise<SearchTermRow[]> {
    throw new NotSupportedError('Search terms are not supported on platform META.');
  }

  async fetchAuctionInsights(): Promise<AuctionInsightRow[]> {
    throw new NotSupportedError('Auction insights are not supported on platform META.');
  }

  async fetchQuality(q: QualityQuery): Promise<QualityRow[]> {
    const actId = ensureMetaActPrefix(q.accountExternalId);
    const rowsRaw = await this.client.fetchInsightsAsync(actId, {
      level: 'ad',
      date_preset: 'last_30d',
      fields: 'ad_id,quality_ranking,engagement_rate_ranking,conversion_rate_ranking',
    });

    const results: QualityRow[] = [];
    const seenAdIds = new Set<string>();
    for (const row of rowsRaw) {
      if (!row.ad_id || seenAdIds.has(row.ad_id)) continue;
      seenAdIds.add(row.ad_id);
      results.push({
        entityType: 'AD',
        entityExternalId: row.ad_id,
        platform: 'META',
        qualityRanking: row.quality_ranking ?? null,
        engagementRanking: row.engagement_rate_ranking ?? null,
        conversionRanking: row.conversion_rate_ranking ?? null,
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
    if (draft.kind === 'CAMPAIGN') {
      errors.push(...this.resolveSpecialAdCategoryTargeting(payload).issues);
    }
    errors.push(...this.validatePromotedObjects(draft));

    const hasCampaignDaily =
      payload['dailyBudgetMicros'] !== undefined && payload['dailyBudgetMicros'] !== null;
    const hasCampaignLifetime =
      payload['lifetimeBudgetMicros'] !== undefined && payload['lifetimeBudgetMicros'] !== null;
    const hasCampaignBudget = hasCampaignDaily || hasCampaignLifetime;

    const rawSets = Array.isArray(payload['adSets'])
      ? payload['adSets']
      : Array.isArray(payload['adGroups'])
        ? payload['adGroups']
        : [];

    rawSets.forEach((rawSet: unknown, idx: number) => {
      if (typeof rawSet !== 'object' || rawSet === null) return;
      const s = rawSet as Record<string, unknown>;
      const hasSetBudget =
        (s['dailyBudgetMicros'] !== undefined && s['dailyBudgetMicros'] !== null) ||
        (s['lifetimeBudgetMicros'] !== undefined && s['lifetimeBudgetMicros'] !== null);

      if (hasCampaignBudget && hasSetBudget) {
        warnings.push({
          path: `adSets[${idx}]`,
          code: 'CBO_ADSET_BUDGET_CONFLICT',
          message:
            'Campaign-level budget (CBO) is set; Ad Set budgets will be omitted on Meta to avoid CBO/ABO conflict.',
        });
      }

      const schedule = Array.isArray(s['adSchedule']) ? s['adSchedule'] : [];
      if (schedule.length > 0) {
        const hasLifetime =
          hasCampaignLifetime ||
          (s['lifetimeBudgetMicros'] !== undefined && s['lifetimeBudgetMicros'] !== null);
        const hasEnd =
          typeof s['endTime'] === 'string' ||
          typeof s['endDate'] === 'string' ||
          typeof payload['endDate'] === 'string';
        if (!hasLifetime || !hasEnd) {
          errors.push({
            path: `adSets[${idx}].adSchedule`,
            code: 'META_SCHEDULE_REQUIRES_LIFETIME_AND_END_TIME',
            message:
              'Meta adset_schedule (dayparting) requires both a lifetimeBudgetMicros and an endDate/endTime.',
          });
        }
      }

      const targeting = this.buildDraftAdSetTargeting(s);
      const countries = extractTargetedCountries(targeting);
      const targetsEu = countries.some((c) => EU_DSA_COUNTRIES.has(c));
      const hasDsa =
        Boolean(s['dsaBeneficiary'] ?? payload['dsaBeneficiary']) &&
        Boolean(s['dsaPayor'] ?? payload['dsaPayor']);
      if (targetsEu && !hasDsa) {
        warnings.push({
          path: `adSets[${idx}]`,
          code: 'META_DSA_COMPLIANCE_WARNING',
          message:
            'EU targeting requires dsaBeneficiary and dsaPayor on the Ad Set unless default DSA values are configured on the Meta Ad Account.',
        });
      }

      const rawAds = Array.isArray(s['ads']) ? s['ads'] : [];
      rawAds.forEach((rawAd: unknown, adIdx: number) => {
        if (typeof rawAd !== 'object' || rawAd === null) return;
        const adObj = rawAd as Record<string, unknown>;
        if (!adObj['creativeExternalId'] && typeof adObj['creative'] === 'object' && adObj['creative'] !== null) {
          const crIn = adObj['creative'] as Record<string, unknown>;
          const pageId = typeof crIn['pageId'] === 'string' ? crIn['pageId'].trim() : '';
          if (pageId.length === 0 || pageId === '0') {
            errors.push({
              path: `adSets[${idx}].ads[${adIdx}].creative.pageId`,
              code: 'META_PAGE_ID_REQUIRED',
              message: 'Meta ad creatives require a valid Facebook Page ID (pageId).',
            });
          }
        }
      });
    });

    if (draft.kind === 'CAMPAIGN' && errors.length === 0) {
      const actId = ensureMetaActPrefix(draft.accountExternalId);
      const currency = typeof payload['currency'] === 'string' ? payload['currency'] : 'USD';
      try {
        await this.client.requestJson('POST', `/${actId}/campaigns`, undefined, {
          ...this.buildCampaignBody(payload, currency),
          execution_options: ['validate_only'],
        });
      } catch (err) {
        if (!(err instanceof PlatformValidationError)) throw err;
        errors.push({ path: 'payload', code: 'META_VALIDATE_ONLY_FAILED', message: err.message });
      }
    }

    return { valid: errors.length === 0, errors, warnings };
  }

  private getDraftAdSets(payload: Record<string, unknown>): Record<string, unknown>[] {
    const sets = payload['adSets'] ?? payload['adGroups'];
    return Array.isArray(sets)
      ? sets.filter((set): set is Record<string, unknown> => typeof set === 'object' && set !== null)
      : [];
  }

  private validatePromotedObjects(draft: DraftPayload): ValidationIssue[] {
    const adSets = draft.kind === 'AD_GROUP'
      ? [draft.payload]
      : draft.kind === 'CAMPAIGN' ? this.getDraftAdSets(draft.payload) : [];
    const issues: ValidationIssue[] = [];
    adSets.forEach((set, index) => {
      if (metaAdSetOptimizationGoal(set) === 'OFFSITE_CONVERSIONS' && !buildMetaPromotedObject(set)) {
        issues.push({
          path: draft.kind === 'AD_GROUP' ? 'pixelId' : `adSets[${index}].pixelId`,
          code: 'META_PROMOTED_OBJECT_REQUIRED',
          message: 'For offsite conversions, select a Meta Pixel and conversion event, or select a product set for catalog ads.',
        });
      }
    });
    return issues;
  }

  private buildDraftAdSetTargeting(
    set: Record<string, unknown>,
    advantageAudience = false,
  ): Record<string, unknown> {
    const audience = set['audience'];
    const nativeTargeting = set['targeting'];
    const targeting = typeof audience === 'object' && audience !== null
      ? audience as Record<string, unknown>
      : typeof nativeTargeting === 'object' && nativeTargeting !== null
        ? nativeTargeting as Record<string, unknown>
        : null;
    const spec = buildMetaTargetingSpec(targeting, set['placements']);
    if (this.client.getApiVersionMajor() < 26) return spec;

    const automation = targeting?.['targeting_automation'];
    return {
      ...spec,
      targeting_automation: {
        advantage_audience: advantageAudience ? 1 : 0,
        ...(typeof automation === 'object' && automation !== null ? automation : {}),
      },
    };
  }

  private resolveSpecialAdCategoryTargeting(payload: Record<string, unknown>): {
    countries: string[];
    issues: ValidationIssue[];
  } {
    const categories = payload['specialAdCategories'];
    if (!Array.isArray(categories) || !categories.some((category) => category !== 'NONE')) {
      return { countries: [], issues: [] };
    }

    const adSetTargeting = this.getDraftAdSets(payload).map((set) => this.buildDraftAdSetTargeting(set));
    const declared = payload['specialAdCategoryCountries'];
    const issues: ValidationIssue[] = [];
    if (declared !== undefined && (!Array.isArray(declared) || declared.some(
      (country) => typeof country !== 'string' || !/^[a-z]{2}$/i.test(country.trim()),
    ))) {
      issues.push({
        path: 'specialAdCategoryCountries',
        code: 'META_SPECIAL_AD_CATEGORY_COUNTRIES_INVALID',
        message: 'Enter two-letter country codes for the campaign’s Special Ad Categories.',
      });
      return { countries: [], issues };
    }

    const inferred = adSetTargeting.flatMap(extractTargetedCountries);
    const countries = [...new Set(declared?.map((country) => String(country).trim().toUpperCase()) ?? inferred)];
    if (adSetTargeting.length > 0 && countries.length === 0) {
      issues.push({
        path: 'specialAdCategoryCountries',
        code: 'META_SPECIAL_AD_CATEGORY_COUNTRIES_REQUIRED',
        message: 'Select the audience countries or explicitly declare the campaign’s Special Ad Category countries.',
      });
    }

    const ageRestricted = categories.some((category) => META_CATEGORIES_WITH_RESTRICTED_AGES.has(String(category)));
    adSetTargeting.forEach((targeting, idx) => {
      const outside = extractTargetedCountries(targeting).filter((country) => !countries.includes(country));
      if (countries.length > 0 && outside.length > 0) {
        issues.push({
          path: `adSets[${idx}].audience.geo`,
          code: 'META_SPECIAL_AD_CATEGORY_COUNTRY_MISMATCH',
          message: `Audience countries ${outside.join(', ')} are outside the campaign’s Special Ad Category countries (${countries.join(', ')}).`,
        });
      }
      if (ageRestricted && (Number(targeting['age_min'] ?? 18) !== 18 || Number(targeting['age_max'] ?? 65) !== 65)) {
        issues.push({
          path: `adSets[${idx}].audience`,
          code: 'META_SPECIAL_AD_CATEGORY_AGE',
          message: 'Set the ad set’s audience age range to 18–65+ for this Special Ad Category.',
        });
      }
    });
    return { countries, issues };
  }

  private getAdSetBidStrategy(set: Record<string, unknown>): string {
    if (typeof set['bidStrategy'] === 'string') return set['bidStrategy'];
    return parseMicros(String(set['bidAmountMicros'] ?? '0')) > 0n
      ? 'LOWEST_COST_WITH_BID_CAP'
      : 'LOWEST_COST_WITHOUT_CAP';
  }

  private buildCampaignBody(payload: Record<string, unknown>, currency: string): Record<string, unknown> {
    const specialAdTargeting = this.resolveSpecialAdCategoryTargeting(payload);
    if (specialAdTargeting.issues.length > 0) {
      throw new PlatformValidationError('Correct Special Ad Category targeting before publishing.', {
        errors: specialAdTargeting.issues,
      });
    }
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
      ...(specialAdTargeting.countries.length > 0
        ? { special_ad_category_country: specialAdTargeting.countries }
        : {}),
    };

    if (lifetimeBudgetMicros > 0n) {
      campaignBody['lifetime_budget'] = microsToMetaMinorUnits(lifetimeBudgetMicros, currency);
    } else if (dailyBudgetMicros > 0n) {
      campaignBody['daily_budget'] = microsToMetaMinorUnits(dailyBudgetMicros, currency);
    } else if (this.client.getApiVersionMajor() >= 24) {
      // Meta requires an explicit choice for ad-set budgets. Preserve independent budgets.
      campaignBody['is_adset_budget_sharing_enabled'] = false;
    }

    if (dailyBudgetMicros > 0n || lifetimeBudgetMicros > 0n) {
      const strategies = new Set(this.getDraftAdSets(payload).map((set) => this.getAdSetBidStrategy(set)));
      if (strategies.size > 1) {
        throw new PlatformValidationError('Ad sets in a campaign with a shared budget must use one bid strategy.');
      }
      campaignBody['bid_strategy'] = strategies.values().next().value ?? 'LOWEST_COST_WITHOUT_CAP';
    }

    if (payload['advantagePlusShopping'] === true) {
      // Meta deprecated smart_promotion_type='GUIDED_CREATION' starting in Graph API v25.0
      if (this.client.getApiVersionMajor() < 25) {
        campaignBody['smart_promotion_type'] = 'GUIDED_CREATION';
      }
      if (typeof payload['existingCustomerBudgetPct'] === 'number') {
        campaignBody['existing_customer_budget_percentage'] = payload['existingCustomerBudgetPct'];
      }
    }

    if (typeof payload['catalogId'] === 'string' && payload['catalogId'].length > 0) {
      campaignBody['promoted_object'] = { product_catalog_id: payload['catalogId'] };
    }

    if (typeof payload['startDate'] === 'string') {
      campaignBody['start_time'] = formatMetaTimestamp(payload['startDate'], false);
    }
    if (typeof payload['endDate'] === 'string') {
      campaignBody['stop_time'] = formatMetaTimestamp(payload['endDate'], true);
    }

    return campaignBody;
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
   * Nested publish on the configured Meta Marketing API version:
   * Campaign (PAUSED, CBO/ABO budget isolation, Advantage+ Shopping, DPA catalog)
   * -> Ad Sets (PAUSED, required bid_strategy, targeting, dayparting schedule + end_time, EU DSA, promoted_object)
   * -> AdCreatives (IMAGE / VIDEO / CAROUSEL child_attachments / DYNAMIC_CATALOG template_data) -> Ads (PAUSED).
   */
  async publishCampaignTree(draft: DraftPayload): Promise<PublishedCampaignTree> {
    const errors = this.validatePromotedObjects(draft);
    if (errors[0]) throw new PlatformValidationError(errors[0].message, { errors });

    const actId = ensureMetaActPrefix(draft.accountExternalId);
    const payload = draft.payload;
    const currency = typeof payload['currency'] === 'string' ? payload['currency'] : 'USD';

    const dailyBudgetMicros =
      payload['dailyBudgetMicros'] !== undefined && payload['dailyBudgetMicros'] !== null
        ? parseMicros(String(payload['dailyBudgetMicros']))
        : 0n;
    const lifetimeBudgetMicros =
      payload['lifetimeBudgetMicros'] !== undefined && payload['lifetimeBudgetMicros'] !== null
        ? parseMicros(String(payload['lifetimeBudgetMicros']))
        : 0n;
    const hasCampaignBudget = dailyBudgetMicros > 0n || lifetimeBudgetMicros > 0n;

    const campaignBody = this.buildCampaignBody(payload, currency);

    const createdCampaign = await this.client.requestJson<{ id: string }>(
      'POST',
      `/${actId}/campaigns`,
      undefined,
      campaignBody,
    );
    const campaignExternalId = createdCampaign.id;
    if (!campaignExternalId) {
      throw new PlatformValidationError('Meta returned no campaign ID. Check Ads Manager before retrying.');
    }

    try {
      return await this.publishCampaignChildren(actId, campaignExternalId, payload, currency, hasCampaignBudget);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new PlatformValidationError(`Meta created paused campaign ${campaignExternalId} before a child operation failed. ${reason}`, {
        ...(error instanceof AdPilotError ? error.details : undefined),
        campaignExternalId,
      });
    }
  }

  private async publishCampaignChildren(
    actId: string,
    campaignExternalId: string,
    payload: Record<string, unknown>,
    currency: string,
    hasCampaignBudget: boolean,
  ): Promise<PublishedCampaignTree> {
    const lifetimeBudgetMicros = parseMicros(String(payload['lifetimeBudgetMicros'] ?? '0'));
    const publishedGroups: Array<PublishedCampaignTree['adGroups'][number]> = [];

    for (const s of this.getDraftAdSets(payload)) {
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

      const targeting = this.buildDraftAdSetTargeting(s, payload['advantagePlusShopping'] === true);

      const schedule = Array.isArray(s['adSchedule'])
        ? (s['adSchedule'] as AdScheduleWindowDomain[])
        : null;

      const adSetBody: Record<string, unknown> = {
        name: String(s['name'] ?? 'Ad Set'),
        campaign_id: campaignExternalId,
        status: 'PAUSED',
        billing_event: String(s['billingEvent'] ?? 'IMPRESSIONS'),
        optimization_goal: metaAdSetOptimizationGoal(s),
        ...(!hasCampaignBudget ? { bid_strategy: this.getAdSetBidStrategy(s) } : {}),
        targeting,
      };

      // Meta CBO vs. ABO rule: never send Ad Set budgets when Campaign-level budget (CBO) is active
      if (!hasCampaignBudget) {
        if (setLifetime !== null && setLifetime > 0n) {
          adSetBody['lifetime_budget'] = microsToMetaMinorUnits(setLifetime, currency);
        } else if (setDaily !== null && setDaily > 0n) {
          adSetBody['daily_budget'] = microsToMetaMinorUnits(setDaily, currency);
        }
      }

      if (setBid !== null && setBid > 0n) {
        adSetBody['bid_amount'] = microsToMetaMinorUnits(setBid, currency);
      }

      const startRaw =
        typeof s['startTime'] === 'string'
          ? s['startTime']
          : typeof s['startDate'] === 'string'
            ? s['startDate']
            : typeof payload['startDate'] === 'string'
              ? payload['startDate']
              : undefined;
      const endRaw =
        typeof s['endTime'] === 'string'
          ? s['endTime']
          : typeof s['endDate'] === 'string'
            ? s['endDate']
            : typeof payload['endDate'] === 'string'
              ? payload['endDate']
              : undefined;

      if (startRaw) {
        adSetBody['start_time'] = formatMetaTimestamp(startRaw, false);
      }
      if (endRaw) {
        adSetBody['end_time'] = formatMetaTimestamp(endRaw, true);
      }

      if (schedule && schedule.length > 0) {
        const hasLifetime = lifetimeBudgetMicros > 0n || (setLifetime !== null && setLifetime > 0n);
        if (!hasLifetime || !endRaw) {
          throw new PlatformValidationError(
            'Meta adset_schedule (dayparting) requires both a lifetime budget and an endDate/endTime.',
          );
        }
        adSetBody['adset_schedule'] = convertScheduleToMeta(schedule);
      }

      // EU Digital Services Act (DSA) transparency fields
      const dsaBeneficiary = s['dsaBeneficiary'] ?? payload['dsaBeneficiary'];
      const dsaPayor = s['dsaPayor'] ?? payload['dsaPayor'];
      if (typeof dsaBeneficiary === 'string' && dsaBeneficiary.length > 0) {
        adSetBody['dsa_beneficiary'] = dsaBeneficiary;
      }
      if (typeof dsaPayor === 'string' && dsaPayor.length > 0) {
        adSetBody['dsa_payor'] = dsaPayor;
      }

      const promotedObject = buildMetaPromotedObject(s);
      if (promotedObject) adSetBody['promoted_object'] = promotedObject;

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
          const productSetId =
            typeof crIn['productSetId'] === 'string'
              ? crIn['productSetId']
              : typeof s['productSetId'] === 'string'
                ? s['productSetId']
                : null;
          const cards = Array.isArray(crIn['cards'])
            ? (crIn['cards'] as Record<string, unknown>[])
            : Array.isArray(crIn['assets'])
              ? (crIn['assets'] as Record<string, unknown>[])
              : null;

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
            productSetId,
            assets: cards,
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
        dailyBudgetMicros: hasCampaignBudget ? null : setDaily,
        lifetimeBudgetMicros: hasCampaignBudget ? null : setLifetime,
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
    const errors = this.validatePromotedObjects(draft);
    if (errors[0]) throw new PlatformValidationError(errors[0].message, { errors });

    const actId = ensureMetaActPrefix(draft.accountExternalId);
    const payload = draft.payload;
    const promotedObject = buildMetaPromotedObject(payload);
    const currency = typeof payload['currency'] === 'string' ? payload['currency'] : 'USD';
    const budgetMicros = payload['dailyBudgetMicros']
      ? parseMicros(String(payload['dailyBudgetMicros']))
      : 0n;
    const lifetimeMicros = payload['lifetimeBudgetMicros']
      ? parseMicros(String(payload['lifetimeBudgetMicros']))
      : 0n;
    const bidMicros = payload['bidAmountMicros']
      ? parseMicros(String(payload['bidAmountMicros']))
      : 0n;

    const bidStrategy =
      typeof payload['bidStrategy'] === 'string'
        ? payload['bidStrategy']
        : bidMicros > 0n
          ? 'LOWEST_COST_WITH_BID_CAP'
          : 'LOWEST_COST_WITHOUT_CAP';

    const created = await this.client.requestJson<{ id: string }>(
      'POST',
      `/${actId}/adsets`,
      undefined,
      {
        name: String(payload['name']),
        campaign_id: String(payload['campaignExternalId'] ?? ''),
        status: 'PAUSED',
        billing_event: String(payload['billingEvent'] ?? 'IMPRESSIONS'),
        optimization_goal: metaAdSetOptimizationGoal(payload),
        ...(promotedObject ? { promoted_object: promotedObject } : {}),
        bid_strategy: bidStrategy,
        ...(lifetimeMicros > 0n
          ? { lifetime_budget: microsToMetaMinorUnits(lifetimeMicros, currency) }
          : budgetMicros > 0n
            ? { daily_budget: microsToMetaMinorUnits(budgetMicros, currency) }
            : {}),
        ...(bidMicros > 0n ? { bid_amount: microsToMetaMinorUnits(bidMicros, currency) } : {}),
        ...(typeof payload['dsaBeneficiary'] === 'string'
          ? { dsa_beneficiary: payload['dsaBeneficiary'] }
          : {}),
        ...(typeof payload['dsaPayor'] === 'string' ? { dsa_payor: payload['dsaPayor'] } : {}),
        targeting: this.buildDraftAdSetTargeting(payload),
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
      [fieldName]: microsToMetaMinorUnits(budget.amountMicros, budget.currency),
    });
  }

  async updateCampaignBidding(ref: ExternalRef, input: UpdateCampaignBiddingInput): Promise<void> {
    if (ref.entityType !== 'CAMPAIGN') {
      throw new NotSupportedError('Meta campaign bidding updates apply at CAMPAIGN level.');
    }
    if (
      input.strategy !== 'LOWEST_COST_WITHOUT_CAP' &&
      input.strategy !== 'LOWEST_COST_WITH_BID_CAP' &&
      input.strategy !== 'COST_CAP'
    ) {
      throw new NotSupportedError(`Bidding strategy ${input.strategy} is not supported on platform META.`);
    }
    await this.client.requestJson('POST', `/${ref.externalId}`, undefined, {
      bid_strategy: input.strategy,
    });
  }

  async updateAdGroupBid(ref: ExternalRef, bid: Money, bidStrategy?: string): Promise<void> {
    if (ref.entityType !== 'AD_GROUP') {
      throw new NotSupportedError('Meta Ad Set bid updates apply at AD_GROUP level.');
    }
    // Only send bid_strategy when explicitly provided so CBO campaigns (which set bid_strategy at campaign level) are not rejected.
    await this.client.requestJson('POST', `/${ref.externalId}`, undefined, {
      bid_amount: microsToMetaMinorUnits(bid.amountMicros, bid.currency),
      ...(bidStrategy ? { bid_strategy: bidStrategy } : {}),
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
      // Official Meta Marketing API /adimages spec: accepts multipart binary upload (`filename=@...`), NOT a `url` scrape parameter.
      let imageBytes: Buffer;
      let imageMimeType = input.mimeType || 'image/jpeg';

      if (input.contentBase64) {
        imageBytes = Buffer.from(input.contentBase64, 'base64');
      } else if (input.sourceUrl) {
        const downloaded = await this.client.fetchBinary(input.sourceUrl);
        imageBytes = downloaded.bytes;
        imageMimeType = downloaded.mimeType || imageMimeType;
      } else {
        throw new PlatformValidationError(
          'Meta image upload requires either contentBase64 or a downloadable sourceUrl.',
        );
      }

      const res = await this.client.requestMultipart<{
        images?: Record<string, { hash?: string; url?: string }>;
        hash?: string;
        url?: string;
      }>(
        `/${actId}/adimages`,
        {},
        {
          fieldName: 'filename',
          filename: ensureImageFilename(input.name, imageMimeType),
          mimeType: imageMimeType,
          bytes: imageBytes,
        },
        false,
      );

      const firstImg = res.images ? Object.values(res.images)[0] : undefined;
      const hash = firstImg?.hash ?? res.hash ?? '';
      const url = firstImg?.url ?? res.url ?? input.sourceUrl ?? null;

      return {
        accountExternalId: actId,
        platform: 'META',
        externalId: hash,
        kind: 'IMAGE',
        name: input.name,
        mimeType: imageMimeType,
        url,
        thumbnailUrl: url,
      };
    }

    let res: { id: string; picture?: string };
    if (input.sourceUrl) {
      // Public URL video ingestion via graph.facebook.com/{version}/{actId}/advideos
      res = await this.client.requestJson<{ id: string; picture?: string }>(
        'POST',
        `/${actId}/advideos`,
        undefined,
        {
          title: input.name,
          file_url: input.sourceUrl,
        },
      );
    } else if (input.contentBase64) {
      // Raw binary .mp4 upload requires multipart/form-data on https://graph-video.facebook.com
      const bytes = Buffer.from(input.contentBase64, 'base64');
      res = await this.client.requestMultipart<{ id: string; picture?: string }>(
        `/${actId}/advideos`,
        { title: input.name },
        {
          fieldName: 'source',
          filename: input.name.endsWith('.mp4') ? input.name : `${input.name}.mp4`,
          mimeType: input.mimeType,
          bytes,
        },
        true,
      );
    } else {
      throw new PlatformValidationError(
        'Meta video upload requires either sourceUrl (file_url) or contentBase64 (raw binary video).',
      );
    }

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
    const pageId = input.pageId?.trim() ?? '';
    if (pageId.length === 0 || pageId === '0') {
      throw new PlatformValidationError(
        'Meta publishCreative requires a valid Facebook Page ID (pageId).',
      );
    }

    const objectStorySpec: Record<string, unknown> = {
      page_id: pageId,
    };
    const creativeBody: Record<string, unknown> = {
      name: input.name,
      object_story_spec: objectStorySpec,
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
    } else if (input.type === 'CAROUSEL') {
      const rawCards = Array.isArray(input.assets) ? input.assets : [];
      const childAttachments = rawCards.map((card) => {
        const cardLink = String(card['link'] ?? card['landingUrl'] ?? input.landingUrl ?? 'https://example.com');
        const cardName = String(card['name'] ?? card['headline'] ?? input.headline ?? input.name);
        const imgHash = card['image_hash'] ?? card['imageHash'];
        const videoId = card['video_id'] ?? card['videoId'];
        const picture = card['picture'] ?? card['mediaUrl'];
        const cta = card['call_to_action'] ?? card['callToAction'];
        return {
          link: cardLink,
          name: cardName,
          ...(typeof card['description'] === 'string' ? { description: card['description'] } : {}),
          ...(typeof imgHash === 'string' ? { image_hash: imgHash } : {}),
          ...(typeof videoId === 'string' ? { video_id: videoId } : {}),
          ...(typeof picture === 'string' ? { picture } : {}),
          ...(typeof cta === 'string' ? { call_to_action: { type: cta } } : {}),
        };
      });

      objectStorySpec['link_data'] = {
        link: input.landingUrl ?? 'https://example.com',
        message: input.body ?? '',
        child_attachments: childAttachments,
      };
    } else if (input.type === 'DYNAMIC_CATALOG') {
      if (input.productSetId) {
        creativeBody['product_set_id'] = input.productSetId;
      }
      objectStorySpec['template_data'] = {
        link: input.landingUrl ?? 'https://example.com',
        message: input.body ?? '{{product.name}}',
        name: input.headline ?? '{{product.name}}',
        ...(input.callToAction
          ? {
              call_to_action: {
                type: input.callToAction,
                value: { link: input.landingUrl ?? 'https://example.com' },
              },
            }
          : {}),
      };
    } else {
      const linkData: Record<string, unknown> = {
        link: input.landingUrl ?? 'https://example.com',
        message: input.body ?? '',
        name: input.headline ?? input.name,
        ...(input.callToAction ? { call_to_action: { type: input.callToAction } } : {}),
      };
      if (input.mediaExternalId) {
        linkData['image_hash'] = input.mediaExternalId;
      } else if (input.mediaUrl) {
        linkData['picture'] = input.mediaUrl;
      }
      objectStorySpec['link_data'] = linkData;
    }

    const created = await this.client.requestJson<{ id: string }>(
      'POST',
      `/${actId}/adcreatives`,
      undefined,
      creativeBody,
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
    // Official Meta Marketing API spec: `lookalike_spec.country` is supported/required on v22.0–v26.0,
    // and removed/rejected on v27.0+ (where location is inherited from Ad Set targeting).
    const lookalikeSpec: Record<string, unknown> = {
      type: 'similarity',
      ratio: input.ratio,
      ...(this.client.getApiVersionMajor() < 27 ? { country: input.country.toUpperCase() } : {}),
    };
    const created = await this.client.requestJson<{ id: string }>(
      'POST',
      `/${actId}/customaudiences`,
      undefined,
      {
        name: input.name,
        subtype: 'LOOKALIKE',
        origin_audience_id: input.sourceAudienceExternalId,
        lookalike_spec: lookalikeSpec,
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
      action_source: ev.eventSourceUrl && ev.clientUserAgent ? 'website' : 'system_generated',
      ...(ev.eventSourceUrl ? { event_source_url: ev.eventSourceUrl } : {}),
      user_data: {
        ...(ev.sha256Email ? { em: [ev.sha256Email] } : {}),
        ...(ev.sha256Phone ? { ph: [ev.sha256Phone] } : {}),
        ...(ev.fbclid ? { fbc: formatMetaFbc(ev.fbclid, ev.eventTimeIso) } : {}),
        ...(ev.fbp ? { fbp: ev.fbp } : {}),
        ...(ev.clientIpAddress ? { client_ip_address: ev.clientIpAddress } : {}),
        ...(ev.clientUserAgent ? { client_user_agent: ev.clientUserAgent } : {}),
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

    return { received: res.events_received ?? 0 };
  }

  async searchTargetingOptions(input: TargetingSearchInput): Promise<TargetingOptionDomain[]> {
    interface MetaTargetingSearchResponse {
      data?: Array<{
        id?: string;
        key?: string;
        name?: string;
        audience_size_lower_bound?: number;
        audience_size_upper_bound?: number;
        path?: string[];
      }>;
    }

    let res: MetaTargetingSearchResponse;
    if (input.type === 'BEHAVIOR') {
      // Official Meta Marketing API spec: use ad-account-scoped `/act_<ID>/targetingsearch?limit_type=behaviors`
      // (`GET /search?type=adbehavior` is invalid).
      const actId = ensureMetaActPrefix(input.accountExternalId);
      res = await this.client.requestJson<MetaTargetingSearchResponse>(
        'GET',
        `/${actId}/targetingsearch`,
        {
          q: input.query,
          limit_type: 'behaviors',
          limit: '25',
        },
      );
    } else {
      const metaType = input.type === 'GEO' ? 'adgeolocation' : 'adinterest';
      res = await this.client.requestJson<MetaTargetingSearchResponse>('GET', '/search', {
        type: metaType,
        q: input.query,
        limit: '25',
      });
    }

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

  async listPromotablePages(accountExternalId: string): Promise<PromotablePageDomain[]> {
    const actId = ensureMetaActPrefix(accountExternalId);
    const rows = await this.client.paginateAll<{
      id: string;
      name?: string;
      category?: string;
      instagram_accounts?: { data?: Array<{ id?: string }> };
    }>(`/${actId}/promote_pages`, {
      fields: 'id,name,category,instagram_accounts{id}',
      limit: '100',
    });

    return rows.map((p) => ({
      id: p.id,
      name: p.name ?? `Page ${p.id}`,
      category: p.category ?? null,
      instagramActorId: p.instagram_accounts?.data?.[0]?.id ?? null,
    }));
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

  private async getOwningBusinessId(actId: string): Promise<string | undefined> {
    const accountInfo = await this.client.requestJson<{ business?: { id?: string } }>(
      'GET',
      `/${actId}`,
      { fields: 'business' },
    );
    return accountInfo.business?.id;
  }

  async listProductCatalogs(accountExternalId: string): Promise<ProductCatalogDomain[]> {
    const actId = ensureMetaActPrefix(accountExternalId);
    const businessId = await this.getOwningBusinessId(actId);
    if (!businessId) {
      return [];
    }

    type MetaCatalogRaw = {
      id: string;
      name?: string;
      product_count?: number;
      product_sets?: { data?: Array<Record<string, unknown>> };
    };
    const fields = 'id,name,product_count,product_sets{id,name,product_count}';
    const [owned, shared] = await Promise.all([
      this.client.paginateAll<MetaCatalogRaw>(`/${businessId}/owned_product_catalogs`, {
        fields,
        limit: '100',
      }),
      this.client.paginateAll<MetaCatalogRaw>(`/${businessId}/client_product_catalogs`, {
        fields,
        limit: '100',
      }),
    ]);

    const byId = new Map<string, MetaCatalogRaw>();
    for (const row of [...owned, ...shared]) {
      if (!byId.has(row.id)) {
        byId.set(row.id, row);
      }
    }

    return Array.from(byId.values()).map((r) => ({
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
    const businessId = await this.getOwningBusinessId(actId);
    if (!businessId) {
      throw new PlatformValidationError('Meta split tests require an ad account owned by a Business Portfolio.', {
        accountExternalId: actId,
      });
    }
    const startUnix = input.startDate
      ? Math.floor(new Date(`${input.startDate}T00:00:00Z`).getTime() / 1000)
      : Math.floor(Date.now() / 1000) + 86_400; // Future start = paused/scheduled state
    const endUnix = input.endDate
      ? Math.floor(new Date(`${input.endDate}T23:59:59Z`).getTime() / 1000)
      : startUnix + 14 * 86_400;

    const created = await this.client.requestJson<{ id: string }>(
      'POST',
      `/${businessId}/ad_studies`,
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

    const canManage = grantedScopes.includes('ads_management');
    const canRead = canManage || grantedScopes.includes('ads_read');
    checks.push({
      name: 'required_scopes',
      ok: canRead,
      ...(!canRead ? { missing: ['ads_read'], message: 'Meta reporting requires ads_read or ads_management.' } : {}),
    });
    if (!canManage) {
      whatToFix.push(canRead
        ? 'Grant ads_management to the System User to enable campaign publishing.'
        : 'Grant ads_read or ads_management to the System User.');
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

    const allOk = canRead && accountVisible;
    return {
      platform: 'META',
      status: allOk ? 'HEALTHY' : 'FAILED',
      grantedScopes,
      accessLevel: null,
      tokenExpiresAt: null,
      checks,
      whatToFix,
    };
  }
}
